-- ============================================================================
-- LA YEMA · 0035 · Facturas (06/11/2026)
-- ============================================================================
-- Control de facturas sin timbrar (decisión de Alex del 06/11/2026): la
-- factura se hace donde ya se hace (el portal del SAT, el contador u otro
-- sistema) y aquí se registra. Queda listo para conectar un PAC después.
--
--   · El cliente guarda sus datos fiscales: razón social, régimen, código
--     postal fiscal y uso del CFDI (el RFC ya existía), y si siempre pide
--     factura (sus cotizaciones nuevas llegan con la casilla marcada).
--   · La cotización y la venta llevan `requires_invoice`. La venta lo copia de
--     su cotización al nacer (trigger), así confirm_note y
--     convert_quote_to_sale no cambian; después se pide o se quita desde la
--     ficha del pedido (`set_sale_requires_invoice`).
--   · `invoices` es la factura registrada: folio fiscal, serie y folio, fecha,
--     total, método y forma de pago, receptor y sus archivos (PDF y XML en el
--     bucket privado `facturas`). `invoice_sales` guarda qué pedidos cubre
--     (varios del mismo cliente) y con qué total se facturó cada uno; la venta
--     apunta a su factura vigente (`sales.invoice_id`).
--   · Una factura vigente queda «por corregir» si una de sus ventas se
--     cancela o cambia de total después de facturarla.
--   · RPCs: register_invoice, cancel_invoice (se cancela en el SAT; aquí solo
--     se registra), set_invoice_file, set_sale_requires_invoice y
--     save_customer_tax_data.
--   · La vista `orders` suma al final `requires_invoice`, `invoice_status`
--     (por_facturar | facturada | por_corregir) e `invoice_id`.
--   · Permisos nuevos `facturas.ver` y `facturas.registrar` (Administrador y
--     Empleado).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Esquema
-- ----------------------------------------------------------------------------

-- Datos fiscales del cliente, como vienen en su constancia de situación fiscal.
alter table public.customers
  add column tax_name         text,
  add column tax_regime       text,
  add column tax_postal_code  text,
  add column cfdi_use         text,
  add column always_invoice   boolean not null default false,
  add constraint customers_tax_name_length check (
    tax_name is null or char_length(tax_name) between 1 and 254
  ),
  add constraint customers_tax_regime_format check (
    tax_regime is null or tax_regime ~ '^[0-9]{3}$'
  ),
  add constraint customers_tax_postal_code_format check (
    tax_postal_code is null or tax_postal_code ~ '^[0-9]{5}$'
  ),
  add constraint customers_cfdi_use_format check (
    cfdi_use is null or cfdi_use ~ '^[A-Z]{1,2}[0-9]{2}$'
  );

comment on column public.customers.tax_name is
  'Razón social como aparece en su constancia de situación fiscal.';
comment on column public.customers.tax_regime is
  'Régimen fiscal del receptor (catálogo c_RegimenFiscal del SAT: 601, 612, 626…).';
comment on column public.customers.tax_postal_code is
  'Código postal de su domicilio fiscal (puede no ser el de entrega).';
comment on column public.customers.cfdi_use is
  'Uso del CFDI con el que factura de costumbre (c_UsoCFDI: G01, G03, S01…).';
comment on column public.customers.always_invoice is
  'Siempre pide factura: sus cotizaciones y pedidos nuevos llegan con «Requiere factura».';

alter table public.quotes
  add column requires_invoice boolean not null default false;

-- La factura registrada. La app no timbra: copia lo que dice el CFDI.
create table public.invoices (
  id              uuid primary key default gen_random_uuid(),
  customer_id     uuid not null references public.customers (id) on delete restrict,
  fiscal_uuid     text not null,
  series          text,
  number          text,
  issued_on       date not null,
  total           numeric(14, 2) not null,
  payment_method  text,
  payment_form    text,
  cfdi_use        text,
  receiver_rfc    text,
  receiver_name   text,
  xml_path        text,
  pdf_path        text,
  notes           text,
  status          text not null default 'vigente',
  cancel_reason   text,
  cancel_notes    text,
  cancelled_at    timestamptz,
  cancelled_by    uuid references public.profiles (id) on delete set null,
  user_id         uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint invoices_status check (status in ('vigente', 'cancelada')),
  constraint invoices_fiscal_uuid_format check (
    fiscal_uuid ~ '^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$'
  ),
  constraint invoices_total_range check (total >= 0),
  constraint invoices_payment_method check (
    payment_method is null or payment_method in ('PUE', 'PPD')
  ),
  constraint invoices_payment_form check (payment_form is null or payment_form ~ '^[0-9]{2}$'),
  constraint invoices_cfdi_use check (cfdi_use is null or cfdi_use ~ '^[A-Z]{1,2}[0-9]{2}$'),
  constraint invoices_series_length check (series is null or char_length(series) <= 25),
  constraint invoices_number_length check (number is null or char_length(number) <= 40),
  constraint invoices_notes_length check (notes is null or char_length(notes) <= 500),
  constraint invoices_cancel_reason check (
    cancel_reason is null or cancel_reason in ('01', '02', '03', '04')
  ),
  constraint invoices_cancelled check ((status = 'cancelada') = (cancelled_at is not null))
);

comment on column public.invoices.fiscal_uuid is
  'Folio fiscal (UUID del timbre), en mayúsculas. Único: una factura se registra una vez.';
comment on column public.invoices.payment_method is 'PUE (una sola exhibición) o PPD (parcialidades o diferido).';
comment on column public.invoices.payment_form is 'Forma de pago del SAT (01 efectivo, 03 transferencia, 99 por definir…).';

