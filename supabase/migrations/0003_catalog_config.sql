-- ============================================================================
-- 0003 · Catálogos de configuración
--
--   zones               — zonas de reparto (cada venta copia la zona del
--                         cliente en el momento; fase 5).
--   customer_types      — tipo de cliente con la tarifa por defecto
--                         (general | mayoreo) que usa resolve_price (fase 4).
--   expense_categories  — categorías de egresos. Las de sistema (`code`)
--                         las usan los egresos automáticos: compra (fase 3) y
--                         merma (fase 2).
--   income_categories   — categorías de ingresos. De sistema: venta y abono
--                         (fase 5).
--
-- Borrado lógico (`is_active`). Lectura para usuarios activos; alta y edición
-- con `configuracion.catalogos`. Las categorías de sistema no se desactivan
-- ni cambian de código.
-- ============================================================================

create type public.price_tier as enum ('general', 'mayoreo');

-- ----------------------------------------------------------------------------
-- 1. Tablas
-- ----------------------------------------------------------------------------

create table public.zones (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint zones_name_length check (char_length(trim(name)) >= 2)
);
create unique index zones_name_unique on public.zones (lower(name));
create trigger zones_set_updated_at
  before update on public.zones
  for each row execute function public.set_updated_at();

create table public.customer_types (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  default_price_tier  public.price_tier not null default 'general',
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint customer_types_name_length check (char_length(trim(name)) >= 2)
);
create unique index customer_types_name_unique on public.customer_types (lower(name));
create trigger customer_types_set_updated_at
  before update on public.customer_types
  for each row execute function public.set_updated_at();

create table public.expense_categories (
  id          uuid primary key default gen_random_uuid(),
  code        text unique,
  name        text not null,
  is_system   boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint expense_categories_name_length check (char_length(trim(name)) >= 2)
);
create unique index expense_categories_name_unique on public.expense_categories (lower(name));
create trigger expense_categories_set_updated_at
  before update on public.expense_categories
  for each row execute function public.set_updated_at();

create table public.income_categories (
  id          uuid primary key default gen_random_uuid(),
  code        text unique,
  name        text not null,
  is_system   boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint income_categories_name_length check (char_length(trim(name)) >= 2)
);
create unique index income_categories_name_unique on public.income_categories (lower(name));
create trigger income_categories_set_updated_at
  before update on public.income_categories
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Protección de categorías de sistema
-- ----------------------------------------------------------------------------

create or replace function public.protect_system_category()
returns trigger
language plpgsql
as $$
begin
  if new.is_system <> old.is_system or new.code is distinct from old.code then
    raise exception 'system_category' using errcode = 'P0001';
  end if;
  if old.is_system and not new.is_active then
    raise exception 'system_category' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger expense_categories_protect_system
  before update on public.expense_categories
  for each row execute function public.protect_system_category();

create trigger income_categories_protect_system
  before update on public.income_categories
  for each row execute function public.protect_system_category();

-- ----------------------------------------------------------------------------
-- 3. RLS
-- ----------------------------------------------------------------------------

alter table public.zones              enable row level security;
alter table public.customer_types     enable row level security;
alter table public.expense_categories enable row level security;
alter table public.income_categories  enable row level security;

create policy zones_select on public.zones
  for select to authenticated using (public.is_active_user());
create policy zones_insert on public.zones
  for insert to authenticated with check (public.has_permission('configuracion.catalogos'));
create policy zones_update on public.zones
  for update to authenticated
  using (public.has_permission('configuracion.catalogos'))
  with check (public.has_permission('configuracion.catalogos'));

create policy customer_types_select on public.customer_types
  for select to authenticated using (public.is_active_user());
create policy customer_types_insert on public.customer_types
  for insert to authenticated with check (public.has_permission('configuracion.catalogos'));
create policy customer_types_update on public.customer_types
  for update to authenticated
  using (public.has_permission('configuracion.catalogos'))
  with check (public.has_permission('configuracion.catalogos'));

create policy expense_categories_select on public.expense_categories
  for select to authenticated using (public.is_active_user());
create policy expense_categories_insert on public.expense_categories
  for insert to authenticated with check (public.has_permission('configuracion.catalogos'));
create policy expense_categories_update on public.expense_categories
  for update to authenticated
  using (public.has_permission('configuracion.catalogos'))
  with check (public.has_permission('configuracion.catalogos'));

create policy income_categories_select on public.income_categories
  for select to authenticated using (public.is_active_user());
create policy income_categories_insert on public.income_categories
  for insert to authenticated with check (public.has_permission('configuracion.catalogos'));
create policy income_categories_update on public.income_categories
  for update to authenticated
  using (public.has_permission('configuracion.catalogos'))
  with check (public.has_permission('configuracion.catalogos'));

-- ----------------------------------------------------------------------------
-- 4. Semillas
-- ----------------------------------------------------------------------------

insert into public.zones (name) values
  ('Norte'), ('Sur'), ('Centro'), ('Oriente'), ('Poniente');

insert into public.customer_types (name, default_price_tier) values
  ('General',   'general'),
  ('Mayorista', 'mayoreo');

-- Propuesta §2.10 + «Merma» (egreso automático de la fase 2).
insert into public.expense_categories (code, name, is_system) values
  ('compra', 'Compra de huevo', true),
  ('merma',  'Merma',           true),
  (null,     'Combustible',     false),
  (null,     'Transporte',      false),
  (null,     'Nómina',          false),
  (null,     'Reparaciones',    false),
  (null,     'Servicios',       false),
  (null,     'Renta',           false),
  (null,     'Mantenimiento',   false),
  (null,     'Otros gastos',    false);

-- Propuesta §2.9: ingresos automáticos por venta y abono, más manuales.
insert into public.income_categories (code, name, is_system) values
  ('venta', 'Venta',            true),
  ('abono', 'Abono de cliente', true),
  (null,    'Otros ingresos',   false);
