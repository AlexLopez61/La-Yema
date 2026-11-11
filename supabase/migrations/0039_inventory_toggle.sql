-- ============================================================================
-- 0039 · Prender o apagar el control de inventario (Alex, 11/11/2026)
-- ============================================================================
-- «Pon una opción en configuración para activar y desactivar el almacén: si
-- está desactivado el módulo se esconde y la app deja de contar inventario, y
-- si está prendido la app cuenta inventario y te bloquea si no hay suficiente
-- inventario para completar el pedido.»
--
-- `app_settings.inventario = { enabled }` (prendido por omisión) y
-- `inventory_enabled()` para leerlo. Con el control prendido todo sigue como
-- hasta hoy: cada venta descuenta la bodega y no se vende lo que no hay
-- (`insufficient_stock`). Apagado:
--
--   · Una venta nueva no descuenta ni revisa existencia. Cada venta guarda si
--     contó inventario (`sales.counts_stock`, del ajuste al registrarla) y sus
--     movimientos la siguen siempre: al editarla o cancelarla solo se mueve la
--     bodega si contaba, aunque el ajuste haya cambiado después. Así una venta
--     hecha con el control apagado no «regresa» al cancelarse lo que nunca
--     sacó, y una hecha con él prendido deshace bien lo suyo.
--   · Una compra no suma existencia (lo demás de la compra sigue igual: costo,
--     historial de precios y egreso).
--   · Ajustes, traslados y mermas manuales no se pueden (`inventory_disabled`):
--     la app los esconde junto con el módulo.
--
-- La regla vive en un trigger sobre `inventory_movements`, así no hay que
-- copiar `create_sale_internal` (0011), `update_sale` ni `cancel_sale` (0009)
-- ni `receive_purchase` (0031). La revisión de existencia (`assert_stock_for`)
-- solo corre con el control prendido y en una venta que cuenta inventario.
--
-- Al prenderlo otra vez, la existencia es la que había al apagarlo: lo que se
-- vendió y compró mientras estuvo apagado no la movió (la app pide un conteo).

-- ----------------------------------------------------------------------------
-- 1. El ajuste
-- ----------------------------------------------------------------------------

insert into public.app_settings (key, value)
values ('inventario', '{"enabled": true}'::jsonb)
on conflict (key) do nothing;

-- Sin el renglón (o sin la llave) cuenta inventario, como siempre.
create or replace function public.inventory_enabled()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (value ->> 'enabled')::boolean from public.app_settings where key = 'inventario'),
    true
  );
$$;

revoke execute on function public.inventory_enabled() from public, anon;
grant execute on function public.inventory_enabled() to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Permiso: solo el Administrador (el Vendedor admin lo recibe por el
--    trigger de la 0037)
-- ----------------------------------------------------------------------------

insert into public.permissions (key, module, action, label, sort_order) values
  ('configuracion.inventario', 'configuracion', 'inventario', 'Prender o apagar el control de inventario', 145)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, 'configuracion.inventario'
from public.roles r
where r.code = 'admin'
on conflict do nothing;

