-- ============================================================================
-- 0001 · Base
--
-- Piezas transversales que usan todas las migraciones siguientes:
--   - Dominio `money_amount` = numeric(14,2). (No se llama `money` porque
--     Postgres ya trae un tipo `money` en pg_catalog que ganaría la resolución
--     de nombres; el dominio propio evita esa trampa.)
--   - `set_updated_at()` — trigger BEFORE UPDATE para `updated_at`.
--   - `folio_counters` + `next_folio(prefix)` — folios consecutivos por prefijo
--     (`CLI-`, `PRD-`, `PRV-`, `CMP-`, `COT-`, `VTA-`, `CTE-`): `VTA-000123`.
-- ============================================================================

create domain public.money_amount as numeric(14, 2);

-- ----------------------------------------------------------------------------
-- set_updated_at()
-- ----------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Folios
-- ----------------------------------------------------------------------------

create table public.folio_counters (
  prefix      text primary key,
  last_value  integer not null default 0 check (last_value >= 0),
  updated_at  timestamptz not null default now()
);

alter table public.folio_counters enable row level security;
-- Sin políticas: solo las funciones SECURITY DEFINER tocan esta tabla.

-- next_folio('VTA-') → 'VTA-000001', 'VTA-000002', …
-- El UPSERT con RETURNING toma el bloqueo de fila, así que dos transacciones
-- concurrentes nunca reciben el mismo número.
create or replace function public.next_folio(p_prefix text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_value integer;
begin
  if p_prefix is null or length(trim(p_prefix)) = 0 then
    raise exception 'folio_prefix_required' using errcode = 'P0001';
  end if;

  insert into public.folio_counters as fc (prefix, last_value)
  values (p_prefix, 1)
  on conflict (prefix) do update
    set last_value = fc.last_value + 1,
        updated_at = now()
  returning fc.last_value into v_value;

  return p_prefix || lpad(v_value::text, 6, '0');
end;
$$;

-- Solo la usan triggers y RPCs SECURITY DEFINER; nadie la llama desde la app.
revoke execute on function public.next_folio(text) from public, anon, authenticated;
