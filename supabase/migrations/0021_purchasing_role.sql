-- ============================================================================
-- LA YEMA · 0021 · Rol «Encargado de compras» (28/09/2026)
-- ============================================================================
-- Todo lo de compras ya existía; lo que faltaba era un rol que SOLO compre y
-- las tres piezas que ese rol necesita para que la app se sienta completa:
--
--   · Rol de sistema `comprador` (nivel 10, como Empleado): ve y registra
--     compras, administra proveedores, lee productos y existencias. No ve
--     pedidos, clientes, cobranza, caja ni egresos, así que no sabe a quién le
--     vendemos ni a cuánto. Su compra sí mueve el costo (eso es una compra) y
--     el cambio queda pendiente para quien tenga `precios.editar`.
--   · Permiso nuevo `reportes.ver_compras`: el reporte de Compras y su CSV sin
--     abrir utilidad, cuentas por cobrar ni cortes (que es lo que pasaba al
--     darle `reportes.ver_finanzas`).
--   · `dashboard_summary` gana su bloque `purchases` con `compras.ver`
--     (comprado del mes, últimas compras y costos por trasladar), así el
--     Inicio de este rol tiene su número.
--   · `global_search` suma proveedores y compras: sigue siendo SECURITY
--     INVOKER, así que la RLS decide qué ve cada rol.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Permiso nuevo y rol
-- ----------------------------------------------------------------------------

insert into public.permissions (key, module, action, label, sort_order) values
  ('reportes.ver_compras', 'reportes', 'ver_compras', 'Ver el reporte de compras', 133)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, 'reportes.ver_compras'
from public.roles r
where r.code = 'admin'
on conflict do nothing;

-- Encargado de compras: su módulo completo y lo que necesita para comprar.
-- Sin `productos.crear` ni `productos.editar` a propósito: ese permiso incluye
-- el precio de lista de cada presentación (`save_presentation`).
insert into public.roles (code, name, level, is_system)
values ('comprador', 'Encargado de compras', 10, true)
on conflict do nothing;

insert into public.role_permissions (role_id, permission_key)
select r.id, k
from public.roles r
cross join unnest(array[
  'compras.ver', 'compras.registrar',
  'proveedores.ver', 'proveedores.crear', 'proveedores.editar',
  'productos.ver',
  'inventario.ver',
  'reportes.ver_compras', 'reportes.exportar'
]) as k
where r.code = 'comprador'
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- 2. El reporte de compras deja de exigir finanzas
-- ----------------------------------------------------------------------------

-- Igual que en la 0010, pero con el permiso propio del reporte. Lo abre quien
-- ve finanzas (Administrador) o quien solo ve compras (Encargado de compras).
create or replace function public.report_purchases(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_any_permission(array['reportes.ver_finanzas', 'reportes.ver_compras']) then
    raise exception 'permission_denied' using errcode = 'P0001', detail = 'reportes.ver_compras';
  end if;

  return jsonb_build_object(
    'total', (
      select coalesce(sum(total), 0) from public.purchases where date between p_from and p_to
    ),
    'count', (select count(*) from public.purchases where date between p_from and p_to),
    'by_supplier', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.total desc), '[]'::jsonb)
      from (
        select s.id as supplier_id, s.name as supplier, sum(p.total) as total, count(*) as count
        from public.purchases p
        join public.suppliers s on s.id = p.supplier_id
        where p.date between p_from and p_to
        group by s.id, s.name
      ) t
    ),
    'by_product', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.total desc), '[]'::jsonb)
      from (
        select pr.name as product, pr.base_unit,
               sum(round(pl.qty * pl.factor, 3)) as qty_base, sum(pl.subtotal) as total
        from public.purchase_lines pl
        join public.purchases p on p.id = pl.purchase_id
        join public.products pr on pr.id = pl.product_id
        where p.date between p_from and p_to
        group by pr.name, pr.base_unit
      ) t
    )
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Tablero de Inicio: bloque de compras
-- ----------------------------------------------------------------------------

