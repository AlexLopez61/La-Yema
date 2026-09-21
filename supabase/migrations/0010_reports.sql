-- ============================================================================
-- 0010 · Reportes, tablero y búsqueda global (Fase 7)
--
-- Todo es lectura. Los reportes son RPCs SECURITY DEFINER con su permiso
-- (`reportes.ver` para lo comercial, `reportes.ver_finanzas` para dinero que
-- no es venta: ingresos y egresos, utilidad, cuentas por cobrar, compras y
-- cortes), de modo que no dependen de la RLS de cada tabla. Reglas comunes:
--   · ventas: solo `status = 'activa'`, por `sales.date`;
--   · ingresos y egresos: solo vigentes (`voided_at is null`), por `date`;
--   · utilidad estimada = ingresos − egresos del periodo (PLAN §1).
--
--   report_sales_summary, report_sales_by_zone, report_top_customers,
--   report_top_products            — con `reportes.ver`
--   report_income_expense, report_purchases, report_receivables,
--   report_cash_closings           — con `reportes.ver_finanzas`
--   dashboard_summary()            — cada bloque solo con su permiso
--   global_search(text)            — SECURITY INVOKER: manda la RLS
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Ventas
-- ----------------------------------------------------------------------------

-- { total, count, avg_ticket, cash_total, credit_total, cancelled_count,
--   cancelled_total, by_day: [{ date, total, count }],
--   by_method: [{ method, total, count }] }
create or replace function public.report_sales_summary(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  perform public.assert_permission('reportes.ver');

  select jsonb_build_object(
    'total', coalesce(sum(s.total) filter (where s.status = 'activa'), 0),
    'count', count(*) filter (where s.status = 'activa'),
    'avg_ticket', coalesce(round(avg(s.total) filter (where s.status = 'activa'), 2), 0),
    'cash_total', coalesce(sum(s.total) filter (
      where s.status = 'activa' and s.payment_method <> 'credito'), 0),
    'credit_total', coalesce(sum(s.total) filter (
      where s.status = 'activa' and s.payment_method = 'credito'), 0),
    'cancelled_count', count(*) filter (where s.status = 'cancelada'),
    'cancelled_total', coalesce(sum(s.total) filter (where s.status = 'cancelada'), 0)
  )
  into v_result
  from public.sales s
  where s.date between p_from and p_to;

  return v_result || jsonb_build_object(
    'by_day', (
      select coalesce(jsonb_agg(to_jsonb(d) order by d.date), '[]'::jsonb)
      from (
        select s.date, sum(s.total) as total, count(*) as count
        from public.sales s
        where s.status = 'activa' and s.date between p_from and p_to
        group by s.date
      ) d
    ),
    'by_method', (
      select coalesce(jsonb_agg(to_jsonb(m) order by m.total desc), '[]'::jsonb)
      from (
        select s.payment_method as method, sum(s.total) as total, count(*) as count
        from public.sales s
        where s.status = 'activa' and s.date between p_from and p_to
        group by s.payment_method
      ) m
    )
  );
end;
$$;

-- Ventas por zona (la que la venta copió del cliente), de mayor a menor.
create or replace function public.report_sales_by_zone(p_from date, p_to date)
returns table (zone_id uuid, zone text, total numeric, sales integer, customers integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('reportes.ver');

  return query
  select
    s.zone_id,
    coalesce(z.name, 'Sin zona'),
    sum(s.total)::numeric,
    count(*)::integer,
    count(distinct s.customer_id)::integer
  from public.sales s
  left join public.zones z on z.id = s.zone_id
  where s.status = 'activa' and s.date between p_from and p_to
  group by s.zone_id, z.name
  order by sum(s.total) desc, coalesce(z.name, 'Sin zona');
end;
$$;

-- Clientes que más compraron en el periodo, con su saldo a crédito de hoy.
create or replace function public.report_top_customers(
  p_from date,
  p_to date,
  p_limit integer default 20
)
returns table (
  customer_id uuid,
  folio text,
  name text,
  zone text,
  total numeric,
  sales integer,
  balance numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('reportes.ver');

  return query
  select
    c.id,
    c.folio,
    c.name,
    z.name,
    sum(s.total)::numeric,
    count(*)::integer,
    coalesce((
      select sum(o.total - o.paid_amount)
      from public.sales o
      where o.customer_id = c.id and o.status = 'activa' and o.payment_method = 'credito'
    ), 0)::numeric
  from public.sales s
  join public.customers c on c.id = s.customer_id
  left join public.zones z on z.id = c.zone_id
  where s.status = 'activa' and s.date between p_from and p_to
  group by c.id, c.folio, c.name, z.name
  order by sum(s.total) desc, c.name
  limit greatest(coalesce(p_limit, 20), 1);
end;
$$;

-- Productos más vendidos. El importe de cada línea lleva su parte del
-- descuento global, para que la suma por producto cuadre con lo vendido.
create or replace function public.report_top_products(
  p_from date,
  p_to date,
  p_limit integer default 20
)
returns table (
  product_id uuid,
  product text,
  base_unit text,
  qty_base numeric,
  total numeric,
  sales integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('reportes.ver');

  return query
  select
    p.id,
    p.name,
    p.base_unit,
    sum(round(sl.qty * sl.factor, 3))::numeric,
    round(sum(sl.subtotal * s.total / nullif(s.subtotal, 0)), 2)::numeric,
    count(distinct s.id)::integer
  from public.sale_lines sl
  join public.sales s on s.id = sl.sale_id
  join public.products p on p.id = sl.product_id
  where s.status = 'activa' and s.date between p_from and p_to
  group by p.id, p.name, p.base_unit
  order by sum(sl.subtotal * s.total / nullif(s.subtotal, 0)) desc nulls last, p.name
  limit greatest(coalesce(p_limit, 20), 1);
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Finanzas
-- ----------------------------------------------------------------------------

-- { income_total, expense_total, profit,
--   income_by_category / expense_by_category: [{ category, total, count }],
--   by_day: [{ date, income, expense }] }
create or replace function public.report_income_expense(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_income   numeric;
  v_expense  numeric;
begin
  perform public.assert_permission('reportes.ver_finanzas');

  select coalesce(sum(amount), 0) into v_income
  from public.incomes where voided_at is null and date between p_from and p_to;
  select coalesce(sum(amount), 0) into v_expense
  from public.expenses where voided_at is null and date between p_from and p_to;

  return jsonb_build_object(
    'income_total', v_income,
    'expense_total', v_expense,
    'profit', v_income - v_expense,
    'income_by_category', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.total desc), '[]'::jsonb)
      from (
        select c.name as category, sum(i.amount) as total, count(*) as count
        from public.incomes i
        join public.income_categories c on c.id = i.category_id
        where i.voided_at is null and i.date between p_from and p_to
        group by c.name
      ) t
    ),
    'expense_by_category', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.total desc), '[]'::jsonb)
      from (
        select c.name as category, sum(e.amount) as total, count(*) as count
        from public.expenses e
        join public.expense_categories c on c.id = e.category_id
        where e.voided_at is null and e.date between p_from and p_to
        group by c.name
      ) t
    ),
    'by_day', (
      select coalesce(jsonb_agg(to_jsonb(d) order by d.date), '[]'::jsonb)
      from (
        select x.date, sum(x.income) as income, sum(x.expense) as expense
        from (
          select i.date, i.amount as income, 0::numeric as expense
          from public.incomes i
          where i.voided_at is null and i.date between p_from and p_to
          union all
          select e.date, 0::numeric, e.amount
          from public.expenses e
          where e.voided_at is null and e.date between p_from and p_to
        ) x
        group by x.date
      ) d
    )
  );
