-- ============================================================================
-- 0006 · Compras (Fase 3)
--
--   purchases + purchase_lines  — compra a un proveedor, con el almacén que
--                                 recibe y la forma de pago. Cada línea guarda
--                                 el factor de la presentación en ese momento.
--   supplier_price_history      — un renglón por línea comprada con precio.
--   supplier_last_prices        — vista: último precio por proveedor y
--                                 presentación.
--
-- RPC SECURITY DEFINER `receive_purchase(payload jsonb)`: compra + líneas,
-- movimientos `compra` (qty × factor), precio de compra de la presentación,
-- historial de precios, egreso automático «Compra de huevo» y activity_log, en
-- una sola transacción. Folio CMP- por trigger. Una compra registrada no se
-- edita ni se borra desde la app.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tablas
-- ----------------------------------------------------------------------------

create table public.purchases (
  id              uuid primary key default gen_random_uuid(),
  folio           text not null unique,
  supplier_id     uuid not null references public.suppliers (id) on delete restrict,
  date            date not null default public.business_today(),
  warehouse_id    uuid not null references public.warehouses (id) on delete restrict,
  payment_method  public.money_method not null,
  subtotal        public.money_amount not null default 0,
  total           public.money_amount not null default 0,
  notes           text,
  user_id         uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint purchases_totals_nonneg check (subtotal >= 0 and total >= 0)
);

create index purchases_date_idx on public.purchases (date desc, created_at desc);
create index purchases_supplier_idx on public.purchases (supplier_id, date desc);
create index purchases_warehouse_idx on public.purchases (warehouse_id);

create trigger purchases_assign_folio
  before insert on public.purchases
  for each row execute function public.assign_folio('CMP-');

create table public.purchase_lines (
  id               uuid primary key default gen_random_uuid(),
  purchase_id      uuid not null references public.purchases (id) on delete cascade,
  product_id       uuid not null references public.products (id) on delete restrict,
  presentation_id  uuid not null references public.product_presentations (id) on delete restrict,
  qty              numeric(14, 3) not null,
  -- Factor de la presentación al comprar: la entrada al inventario fue qty × factor.
  factor           numeric(14, 3) not null,
  unit_price       public.money_amount not null,
  subtotal         numeric(14, 2) generated always as (round(qty * unit_price, 2)) stored,
  sort_order       integer not null default 0,
  constraint purchase_lines_qty_positive check (qty > 0),
  constraint purchase_lines_factor_positive check (factor > 0),
  constraint purchase_lines_price_nonneg check (unit_price >= 0)
);

create index purchase_lines_purchase_idx on public.purchase_lines (purchase_id, sort_order);
create index purchase_lines_presentation_idx on public.purchase_lines (presentation_id);

create table public.supplier_price_history (
  id               uuid primary key default gen_random_uuid(),
  supplier_id      uuid not null references public.suppliers (id) on delete cascade,
  presentation_id  uuid not null references public.product_presentations (id) on delete cascade,
  price            public.money_amount not null,
  purchase_id      uuid references public.purchases (id) on delete set null,
  date             date not null,
  created_at       timestamptz not null default now(),
  constraint supplier_price_history_price_positive check (price > 0)
);

create index supplier_price_history_lookup_idx
  on public.supplier_price_history (supplier_id, presentation_id, date desc, created_at desc);
create index supplier_price_history_presentation_idx
  on public.supplier_price_history (presentation_id, date desc);

-- Último precio por proveedor y presentación (security_invoker: RLS de quien consulta).
create view public.supplier_last_prices
with (security_invoker = true) as
select distinct on (h.supplier_id, h.presentation_id)
  h.supplier_id,
  h.presentation_id,
  h.price,
  h.date,
  h.purchase_id
from public.supplier_price_history h
order by h.supplier_id, h.presentation_id, h.date desc, h.created_at desc;

-- ----------------------------------------------------------------------------
-- 2. RPC receive_purchase
-- ----------------------------------------------------------------------------