-- p_enabled: prendido o apagado. Deja rastro con el valor anterior.
create or replace function public.save_inventory_settings(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before boolean;
  v_value  jsonb;
begin
  perform public.assert_permission('configuracion.inventario');
  if p_enabled is null then
    raise exception 'invalid_setting' using errcode = 'P0001';
  end if;
  v_before := public.inventory_enabled();
  v_value := jsonb_build_object('enabled', p_enabled);

  insert into public.app_settings (key, value, updated_at, updated_by)
  values ('inventario', v_value, now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value, updated_at = now(), updated_by = auth.uid();

  if v_before is distinct from p_enabled then
    perform public.log_activity(
      'configuracion.inventario', 'app_settings', 'inventario',
      jsonb_build_object('enabled', p_enabled, 'from', v_before)
    );
  end if;
  return v_value;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Cada venta guarda si contó inventario
-- ----------------------------------------------------------------------------
-- Las que ya existen sí contaron (tienen sus movimientos).

alter table public.sales
  add column if not exists counts_stock boolean not null default true;

create or replace function public.sales_set_counts_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.counts_stock := public.inventory_enabled();
  return new;
end;
$$;

drop trigger if exists sales_set_counts_stock on public.sales;
create trigger sales_set_counts_stock
  before insert on public.sales
  for each row execute function public.sales_set_counts_stock();

-- `create_sale_internal` y `update_sale` escriben los renglones de UNA venta
-- justo antes de revisar existencia: el renglón deja dicho, para el resto de
-- la transacción, si esa venta cuenta inventario (lo lee `assert_stock_for`).
create or replace function public.sale_lines_mark_counts_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config(
    'app.sale_counts_stock',
    coalesce((select s.counts_stock from public.sales s where s.id = new.sale_id), true)::text,
    true
  );
  return new;
end;
$$;

drop trigger if exists sale_lines_mark_counts_stock on public.sale_lines;
create trigger sale_lines_mark_counts_stock
  before insert on public.sale_lines
  for each row execute function public.sale_lines_mark_counts_stock();

-- ----------------------------------------------------------------------------
-- 4. Los movimientos siguen al ajuste (y a su venta)
-- ----------------------------------------------------------------------------
--   · De una venta (venta, cancelación, merma de una devolución): se registran
--     si la venta cuenta inventario; si no, se omiten. No importa el ajuste de
--     hoy: el inventario de una venta se deshace igual que se hizo.
--   · Una compra con el control apagado no suma: se omite.
--   · Un ajuste, traslado o merma manual con el control apagado no se puede.
-- `block_vehicle_stock` (0012) corre antes por orden alfabético y no cambia.

create or replace function public.inventory_movements_follow_setting()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.ref_type = 'sale' then
    if exists (select 1 from public.sales s where s.id = new.ref_id and not s.counts_stock) then
      return null;
    end if;
    return new;
  end if;
  if public.inventory_enabled() then
    return new;
  end if;
  if new.kind = 'compra' then
    return null;
  end if;
  raise exception 'inventory_disabled' using errcode = 'P0001';
end;
$$;

drop trigger if exists inventory_movements_follow_setting on public.inventory_movements;
create trigger inventory_movements_follow_setting
  before insert on public.inventory_movements
  for each row execute function public.inventory_movements_follow_setting();

-- ----------------------------------------------------------------------------
-- 5. assert_stock_for: solo con el control prendido y en una venta que cuenta
-- ----------------------------------------------------------------------------
-- Igual que en la 0008, salvo la primera condición. Una venta hecha con el
-- control apagado que se edita ya prendido no se frena: no descuenta.

create or replace function public.assert_stock_for(p_warehouse_id uuid, p_needs jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key        text;
  v_need       numeric;
  v_available  numeric;
  v_product    public.products%rowtype;
begin
  if not public.inventory_enabled()
     or current_setting('app.sale_counts_stock', true) = 'false' then
    return;
  end if;
  for v_key in select k from jsonb_object_keys(p_needs) as k order by k loop
    v_need := (p_needs ->> v_key)::numeric;
    if v_need <= 0 then
      continue;
    end if;
    v_available := public.lock_stock(p_warehouse_id, v_key::uuid);
    if v_available < v_need then
      select * into v_product from public.products where id = v_key::uuid;
      raise exception 'insufficient_stock' using errcode = 'P0001',
        detail = jsonb_build_object(
          'product', v_product.name,
          'unit', v_product.base_unit,
          'available', trim_scale(v_available),
          'needed', trim_scale(v_need)
        )::text;
    end if;
  end loop;
end;
$$;

revoke execute on function public.assert_stock_for(uuid, jsonb) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. shrinkage_internal: la merma de una devolución sigue a su venta
-- ----------------------------------------------------------------------------
-- Igual que en la 0025, salvo el principio:
--   · Merma de una cancelación (ref 'sale'): si la venta no contaba
--     inventario no hay nada que sacar ni que costear; si contaba, lo que
--     acaba de regresar sale sin revisar existencia.
--   · Merma manual: con el control apagado no se puede.

create or replace function public.shrinkage_internal(
  p_warehouse_id uuid,
  p_product_id uuid,
  p_qty numeric,
  p_reason text,
  p_notes text,
  p_ref_type text default null,
  p_ref_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product    public.products%rowtype;
  v_available  numeric;
  v_amount     numeric(14, 2);
  v_category   uuid;
  v_movement   uuid;
  v_expense    uuid;
begin
  if p_ref_type = 'sale' then
    if exists (select 1 from public.sales s where s.id = p_ref_id and not s.counts_stock) then
      return jsonb_build_object('movement_id', null, 'expense_id', null, 'amount', 0);
    end if;
  elsif not public.inventory_enabled() then
    raise exception 'inventory_disabled' using errcode = 'P0001';
  end if;

  select * into v_product from public.products where id = p_product_id;

  v_available := public.lock_stock(p_warehouse_id, p_product_id);
  if v_available < p_qty and p_ref_type is distinct from 'sale' then
    raise exception 'insufficient_stock' using errcode = 'P0001', detail = trim_scale(v_available)::text;
  end if;

  insert into public.inventory_movements (
    warehouse_id, product_id, qty_base, kind, reason, ref_type, ref_id, user_id, notes
  ) values (
    p_warehouse_id, p_product_id, -p_qty, 'merma', p_reason, p_ref_type, p_ref_id, auth.uid(), p_notes
  )
  returning id into v_movement;

  v_amount := round(p_qty * coalesce(v_product.unit_cost, 0), 2);

  if v_amount > 0 then
    select id into v_category from public.expense_categories where code = 'merma';
    if v_category is null then
      raise exception 'shrinkage_category_missing' using errcode = 'P0001';
    end if;
    insert into public.expenses (
      concept, category_id, amount, method, ref_type, ref_id, notes, user_id
    ) values (
      'Merma · ' || v_product.name || ' · ' || trim_scale(p_qty)::text || ' '
        || public.unit_label(v_product.base_unit, p_qty),
      v_category, v_amount, null, 'inventory_movement', v_movement,
      coalesce(p_reason || coalesce(' · ' || p_notes, ''), p_notes),
      auth.uid()
    )
    returning id into v_expense;
  end if;

  return jsonb_build_object('movement_id', v_movement, 'expense_id', v_expense, 'amount', v_amount);
end;
$$;

revoke execute on function public.shrinkage_internal(uuid, uuid, numeric, text, text, text, uuid)
  from public, anon, authenticated;