create unique index invoices_fiscal_uuid_unique on public.invoices (fiscal_uuid);
create index invoices_customer_idx on public.invoices (customer_id, issued_on desc);
create index invoices_issued_idx on public.invoices (issued_on desc);

create trigger invoices_set_updated_at
  before update on public.invoices
  for each row execute function public.set_updated_at();

-- Qué pedidos cubre cada factura y con qué total se facturó cada uno: si la
-- venta cambia después, la factura ya no cuadra («por corregir»). Se queda
-- aunque la factura se cancele, como historia.
create table public.invoice_sales (
  invoice_id  uuid not null references public.invoices (id) on delete cascade,
  sale_id     uuid not null references public.sales (id) on delete restrict,
  amount      numeric(14, 2) not null,
  primary key (invoice_id, sale_id)
);

create index invoice_sales_sale_idx on public.invoice_sales (sale_id);

-- La venta pide factura y apunta a su factura vigente (null = sin facturar).
alter table public.sales
  add column requires_invoice boolean not null default false,
  add column invoice_id uuid references public.invoices (id) on delete set null;

create index sales_invoice_idx on public.sales (invoice_id) where invoice_id is not null;
create index sales_to_invoice_idx on public.sales (date)
  where requires_invoice and invoice_id is null;

-- La venta pide factura si su cotización la pedía.
create or replace function public.sales_inherit_requires_invoice()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.quote_id is not null and not new.requires_invoice then
    new.requires_invoice := coalesce(
      (select q.requires_invoice from public.quotes q where q.id = new.quote_id),
      false
    );
  end if;
  return new;
end;
$$;

create trigger sales_inherit_requires_invoice
  before insert on public.sales
  for each row execute function public.sales_inherit_requires_invoice();

-- Igual que en la 0025, salvo los datos fiscales del cliente: también los
-- guarda quien cotiza, vende o factura sin editar clientes. Solo
-- save_customer_tax_data y register_invoice ponen la marca `app.tax_data`.
create or replace function public.enforce_write_permissions()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.is_active is distinct from old.is_active
     and not public.has_permission(tg_argv[1]) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = tg_argv[1];
  end if;
  v_old := to_jsonb(old) - 'is_active' - 'updated_at';
  v_new := to_jsonb(new) - 'is_active' - 'updated_at';
  if tg_table_name = 'products' and current_setting('app.cost_source', true) = 'compra' then
    v_old := v_old - 'unit_cost';
    v_new := v_new - 'unit_cost';
  end if;
  if tg_table_name = 'customers' and current_setting('app.tax_data', true) = 'on' then
    v_old := v_old - array['rfc', 'tax_name', 'tax_regime', 'tax_postal_code', 'cfdi_use', 'always_invoice'];
    v_new := v_new - array['rfc', 'tax_name', 'tax_regime', 'tax_postal_code', 'cfdi_use', 'always_invoice'];
  end if;
  if v_old <> v_new and not public.has_permission(tg_argv[0]) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = tg_argv[0];
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Permisos
-- ----------------------------------------------------------------------------

insert into public.permissions (key, module, action, label, sort_order) values
  ('facturas.ver',       'facturas', 'ver',       'Ver facturas y lo que falta facturar',                         95),
  ('facturas.registrar', 'facturas', 'registrar', 'Registrar y cancelar facturas; pedir o quitar factura de un pedido', 96)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, k
from public.roles r
cross join unnest(array['facturas.ver', 'facturas.registrar']) as k
where r.code in ('admin', 'empleado')
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- 3. Lectura directa (las escrituras van por RPC)
-- ----------------------------------------------------------------------------
-- Quien ve un pedido ve si ya se facturó: la vista `orders` y la ficha de la
-- venta lo muestran.

alter table public.invoices enable row level security;
alter table public.invoice_sales enable row level security;

create policy invoices_select on public.invoices
  for select to authenticated
  using (public.has_any_permission(array[
    'facturas.ver', 'ventas.ver', 'ventas.crear', 'cotizaciones.ver', 'cobranza.ver', 'entregas.ver'
  ]));

create policy invoice_sales_select on public.invoice_sales
  for select to authenticated
  using (public.has_any_permission(array[
    'facturas.ver', 'ventas.ver', 'ventas.crear', 'cotizaciones.ver', 'cobranza.ver', 'entregas.ver'
  ]));

-- Facturas vigentes que ya no cuadran con sus pedidos: una venta se canceló o
-- cambió de total después de facturarla.
create view public.invoice_attention
with (security_invoker = true) as
select
  x.invoice_id,
  bool_or(s.status = 'cancelada')                                     as sale_cancelled,
  bool_or(s.status = 'activa' and abs(s.total - x.amount) > 0.005)     as total_changed
from public.invoice_sales x
join public.invoices i on i.id = x.invoice_id and i.status = 'vigente'
join public.sales s on s.id = x.sale_id
group by x.invoice_id
having bool_or(s.status = 'cancelada')
    or bool_or(s.status = 'activa' and abs(s.total - x.amount) > 0.005);

grant select on public.invoice_attention to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Storage: bucket privado `facturas`
-- ----------------------------------------------------------------------------
-- `factura/<cliente>/<folio fiscal>-<al azar>.pdf|xml`. Se sube con la sesión
-- (`facturas.registrar`) y se lee con URLs firmadas.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('facturas', 'facturas', false, 5242880, array['application/pdf', 'application/xml', 'text/xml'])
on conflict (id) do nothing;

create policy facturas_objects_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'facturas'
    and public.has_any_permission(array['facturas.ver', 'ventas.ver', 'cobranza.ver'])
  );

create policy facturas_objects_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'facturas'
    and (storage.foldername(name))[1] = 'factura'
    and public.has_permission('facturas.registrar')
  );