-- Igual que en la 0010 más `purchases` con `compras.ver`. Los bloques que el
-- rol no puede ver siguen llegando en null y la UI no los renderiza.
create or replace function public.dashboard_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today      date := public.business_today();
  v_month      date := date_trunc('month', public.business_today())::date;
  v_sales      jsonb;
  v_finance    jsonb;
  v_inventory  jsonb;
  v_cash       jsonb;
  v_purchases  jsonb;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  if public.has_any_permission(array['reportes.ver', 'ventas.ver']) then
    select jsonb_build_object(
      'today_total', coalesce(sum(s.total) filter (where s.date = v_today), 0),
      'today_count', count(*) filter (where s.date = v_today),
      'month_total', coalesce(sum(s.total), 0),
      'month_count', count(*)
    )
    into v_sales
    from public.sales s
    where s.status = 'activa' and s.date between v_month and v_today;

    v_sales := v_sales || jsonb_build_object(
      'latest', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
        from (
          select s.id, s.folio, c.name as customer, s.total, s.payment_method, s.status,
                 s.payment_status, s.date, s.created_at
          from public.sales s
          join public.customers c on c.id = s.customer_id
          order by s.created_at desc
          limit 6
        ) t
      )
    );
  end if;

  if public.has_permission('reportes.ver_finanzas') then
    v_finance := jsonb_build_object(
      'income_today', (
        select coalesce(sum(amount), 0) from public.incomes
        where voided_at is null and date = v_today),
      'income_month', (
        select coalesce(sum(amount), 0) from public.incomes
        where voided_at is null and date between v_month and v_today),
      'expense_today', (
        select coalesce(sum(amount), 0) from public.expenses
        where voided_at is null and date = v_today),
      'expense_month', (
        select coalesce(sum(amount), 0) from public.expenses
        where voided_at is null and date between v_month and v_today),
      'receivable_total', (
        select coalesce(sum(balance), 0) from public.receivables where balance > 0),
      'receivable_overdue', (
        select coalesce(sum(balance), 0) from public.receivables
        where balance > 0 and days_late > 0),
      'overdue_sales', (
        select count(*) from public.receivables where balance > 0 and days_late > 0),
      'customers_with_debt', (
        select count(distinct customer_id) from public.receivables where balance > 0)
    );
  end if;

  if public.has_permission('inventario.ver') then
    v_inventory := jsonb_build_object(
      'units', (
        select coalesce(jsonb_agg(to_jsonb(u) order by u.qty desc), '[]'::jsonb)
        from (
          select p.base_unit as unit, sum(t.qty) as qty, count(*) as products
          from public.stock_totals t
          join public.products p on p.id = t.product_id
          where p.is_active and t.qty > 0
          group by p.base_unit
        ) u
      ),
      'low', (
        select coalesce(jsonb_agg(to_jsonb(l) order by l.name), '[]'::jsonb)
        from (
          select p.id, p.name, p.base_unit as unit, t.qty, p.min_stock
          from public.stock_totals t
          join public.products p on p.id = t.product_id
          where p.is_active and t.is_low
        ) l
      )
    );
  end if;

  if public.has_permission('caja.ver') then
    v_cash := jsonb_build_object(
      'closed_today', exists (select 1 from public.cash_closings where date = v_today),
      'last_date', (select max(date) from public.cash_closings)
    );
  end if;

  -- Compras del mes, las últimas y los costos que todavía no se trasladan a
  -- los precios (el aviso es para quien tenga `precios.editar`).
  if public.has_permission('compras.ver') then
    select jsonb_build_object(
      'month_total', coalesce(sum(p.total), 0),
      'month_count', count(*)
    )
    into v_purchases
    from public.purchases p
    where p.date between v_month and v_today;

    v_purchases := v_purchases || jsonb_build_object(
      'pending_costs', (select count(*) from public.presentation_cost_changes where pending),
      'latest', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
        from (
          select p.id, p.folio, s.name as supplier, p.total, p.date, p.created_at
          from public.purchases p
          join public.suppliers s on s.id = p.supplier_id
          order by p.created_at desc
          limit 6
        ) t
      )
    );
  end if;

  return jsonb_build_object(
    'today', v_today, 'sales', v_sales, 'finance', v_finance, 'inventory', v_inventory,
    'cash', v_cash, 'purchases', v_purchases
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Búsqueda global: proveedores y compras
-- ----------------------------------------------------------------------------

-- Igual que en la 0010 más proveedores (nombre, empresa, folio o teléfono) y
-- compras (folio o su número). Sigue SECURITY INVOKER: la RLS decide qué
-- bloque trae algo, así que un rol sin compras nunca ve una compra.
create or replace function public.global_search(p_query text)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_query   text := trim(coalesce(p_query, ''));
  v_like    text;
  v_digits  text;
begin
  if char_length(v_query) < 2 then
    return jsonb_build_object(
      'customers', '[]'::jsonb, 'sales', '[]'::jsonb,
      'suppliers', '[]'::jsonb, 'purchases', '[]'::jsonb
    );
  end if;
  v_like := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_digits := regexp_replace(v_query, '\D', '', 'g');

  return jsonb_build_object(
    'customers', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]'::jsonb)
      from (
        select c.id, c.folio, c.name, c.phone
        from public.customers c
        where c.name ilike v_like
           or c.business_name ilike v_like
           or c.folio ilike v_like
           or (char_length(v_digits) >= 3
               and regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') like '%' || v_digits || '%')
        order by c.is_active desc, c.name
        limit 8
      ) t
    ),
    'sales', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
      from (
        select s.id, s.folio, c.name as customer, s.total, s.date, s.status, s.created_at
        from public.sales s
        join public.customers c on c.id = s.customer_id
        where s.folio ilike v_like
           or (char_length(v_digits) >= 1 and v_digits = v_query
               and s.folio like '%' || lpad(v_digits, 6, '0'))
        order by s.created_at desc
        limit 8
      ) t
    ),
    'suppliers', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]'::jsonb)
      from (
        select s.id, s.folio, s.name, s.phone
        from public.suppliers s
        where s.name ilike v_like
           or s.company ilike v_like
           or s.folio ilike v_like
           or (char_length(v_digits) >= 3
               and regexp_replace(coalesce(s.phone, ''), '\D', '', 'g') like '%' || v_digits || '%')
        order by s.is_active desc, s.name
        limit 8
      ) t
    ),
    'purchases', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
      from (
        select p.id, p.folio, s.name as supplier, p.total, p.date, p.created_at
        from public.purchases p
        join public.suppliers s on s.id = p.supplier_id
        where p.folio ilike v_like
           or (char_length(v_digits) >= 1 and v_digits = v_query
               and p.folio like '%' || lpad(v_digits, 6, '0'))
        order by p.created_at desc
        limit 8
      ) t
    )
  );
end;
$$;