end;
$$;

-- { total, count, by_supplier: [{ supplier_id, supplier, total, count }],
--   by_product: [{ product, base_unit, qty_base, total }] }
create or replace function public.report_purchases(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('reportes.ver_finanzas');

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

-- Cuentas por cobrar AL DÍA DE HOY (no lleva periodo): antigüedad del saldo y
-- saldo por cliente. { total, overdue, customers,
--   buckets: [{ key: current | d1_7 | d8_30 | d31_plus, total, count }],
--   by_customer: [{ customer_id, name, phone, balance, overdue, sales,
--                   max_days_late }] }
create or replace function public.report_receivables()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('reportes.ver_finanzas');

  return (
    with pend as (
      select r.*,
        case
          when r.days_late <= 0 then 'current'
          when r.days_late <= 7 then 'd1_7'
          when r.days_late <= 30 then 'd8_30'
          else 'd31_plus'
        end as bucket
      from public.receivables r
      where r.balance > 0
    )
    select jsonb_build_object(
      'total', coalesce((select sum(balance) from pend), 0),
      'overdue', coalesce((select sum(balance) from pend where days_late > 0), 0),
      'customers', (select count(distinct customer_id) from pend),
      'buckets', (
        select jsonb_agg(jsonb_build_object(
          'key', k.key,
          'total', coalesce((select sum(balance) from pend o where o.bucket = k.key), 0),
          'count', (select count(*) from pend o where o.bucket = k.key)
        ) order by k.ord)
        from (values ('current', 1), ('d1_7', 2), ('d8_30', 3), ('d31_plus', 4)) as k (key, ord)
      ),
      'by_customer', (
        select coalesce(jsonb_agg(to_jsonb(t) order by t.balance desc), '[]'::jsonb)
        from (
          select c.id as customer_id, c.name, c.phone,
                 sum(o.balance) as balance,
                 coalesce(sum(o.balance) filter (where o.days_late > 0), 0) as overdue,
                 count(*) as sales,
                 max(o.days_late) as max_days_late
          from pend o
          join public.customers c on c.id = o.customer_id
          group by c.id, c.name, c.phone
        ) t
      )
    )
  );
end;
$$;

-- Cortes de caja del periodo, el más reciente primero.
create or replace function public.report_cash_closings(p_from date, p_to date)
returns table (
  id uuid,
  folio text,
  date date,
  opening_cash numeric,
  cash_sales numeric,
  transfer_sales numeric,
  card_sales numeric,
  other_income numeric,
  cash_expenses numeric,
  expected_cash numeric,
  counted_cash numeric,
  difference numeric,
  closed_by text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.assert_permission('reportes.ver_finanzas');

  return query
  select
    c.id, c.folio, c.date, c.opening_cash::numeric, c.cash_sales::numeric,
    c.transfer_sales::numeric, c.card_sales::numeric, c.other_income::numeric,
    c.cash_expenses::numeric, c.expected_cash, c.counted_cash::numeric, c.difference,
    p.full_name
  from public.cash_closings c
  left join public.profiles p on p.id = c.user_id
  where c.date between p_from and p_to
  order by c.date desc;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Tablero de Inicio
-- ----------------------------------------------------------------------------

-- Un bloque por permiso; el que no aplica llega en null y la UI no lo
-- renderiza (regla 12 del kit):
--   sales      — reportes.ver | ventas.ver
--   finance    — reportes.ver_finanzas
--   inventory  — inventario.ver
--   cash       — caja.ver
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

  return jsonb_build_object(
    'today', v_today, 'sales', v_sales, 'finance', v_finance, 'inventory', v_inventory,
    'cash', v_cash
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Búsqueda global (paleta ⌘K)
-- ----------------------------------------------------------------------------

-- Clientes por nombre, razón social, folio o teléfono (solo dígitos) y ventas
-- por folio. SECURITY INVOKER: cada bloque devuelve lo que la RLS deja leer.
-- { customers: [{ id, folio, name, phone }],
--   sales: [{ id, folio, customer, total, date, status }] }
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
    return jsonb_build_object('customers', '[]'::jsonb, 'sales', '[]'::jsonb);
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
    )
  );
end;
$$;