create policy facturas_objects_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'facturas'
    and (storage.foldername(name))[1] = 'factura'
    and public.has_permission('facturas.registrar')
  );

-- ----------------------------------------------------------------------------
-- 5. Datos fiscales del cliente
-- ----------------------------------------------------------------------------

-- payload: rfc, tax_name, tax_regime, tax_postal_code, cfdi_use (null o vacío
-- = sin dato) y always_invoice (sin la llave se conserva). Lo guarda quien
-- edita clientes y también quien cotiza, vende o factura: el dato llega al
-- tomar el pedido.
create or replace function public.save_customer_tax_data(p_customer_id uuid, payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer public.customers%rowtype;
  v_rfc      text;
  v_name     text;
  v_regime   text;
  v_cp       text;
  v_use      text;
  v_always   boolean;
begin
  if not public.has_any_permission(array[
    'clientes.editar', 'facturas.registrar', 'ventas.crear', 'cotizaciones.crear', 'cotizaciones.editar'
  ]) then
    raise exception 'permission_denied' using errcode = 'P0001';
  end if;
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  select * into v_customer from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end if;

  v_rfc := nullif(upper(btrim(coalesce(payload ->> 'rfc', ''))), '');
  v_name := nullif(btrim(coalesce(payload ->> 'tax_name', '')), '');
  v_regime := nullif(btrim(coalesce(payload ->> 'tax_regime', '')), '');
  v_cp := nullif(btrim(coalesce(payload ->> 'tax_postal_code', '')), '');
  v_use := nullif(upper(btrim(coalesce(payload ->> 'cfdi_use', ''))), '');

  if v_rfc is not null and v_rfc !~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' then
    raise exception 'invalid_rfc' using errcode = 'P0001';
  end if;
  if v_name is not null and char_length(v_name) > 254 then
    raise exception 'invalid_tax_name' using errcode = 'P0001';
  end if;
  if v_regime is not null and v_regime !~ '^[0-9]{3}$' then
    raise exception 'invalid_tax_regime' using errcode = 'P0001';
  end if;
  if v_cp is not null and v_cp !~ '^[0-9]{5}$' then
    raise exception 'invalid_postal_code' using errcode = 'P0001';
  end if;
  if v_use is not null and v_use !~ '^[A-Z]{1,2}[0-9]{2}$' then
    raise exception 'invalid_cfdi_use' using errcode = 'P0001';
  end if;
  begin
    v_always := coalesce(nullif(payload ->> 'always_invoice', '')::boolean, v_customer.always_invoice);
  exception when others then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end;

  perform set_config('app.tax_data', 'on', true);
  update public.customers
  set rfc = v_rfc,
      tax_name = v_name,
      tax_regime = v_regime,
      tax_postal_code = v_cp,
      cfdi_use = v_use,
      always_invoice = v_always
  where id = p_customer_id;
  perform set_config('app.tax_data', 'off', true);

  perform public.log_activity(
    'cliente.datos_fiscales', 'customer', p_customer_id::text,
    jsonb_build_object('name', v_customer.name, 'rfc', v_rfc, 'tax_name', v_name)
  );

  return jsonb_build_object(
    'rfc', v_rfc, 'tax_name', v_name, 'tax_regime', v_regime,
    'tax_postal_code', v_cp, 'cfdi_use', v_use, 'always_invoice', v_always
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Pedir o quitar la factura de un pedido
-- ----------------------------------------------------------------------------

-- La cotización de origen dice lo mismo, por si la venta se cancela y se
-- vuelve a confirmar. Una venta facturada no deja de pedir factura: primero
-- se cancela la factura.
create or replace function public.set_sale_requires_invoice(p_sale_id uuid, p_required boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale     public.sales%rowtype;
  v_customer text;
begin
  if not public.has_any_permission(array['facturas.registrar', 'ventas.modificar', 'ventas.crear']) then
    raise exception 'permission_denied' using errcode = 'P0001';
  end if;
  if p_required is null then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;
  if v_sale.requires_invoice = p_required then
    return;
  end if;
  if p_required and v_sale.status <> 'activa' then
    raise exception 'sale_cancelled' using errcode = 'P0001';
  end if;
  if not p_required and v_sale.invoice_id is not null then
    raise exception 'sale_invoiced' using errcode = 'P0001';
  end if;

  update public.sales set requires_invoice = p_required where id = p_sale_id;
  if v_sale.quote_id is not null then
    update public.quotes set requires_invoice = p_required where id = v_sale.quote_id;
  end if;

  select c.name into v_customer from public.customers c where c.id = v_sale.customer_id;
  perform public.log_activity(
    case when p_required then 'venta.factura_pedida' else 'venta.factura_quitada' end,
    'sale', p_sale_id::text,
    jsonb_build_object('folio', v_sale.folio, 'name', v_customer, 'total', v_sale.total)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Registrar, cancelar y completar facturas
-- ----------------------------------------------------------------------------

-- payload: sale_ids [uuid] (pedidos vigentes de un solo cliente, sin otra
-- factura vigente), fiscal_uuid, issued_on, total y, opcionales, series,
-- number, payment_method (PUE | PPD), payment_form, cfdi_use, receiver_rfc,
-- receiver_name, xml_path, pdf_path, notes, save_tax_data (llena el RFC, la
-- razón social y el uso del CFDI del cliente si no los tenía) y confirm.
-- Si el total no es lo que suman los pedidos o el RFC no es el del cliente,
-- sin `confirm` lanza `invoice_confirm` con las razones en `detail`.
-- Devuelve { invoice_id, label, sales, folios }.
create or replace function public.register_invoice(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids          uuid[];
  v_sale         record;
  v_customer     public.customers%rowtype;
  v_customer_id  uuid;
  v_count        integer := 0;
  v_sales_total  numeric(14, 2) := 0;
  v_folios       text[] := '{}';
  v_uuid         text;
  v_series       text;
  v_number       text;
  v_issued       date;
  v_total        numeric(14, 2);
  v_method       text;
  v_form         text;
  v_use          text;
  v_rfc          text;
  v_name         text;
  v_xml          text;
  v_pdf          text;
  v_notes        text;
  v_confirm      boolean;
  v_save         boolean;
  v_reasons      text[] := '{}';
  v_id           uuid;
  v_label        text;
begin
  perform public.assert_permission('facturas.registrar');
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  begin
    select coalesce(array_agg(distinct e::uuid), '{}')
    into v_ids
    from jsonb_array_elements_text(
      case when jsonb_typeof(payload -> 'sale_ids') = 'array' then payload -> 'sale_ids'
           else '[]'::jsonb end
    ) as e;
    v_confirm := coalesce(nullif(payload ->> 'confirm', '')::boolean, false);
    v_save := coalesce(nullif(payload ->> 'save_tax_data', '')::boolean, false);
    v_issued := nullif(payload ->> 'issued_on', '')::date;
    v_total := round(nullif(payload ->> 'total', '')::numeric, 2);
  exception when others then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end;
  if cardinality(v_ids) = 0 then
    raise exception 'invoice_sales_required' using errcode = 'P0001';
  end if;

  -- Los pedidos: del mismo cliente, vigentes y sin otra factura vigente.
  for v_sale in
    select s.id, s.folio, s.customer_id, s.status, s.total, s.invoice_id
    from public.sales s
    where s.id = any (v_ids)
    order by s.date, s.folio
    for update
  loop
    if v_customer_id is null then
      v_customer_id := v_sale.customer_id;
    elsif v_customer_id <> v_sale.customer_id then
      raise exception 'invoice_mixed_customers' using errcode = 'P0001';
    end if;
    if v_sale.status <> 'activa' then
      raise exception 'sale_cancelled' using errcode = 'P0001', detail = v_sale.folio;
    end if;
    if v_sale.invoice_id is not null then
      raise exception 'sale_already_invoiced' using errcode = 'P0001', detail = v_sale.folio;
    end if;
    v_count := v_count + 1;
    v_sales_total := v_sales_total + v_sale.total;
    v_folios := v_folios || v_sale.folio;
  end loop;
  if v_count <> cardinality(v_ids) then
    raise exception 'sale_not_found' using errcode = 'P0001';
  end if;

  select * into v_customer from public.customers where id = v_customer_id;

  v_uuid := upper(btrim(coalesce(payload ->> 'fiscal_uuid', '')));
  v_series := nullif(btrim(coalesce(payload ->> 'series', '')), '');
  v_number := nullif(btrim(coalesce(payload ->> 'number', '')), '');
  v_method := nullif(upper(btrim(coalesce(payload ->> 'payment_method', ''))), '');
  v_form := nullif(btrim(coalesce(payload ->> 'payment_form', '')), '');
  v_use := nullif(upper(btrim(coalesce(payload ->> 'cfdi_use', ''))), '');
  v_rfc := nullif(upper(btrim(coalesce(payload ->> 'receiver_rfc', ''))), '');
  v_name := nullif(btrim(coalesce(payload ->> 'receiver_name', '')), '');
  v_xml := nullif(btrim(coalesce(payload ->> 'xml_path', '')), '');
  v_pdf := nullif(btrim(coalesce(payload ->> 'pdf_path', '')), '');
  v_notes := nullif(btrim(coalesce(payload ->> 'notes', '')), '');

  if v_uuid !~ '^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$' then
    raise exception 'invalid_fiscal_uuid' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.invoices where fiscal_uuid = v_uuid) then
    raise exception 'fiscal_uuid_taken' using errcode = 'P0001';
  end if;
  if v_issued is null or v_issued > public.business_today() then
    raise exception 'invalid_invoice_date' using errcode = 'P0001';
  end if;
  if v_total is null or v_total < 0 then
    raise exception 'invalid_invoice_total' using errcode = 'P0001';
  end if;
  if v_method is not null and v_method not in ('PUE', 'PPD') then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end if;
  if v_form is not null and v_form !~ '^[0-9]{2}$' then
    raise exception 'invalid_payment_form' using errcode = 'P0001';
  end if;
  if v_use is not null and v_use !~ '^[A-Z]{1,2}[0-9]{2}$' then
    raise exception 'invalid_cfdi_use' using errcode = 'P0001';
  end if;
  if v_rfc is not null and v_rfc !~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' then
    raise exception 'invalid_rfc' using errcode = 'P0001';
  end if;
  if (v_series is not null and char_length(v_series) > 25)
     or (v_number is not null and char_length(v_number) > 40) then
    raise exception 'invalid_invoice_folio' using errcode = 'P0001';
  end if;
  if v_name is not null and char_length(v_name) > 254 then
    raise exception 'invalid_tax_name' using errcode = 'P0001';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;
  if (v_xml is not null and v_xml !~ '^factura/') or (v_pdf is not null and v_pdf !~ '^factura/') then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  -- Lo que no cuadra se confirma antes de registrar.
  if abs(v_total - v_sales_total) > 0.005 then
    v_reasons := v_reasons || 'total'::text;
  end if;
  if v_rfc is not null and v_customer.rfc is not null and v_rfc <> v_customer.rfc then
    v_reasons := v_reasons || 'rfc'::text;
  end if;
  if cardinality(v_reasons) > 0 and not v_confirm then
    raise exception 'invoice_confirm' using errcode = 'P0001', detail = jsonb_build_object(
      'reasons', to_jsonb(v_reasons),
      'total', v_total,
      'sales_total', v_sales_total,
      'receiver_rfc', v_rfc,
      'customer_rfc', v_customer.rfc
    )::text;
  end if;

  insert into public.invoices (
    customer_id, fiscal_uuid, series, number, issued_on, total, payment_method,
    payment_form, cfdi_use, receiver_rfc, receiver_name, xml_path, pdf_path, notes, user_id
  ) values (
    v_customer_id, v_uuid, v_series, v_number, v_issued, v_total, v_method,
    v_form, v_use, coalesce(v_rfc, v_customer.rfc), coalesce(v_name, v_customer.tax_name),
    v_xml, v_pdf, v_notes, auth.uid()
  )
  returning id into v_id;

  insert into public.invoice_sales (invoice_id, sale_id, amount)
  select v_id, s.id, s.total from public.sales s where s.id = any (v_ids);

  update public.sales
  set invoice_id = v_id, requires_invoice = true
  where id = any (v_ids);

  -- La factura trae los datos fiscales del cliente: llenan los que faltaban
  -- (nunca con el RFC genérico de público en general o de extranjeros).
  if v_save and coalesce(v_rfc, '') not in ('XAXX010101000', 'XEXX010101000') then
    perform set_config('app.tax_data', 'on', true);
    update public.customers
    set rfc = coalesce(rfc, v_rfc),
        tax_name = coalesce(tax_name, v_name),
        cfdi_use = coalesce(cfdi_use, v_use)
    where id = v_customer_id;
    perform set_config('app.tax_data', 'off', true);
  end if;

  v_label := coalesce(nullif(concat_ws('-', v_series, v_number), ''), left(v_uuid, 8));

  for v_sale in
    select s.id, s.folio, s.total from public.sales s where s.id = any (v_ids)
  loop
    perform public.log_activity(
      'venta.facturada', 'sale', v_sale.id::text,
      jsonb_build_object(
        'folio', v_sale.folio, 'name', v_customer.name, 'invoice', v_label,
        'fiscal_uuid', v_uuid, 'amount', v_sale.total, 'invoice_total', v_total,
        'sales', v_count
      )
    );
  end loop;

  return jsonb_build_object(
    'invoice_id', v_id, 'label', v_label, 'sales', v_count, 'folios', to_jsonb(v_folios)
  );
end;
$$;

-- La cancelación se hace en el SAT; aquí se registra con su motivo (01 con
-- errores y relación, 02 con errores sin relación, 03 no se llevó a cabo, 04
-- en factura global). Sus ventas quedan libres: si siguen pidiendo factura,
-- vuelven a «por facturar».
create or replace function public.cancel_invoice(
  p_invoice_id uuid,
  p_reason text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice  public.invoices%rowtype;
  v_customer text;
  v_label    text;
  v_notes    text := nullif(btrim(coalesce(p_notes, '')), '');
  v_sale     record;
begin
  perform public.assert_permission('facturas.registrar');

  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'invoice_not_found' using errcode = 'P0001';
  end if;
  if v_invoice.status = 'cancelada' then
    raise exception 'invoice_cancelled' using errcode = 'P0001';
  end if;
  if p_reason is null or p_reason not in ('01', '02', '03', '04') then
    raise exception 'invalid_cancel_reason' using errcode = 'P0001';
  end if;
  if v_notes is not null and char_length(v_notes) > 300 then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  update public.invoices
  set status = 'cancelada',
      cancel_reason = p_reason,
      cancel_notes = v_notes,
      cancelled_at = now(),
      cancelled_by = auth.uid()
  where id = p_invoice_id;

  update public.sales set invoice_id = null where invoice_id = p_invoice_id;

  v_label := coalesce(
    nullif(concat_ws('-', v_invoice.series, v_invoice.number), ''),
    left(v_invoice.fiscal_uuid, 8)
  );
  select c.name into v_customer from public.customers c where c.id = v_invoice.customer_id;

  for v_sale in
    select s.id, s.folio, s.total
    from public.invoice_sales x
    join public.sales s on s.id = x.sale_id
    where x.invoice_id = p_invoice_id
  loop
    perform public.log_activity(
      'venta.factura_cancelada', 'sale', v_sale.id::text,
      jsonb_build_object(
        'folio', v_sale.folio, 'name', v_customer, 'invoice', v_label,
        'fiscal_uuid', v_invoice.fiscal_uuid, 'amount', v_sale.total,
        'cancel_reason', p_reason, 'notes', v_notes
      )
    );
  end loop;

  return jsonb_build_object('invoice_id', p_invoice_id, 'label', v_label);
end;
$$;

-- Sube o cambia el PDF o el XML de una factura ya registrada. Devuelve la ruta
-- anterior para que la app la borre de Storage.
create or replace function public.set_invoice_file(p_invoice_id uuid, p_kind text, p_path text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices%rowtype;
  v_path    text := nullif(btrim(coalesce(p_path, '')), '');
  v_old     text;
begin
  perform public.assert_permission('facturas.registrar');
  if p_kind is null or p_kind not in ('xml', 'pdf') then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;
  if v_path is not null and v_path !~ '^factura/' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'invoice_not_found' using errcode = 'P0001';
  end if;

  if p_kind = 'xml' then
    v_old := v_invoice.xml_path;
    update public.invoices set xml_path = v_path where id = p_invoice_id;
  else
    v_old := v_invoice.pdf_path;
    update public.invoices set pdf_path = v_path where id = p_invoice_id;
  end if;

  perform public.log_activity(
    'factura.archivo', 'invoice', p_invoice_id::text,
    jsonb_build_object(
      'invoice', coalesce(
        nullif(concat_ws('-', v_invoice.series, v_invoice.number), ''),
        left(v_invoice.fiscal_uuid, 8)
      ),
      'kind', p_kind,
      'removed', v_path is null
    )
  );
  return v_old;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. La cotización guarda si pide factura
-- ----------------------------------------------------------------------------

-- Igual que en la 0024, más `requires_invoice` en el payload: sin la llave,
-- una cotización nueva toma lo de su cliente («siempre pide factura») y una
-- guardada conserva lo que tenía. El portal del vendedor no la manda, así que
-- sus pedidos nuevos siguen lo del cliente.
create or replace function public.save_quote_internal(payload jsonb, p_log boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id          uuid;
  v_existing    public.quotes%rowtype;
  v_customer    public.customers%rowtype;
  v_date        date;
  v_valid       date;
  v_payment     public.sale_payment_method;
  v_discount    numeric(14, 2);
  v_lines       jsonb;
  v_line        jsonb;
  v_old_lines   jsonb := '{}'::jsonb;
  v_pres        public.product_presentations%rowtype;
  v_product     public.products%rowtype;
  v_qty         numeric;
  v_pct         numeric;
  v_given       numeric;
  v_price       numeric;
  v_source      public.price_source;
  v_can_price   boolean;
  v_seen        uuid[] := '{}';
  v_kept        boolean;
  v_index       integer := 0;
  v_folio       text;
  v_subtotal    numeric(14, 2);
  v_total       numeric(14, 2);
  v_kind        public.delivery_kind;
  v_vehicle     uuid;
  v_ddate       date;
  v_addr        public.customer_addresses%rowtype;
  v_addr_id     uuid;
  v_zone        uuid;
  v_label       text := nullif(trim(coalesce(payload ->> 'save_address_label', '')), '');
  v_address     text := nullif(trim(coalesce(payload ->> 'address', '')), '');
  v_refs        text := nullif(trim(coalesce(payload ->> 'delivery_references', '')), '');
  v_location    text := nullif(trim(coalesce(payload ->> 'location', '')), '');
  v_invoice     boolean;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  begin
    v_id := nullif(payload ->> 'id', '')::uuid;
  exception when others then
    raise exception 'quote_not_found' using errcode = 'P0001';
  end;

  if v_id is not null then
    select * into v_existing from public.quotes where id = v_id for update;
    if not found then
      raise exception 'quote_not_found' using errcode = 'P0001';
    end if;
    if v_existing.status = 'convertida' then
      raise exception 'quote_converted' using errcode = 'P0001';
    end if;
    select coalesce(jsonb_object_agg(
      ql.presentation_id::text,
      jsonb_build_object('unit_price', ql.unit_price, 'price_source', ql.price_source)
    ), '{}'::jsonb)
    into v_old_lines
    from public.quote_lines ql where ql.quote_id = v_id;
  end if;

  begin
    select * into v_customer from public.customers where id = (payload ->> 'customer_id')::uuid;
  exception when others then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end;
  if v_customer.id is null then
    raise exception 'customer_not_found' using errcode = 'P0001';
  end if;
  if not v_customer.is_active then
    raise exception 'customer_inactive' using errcode = 'P0001';
  end if;

  begin
    v_date := coalesce(nullif(payload ->> 'date', '')::date, public.business_today());
    v_valid := coalesce(nullif(payload ->> 'valid_until', '')::date, v_date + 15);
  exception when others then
    raise exception 'invalid_date' using errcode = 'P0001';
  end;
  if v_valid < v_date then
    raise exception 'invalid_valid_until' using errcode = 'P0001';
  end if;

  begin
    v_payment := nullif(payload ->> 'proposed_payment', '')::public.sale_payment_method;
  exception when others then
    raise exception 'invalid_payment_method' using errcode = 'P0001';
  end;

  begin
    v_discount := round(coalesce(nullif(payload ->> 'global_discount', '')::numeric, 0), 2);
  exception when others then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end;
  if v_discount < 0 then
    raise exception 'invalid_discount' using errcode = 'P0001';
  end if;

  v_lines := payload -> 'lines';
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'lines_required' using errcode = 'P0001';
  end if;

  -- Entrega: opcional mientras sea cotización; se valida lo que llega.
  begin
    v_kind := nullif(payload ->> 'delivery_kind', '')::public.delivery_kind;
  exception when others then
    raise exception 'invalid_delivery_kind' using errcode = 'P0001';
  end;

  if v_kind = 'domicilio' then
    begin
      v_vehicle := nullif(payload ->> 'vehicle_id', '')::uuid;
    exception when others then
      raise exception 'vehicle_not_found' using errcode = 'P0001';
    end;
    if v_vehicle is not null and not exists (
      select 1 from public.warehouses w
      where w.id = v_vehicle and w.kind = 'vehiculo' and w.is_active
    ) then
      raise exception 'vehicle_not_found' using errcode = 'P0001';
    end if;

    begin
      v_ddate := nullif(payload ->> 'delivery_date', '')::date;
    exception when others then
      raise exception 'invalid_delivery_date' using errcode = 'P0001';
    end;
    if v_ddate is not null and v_ddate < v_date then
      raise exception 'invalid_delivery_date' using errcode = 'P0001';
    end if;

    begin
      v_addr_id := nullif(payload ->> 'delivery_address_id', '')::uuid;
    exception when others then
      raise exception 'address_not_found' using errcode = 'P0001';
    end;

    if v_addr_id is not null then
      select * into v_addr
      from public.customer_addresses
      where id = v_addr_id and customer_id = v_customer.id and is_active;
      if v_addr.id is null then
        raise exception 'address_not_found' using errcode = 'P0001';
      end if;
    else
      begin
        v_zone := nullif(payload ->> 'delivery_zone_id', '')::uuid;
      exception when others then
        raise exception 'zone_not_found' using errcode = 'P0001';
      end;
      if v_zone is not null and not exists (select 1 from public.zones where id = v_zone) then
        raise exception 'zone_not_found' using errcode = 'P0001';
      end if;

      if v_label is not null and (v_address is not null or v_location is not null) then
        if char_length(v_label) > 60 then
          raise exception 'invalid_address_label' using errcode = 'P0001';
        end if;
        insert into public.customer_addresses (
          customer_id, label, address, delivery_references, location, zone_id, is_default
        ) values (
          v_customer.id, v_label, v_address, v_refs, v_location, v_zone,
          not exists (
            select 1 from public.customer_addresses
            where customer_id = v_customer.id and is_default and is_active
          )
        )
        returning * into v_addr;
      end if;
    end if;

    -- Una dirección guardada manda: la cotización imprime sus datos.
    if v_addr.id is not null then
      v_addr_id := v_addr.id;
      v_address := v_addr.address;
      v_refs := v_addr.delivery_references;
      v_location := v_addr.location;
      v_zone := v_addr.zone_id;
    end if;
  elsif v_kind = 'mostrador' then
    v_address := null;
    v_refs := null;
    v_location := null;
  end if;

  -- Factura: la pide el payload; sin la llave, una nueva toma lo de su
  -- cliente («siempre pide factura») y una guardada conserva lo que tenía.
  begin
    v_invoice := nullif(payload ->> 'requires_invoice', '')::boolean;
  exception when others then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end;
  if v_invoice is null then
    v_invoice := case
      when v_existing.id is null then v_customer.always_invoice
      else v_existing.requires_invoice
    end;
  end if;

  v_can_price := public.has_permission('ventas.cambiar_precio');

  if v_id is null then
    insert into public.quotes (
      customer_id, date, valid_until, proposed_payment, global_discount,
      location, address, delivery_references, notes, user_id,
      delivery_kind, vehicle_id, delivery_date, delivery_address_id, delivery_zone_id,
      requires_invoice
    ) values (
      v_customer.id, v_date, v_valid, v_payment, v_discount,
      v_location, v_address, v_refs,
      nullif(trim(coalesce(payload ->> 'notes', '')), ''),
      auth.uid(),
      v_kind, v_vehicle, v_ddate, v_addr_id, v_zone,
      v_invoice
    )
    returning id, folio into v_id, v_folio;
  else
    update public.quotes
    set customer_id = v_customer.id,
        date = v_date,
        valid_until = v_valid,
        proposed_payment = v_payment,
        global_discount = v_discount,
        location = v_location,
        address = v_address,
        delivery_references = v_refs,
        notes = nullif(trim(coalesce(payload ->> 'notes', '')), ''),
        delivery_kind = v_kind,
        vehicle_id = v_vehicle,
        delivery_date = v_ddate,
        delivery_address_id = v_addr_id,
        delivery_zone_id = v_zone,
        requires_invoice = v_invoice
    where id = v_id
    returning folio into v_folio;
    delete from public.quote_lines where quote_id = v_id;
  end if;

  for v_line in select * from jsonb_array_elements(v_lines) loop
    begin
      select * into v_pres
      from public.product_presentations
      where id = (v_line ->> 'presentation_id')::uuid;
    exception when others then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end;
    if v_pres.id is null then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    -- Fuera del catálogo solo entra si la cotización que se edita ya la llevaba.
    v_kept := (v_old_lines -> v_pres.id::text) is not null;
    if not v_pres.is_active and not v_kept then
      raise exception 'presentation_not_found' using errcode = 'P0001';
    end if;
    if v_pres.id = any (v_seen) then
      raise exception 'duplicate_line' using errcode = 'P0001', detail = v_pres.name;
    end if;
    v_seen := v_seen || v_pres.id;

    select * into v_product from public.products where id = v_pres.product_id;
    if not v_product.is_active and not v_kept then
      raise exception 'product_inactive' using errcode = 'P0001', detail = v_product.name;
    end if;

    begin
      v_qty := round((v_line ->> 'qty')::numeric, 3);
      v_pct := round(coalesce(nullif(v_line ->> 'line_discount_pct', '')::numeric, 0), 2);
      v_given := round(nullif(v_line ->> 'unit_price', '')::numeric, 2);
    exception when others then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end;
    if v_qty is null or v_qty <= 0 then
      raise exception 'invalid_qty' using errcode = 'P0001';
    end if;
    if v_pct < 0 or v_pct > 100 then
      raise exception 'invalid_discount' using errcode = 'P0001';
    end if;

    select r.price, r.source into v_price, v_source
    from public.resolve_price(v_customer.id, v_pres.id, v_qty) r;

    if v_given is not null and v_given <> v_price then
      if v_given < 0 then
        raise exception 'invalid_price' using errcode = 'P0001';
      end if;
      if v_can_price or (
        v_old_lines -> v_pres.id::text ->> 'price_source' = 'manual'
        and (v_old_lines -> v_pres.id::text ->> 'unit_price')::numeric = v_given
      ) then
        v_price := v_given;
        v_source := 'manual';
      end if;
    end if;

    insert into public.quote_lines (
      quote_id, product_id, presentation_id, qty, unit_price, price_source,
      line_discount_pct, sort_order
    ) values (
      v_id, v_product.id, v_pres.id, v_qty, v_price, v_source, v_pct, v_index
    );
    v_index := v_index + 1;
  end loop;

  select coalesce(sum(subtotal), 0) into v_subtotal from public.quote_lines where quote_id = v_id;
  if v_discount > v_subtotal then
    raise exception 'discount_exceeds_subtotal' using errcode = 'P0001';
  end if;
  v_total := v_subtotal - v_discount;
  update public.quotes set subtotal = v_subtotal, total = v_total where id = v_id;

  if p_log then
    perform public.log_activity(
      case when v_existing.id is null then 'cotizacion.creada' else 'cotizacion.editada' end,
      'quote', v_id::text,
      jsonb_build_object('folio', v_folio, 'name', v_customer.name, 'lines', v_index, 'total', v_total)
    );
  end if;

  return jsonb_build_object(
    'quote_id', v_id, 'folio', v_folio, 'subtotal', v_subtotal, 'total', v_total
  );
end;
$$;

revoke execute on function public.save_quote_internal(jsonb, boolean)
  from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 9. La vista de pedidos: si pide factura y en qué va
-- ----------------------------------------------------------------------------

-- Igual que en la 0028 más, al final, `requires_invoice` (de la venta o, sin
-- ella, de la cotización), `invoice_status` (solo con venta: por_facturar |
-- facturada | por_corregir, cuando la venta se canceló o cambió de total
-- después de facturarla) e `invoice_id`.
create or replace view public.orders
with (security_invoker = true) as
with base as (
  select
    q.id               as quote_id,
    q.folio            as quote_folio,
    q.status::text     as quote_status,
    q.date             as quote_date,
    q.valid_until,
    q.lost_reason,
    q.customer_id      as quote_customer_id,
    q.total            as quote_total,
    q.created_at       as quote_created_at,
    q.updated_at       as quote_updated_at,
    q.delivery_kind::text as quote_delivery_kind,
    q.delivery_date    as quote_delivery_date,
    q.vehicle_id       as quote_vehicle_id,
    s.id               as sale_id,
    q.ordered_at,
    q.user_id          as quote_user_id,
    q.ordered_source,
    q.requires_invoice  as quote_requires_invoice
  from public.quotes q
  left join public.sales s on s.id = q.sale_id
  union all
  select
    null::uuid, null::text, null::text, null::date, null::date, null::text,
    null::uuid, null::numeric, null::timestamptz, null::timestamptz,
    null::text, null::date, null::uuid,
    s.id,
    null::timestamptz, null::uuid,
    null::text,
    null::boolean
  from public.sales s
  where not exists (select 1 from public.quotes q where q.sale_id = s.id)
)
select
  coalesce(b.quote_id, b.sale_id)                       as id,
  b.quote_id,
  b.quote_folio,
  b.quote_status,
  b.quote_date,
  b.valid_until,
  b.lost_reason,
  s.id                                                  as sale_id,
  s.folio                                               as sale_folio,
  s.status::text                                        as sale_status,
  coalesce(s.customer_id, b.quote_customer_id)          as customer_id,
  c.name                                                as customer_name,
  c.contact_name                                        as customer_contact,
  c.phone                                               as customer_phone,
  coalesce(s.date, b.quote_date)                        as date,
  coalesce(b.quote_created_at, s.created_at)            as created_at,
  greatest(b.quote_updated_at, s.updated_at)            as updated_at,
  coalesce(s.total, b.quote_total, 0)::numeric(14, 2)   as total,
  coalesce(s.paid_amount, 0)::numeric(14, 2)            as paid_amount,
  (case when s.status = 'activa' then s.total - s.paid_amount else 0 end)::numeric(14, 2)
                                                        as balance,
  s.payment_method::text                                as payment_method,
  coalesce(s.pending_payment, false)                    as pending_payment,
  coalesce(s.delivery_kind::text, b.quote_delivery_kind) as delivery_kind,
  s.delivery_status::text                               as delivery_status,
  coalesce(s.delivery_date, b.quote_delivery_date)      as delivery_date,
  s.delivered_at,
  w.name                                                as vehicle_name,
  coalesce(s.zone_id, c.zone_id)                        as zone_id,
  z.name                                                as zone_name,
  coalesce(r.overdue_amount, 0)::numeric(14, 2)         as overdue_amount,
  coalesce(r.days_late, 0)::integer                     as days_late,
  r.next_due_date,
  case
    when s.id is not null and s.status = 'cancelada' then 'cancelado'
    when s.id is null and b.quote_status = 'convertida' then 'confirmado'
    when s.id is null and b.quote_status = 'perdida' then 'perdida'
    when s.id is null and b.ordered_at is not null then 'pedido'
    when s.id is null and b.valid_until < public.business_today() then 'vencida'
    when s.id is null then 'cotizacion'
    when s.delivery_status <> 'entregada' then 'por_entregar'
    when s.total - s.paid_amount > 0 then 'por_cobrar'
    else 'cerrado'
  end                                                   as stage,
  b.ordered_at,
  coalesce(b.quote_user_id, s.user_id)                  as created_by,
  u.full_name                                           as created_by_name,
  b.ordered_source,
  coalesce(s.requires_invoice, b.quote_requires_invoice, false) as requires_invoice,
  case
    when s.id is null then null
    when s.invoice_id is not null
      and (s.status = 'cancelada' or abs(s.total - coalesce(ix.amount, s.total)) > 0.005)
      then 'por_corregir'
    when s.invoice_id is not null then 'facturada'
    when s.status = 'activa' and s.requires_invoice then 'por_facturar'
  end                                                   as invoice_status,
  s.invoice_id
from base b
left join public.sales s on s.id = b.sale_id
left join public.customers c on c.id = coalesce(s.customer_id, b.quote_customer_id)
left join public.warehouses w on w.id = coalesce(s.vehicle_id, b.quote_vehicle_id)
left join public.zones z on z.id = coalesce(s.zone_id, c.zone_id)
left join public.receivables r on r.sale_id = s.id
left join public.profiles u on u.id = coalesce(b.quote_user_id, s.user_id)
left join public.invoice_sales ix on ix.invoice_id = s.invoice_id and ix.sale_id = s.id;

grant select on public.orders to authenticated;