-- payload: {
--   supplier_id, warehouse_id, payment_method, date?, notes?,
--   lines: [{ presentation_id, qty, unit_price }]
-- }
-- Devuelve { purchase_id, folio, total, qty_base }.
create or replace function public.receive_purchase(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_supplier    public.suppliers%rowtype;
  v_warehouse   public.warehouses%rowtype;
  v_method      public.money_method;
  v_date        date;
  v_notes       text;
  v_lines       jsonb;
  v_line        jsonb;
  v_pres        public.product_presentations%rowtype;
  v_product     public.products%rowtype;
  v_qty         numeric;
  v_price       numeric;
  v_index       integer := 0;
  v_seen        uuid[] := '{}';
  v_purchase    uuid;
  v_folio       text;
  v_total       numeric(14, 2);
  v_qty_base    numeric := 0;
  v_category    uuid;
begin
  perform public.assert_permission('compras.registrar');

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  begin
    select * into v_supplier from public.suppliers where id = (payload ->> 'supplier_id')::uuid;
  exception when others then
    raise exception 'supplier_not_found' using errcode = 'P0001';
  end;
  if v_supplier.id is null then
    raise exception 'supplier_not_found' using errcode = 'P0001';
  end if;
  if not v_supplier.is_active then
    raise exception 'supplier_inactive' using errcode = 'P0001';
  end if;

  begin
    select * into v_warehouse from public.warehouses where id = (payload ->> 'warehouse_id')::uuid;
  exception when others then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end;
  if v_warehouse.id is null or not v_warehouse.is_active then
    raise exception 'warehouse_not_found' using errcode = 'P0001';
  end if;

  begin
    v_method := (payload ->> 'payment_method')::public.money_method;
  exception when others then
    v_method := null;
  end;
  if v_method is null then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end if;

  begin
    v_date := coalesce(nullif(payload ->> 'date', '')::date, public.business_today());
  exception when others then
    raise exception 'invalid_date' using errcode = 'P0001';
  end;
  if v_date > public.business_today() then
    raise exception 'invalid_date' using errcode = 'P0001';
  end if;

  v_lines := payload -> 'lines';
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'lines_required' using errcode = 'P0001';
  end if;

  v_notes := nullif(trim(coalesce(payload ->> 'notes', '')), '');

  insert into public.purchases (supplier_id, date, warehouse_id, payment_method, notes, user_id)
  values (v_supplier.id, v_date, v_warehouse.id, v_method, v_notes, auth.uid())
  returning id, folio into v_purchase, v_folio;

  for v_line in select * from jsonb_array_elements(v_lines) loop
    begin
      select * into v_pres
      from public.product_presentations
      where id = (v_line ->> 'presentation_id')::uuid;
    exception when others then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end;
    if v_pres.id is null or not v_pres.is_active then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if v_pres.id = any (v_seen) then
      raise exception 'duplicate_line' using errcode = 'P0001', detail = v_pres.name;
    end if;
    v_seen := v_seen || v_pres.id;

    select * into v_product from public.products where id = v_pres.product_id;
    if not v_product.is_active then
      raise exception 'product_inactive' using errcode = 'P0001', detail = v_product.name;
    end if;

    begin
      v_qty := round((v_line ->> 'qty')::numeric, 3);
      v_price := round((v_line ->> 'unit_price')::numeric, 2);
    exception when others then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end if;
    if v_price is null or v_price < 0 then
      raise exception 'invalid_price' using errcode = 'P0001';
    end if;

    insert into public.purchase_lines (
      purchase_id, product_id, presentation_id, qty, factor, unit_price, sort_order
    ) values (
      v_purchase, v_product.id, v_pres.id, v_qty, v_pres.factor, v_price, v_index
    );

    insert into public.inventory_movements (
      warehouse_id, product_id, qty_base, kind, reason, ref_type, ref_id, user_id
    ) values (
      v_warehouse.id, v_product.id, round(v_qty * v_pres.factor, 3), 'compra', v_folio,
      'purchase', v_purchase, auth.uid()
    );
    v_qty_base := v_qty_base + round(v_qty * v_pres.factor, 3);

    if v_price > 0 then
      -- Una compra capturada con fecha atrasada no pisa un precio más reciente.
      if not exists (
        select 1 from public.supplier_price_history h
        where h.presentation_id = v_pres.id and h.date > v_date
      ) then
        update public.product_presentations set purchase_price = v_price where id = v_pres.id;
      end if;

      insert into public.supplier_price_history (supplier_id, presentation_id, price, purchase_id, date)
      values (v_supplier.id, v_pres.id, v_price, v_purchase, v_date);
    end if;

    -- Lo que se le compra a un proveedor queda entre los productos que surte.
    insert into public.supplier_products (supplier_id, product_id)
    values (v_supplier.id, v_product.id)
    on conflict do nothing;

    v_index := v_index + 1;
  end loop;

  select coalesce(sum(subtotal), 0) into v_total
  from public.purchase_lines where purchase_id = v_purchase;
  update public.purchases set subtotal = v_total, total = v_total where id = v_purchase;

  if v_total > 0 then
    select id into v_category from public.expense_categories where code = 'compra';
    if v_category is null then
      raise exception 'purchase_category_missing' using errcode = 'P0001';
    end if;
    insert into public.expenses (
      date, concept, category_id, amount, method, supplier_id, ref_type, ref_id, notes, user_id
    ) values (
      v_date, 'Compra ' || v_folio || ' · ' || v_supplier.name, v_category, v_total, v_method,
      v_supplier.id, 'purchase', v_purchase, v_notes, auth.uid()
    );
  end if;

  perform public.log_activity(
    'compra.registrada', 'purchase', v_purchase::text,
    jsonb_build_object(
      'folio', v_folio,
      'name', v_supplier.name,
      'warehouse', v_warehouse.name,
      'lines', v_index,
      'total', v_total
    )
  );

  return jsonb_build_object(
    'purchase_id', v_purchase, 'folio', v_folio, 'total', v_total, 'qty_base', v_qty_base
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. RLS
-- ----------------------------------------------------------------------------

alter table public.purchases              enable row level security;
alter table public.purchase_lines         enable row level security;
alter table public.supplier_price_history enable row level security;

create policy purchases_select on public.purchases
  for select to authenticated using (public.has_permission('compras.ver'));
create policy purchase_lines_select on public.purchase_lines
  for select to authenticated using (public.has_permission('compras.ver'));
create policy supplier_price_history_select on public.supplier_price_history
  for select to authenticated using (public.has_permission('compras.ver'));
-- Escrituras solo por RPC receive_purchase.

-- Quien ve o registra compras necesita leer proveedores, productos y presentaciones.
drop policy suppliers_select on public.suppliers;
create policy suppliers_select on public.suppliers
  for select to authenticated
  using (public.has_permission('proveedores.ver') or public.has_permission('compras.ver'));

drop policy supplier_products_select on public.supplier_products;
create policy supplier_products_select on public.supplier_products
  for select to authenticated
  using (public.has_permission('proveedores.ver') or public.has_permission('compras.ver'));

drop policy products_select on public.products;
create policy products_select on public.products
  for select to authenticated
  using (
    public.has_permission('productos.ver')
    or public.has_permission('inventario.ver')
    or public.has_permission('compras.ver')
  );

drop policy product_presentations_select on public.product_presentations;
create policy product_presentations_select on public.product_presentations
  for select to authenticated
  using (
    public.has_permission('productos.ver')
    or public.has_permission('inventario.ver')
    or public.has_permission('compras.ver')
  );
