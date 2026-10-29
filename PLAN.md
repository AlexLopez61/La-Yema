# PLAN.md — Sistema administrativo LA YEMA

> Plan de ejecución por fases para Claude Code. Versión 1.0 · 16/09/2026.
> Alcance base: `Propuesta_economica_LA_YEMA.pdf` (01/09/2026). Entrega objetivo: 13/10/2026.

---

## 0. Cómo usar este documento

- Este repo nació de la plantilla **KIT Estilo NAJA UI/UX**. Su `CLAUDE.md`, `docs/01-sistema.md` y `docs/02-moldes.md` son la fuente de verdad de UI y mandan sobre cualquier cosa que este plan no aclare. No se reinventa diseño: se elige el molde y se aplica.
- Se trabaja **directo a código, una fase a la vez**. Al terminar una fase Claude Code ejecuta el checkpoint, hace commit y **se detiene** hasta recibir aprobación explícita. No se empieza la fase siguiente por iniciativa propia.
- Toda tabla nueva lleva migración en `supabase/migrations`, RLS por permiso y tipos regenerados. Las migraciones se aplican en el proyecto **dev**; la promoción a **prod** la hace Alex a mano.
- Conventional Commits en español: `feat(ventas): …`, `fix(caja): …`.
- Si algo del plan choca con la propuesta o con el kit, se detiene y se pregunta. No se asume.

---

## 1. Decisiones ya tomadas (no volver a preguntar)

| Tema                  | Decisión                                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stack                 | Next.js 15 App Router, React 19, TypeScript strict, Tailwind v4, shadcn new-york (del kit), Supabase (Postgres, Auth, RLS), Vercel                               |
| Repo                  | `la-yema-app`, privado, creado desde la plantilla `AlexLopez61/kit-estilo-naja-ui-ux`                                                                            |
| Tenancy               | Instancia única para LA YEMA. Sin `tenant_id`.                                                                                                                   |
| Tema                  | Claro por defecto, selector claro/oscuro en `NavUser`                                                                                                            |
| Auth                  | Email + contraseña. Sin registro público; las cuentas las crea un usuario con permiso                                                                            |
| Usuarios              | Roles con **nivel** jerárquico y permisos configurables desde la app. Roles semilla: Administrador (nivel 1), Empleado (nivel 10)                                |
| Inventario            | Producto base + presentaciones con factor de conversión. La existencia vive en unidad base                                                                       |
| Almacenes             | Bodega + un almacén por vehículo de reparto. Las ventas descuentan del vehículo que entrega                                                                      |
| Mayoreo               | El tipo de cliente fija la tarifa por defecto; la cantidad puede mejorarla (`wholesale_min_qty` por presentación)                                                |
| Precios especiales    | Una sola tabla `customer_prices` por cliente y presentación, con vigencia opcional                                                                               |
| Descuentos            | Por línea y global, ambos                                                                                                                                        |
| Límite de crédito     | Avisa en cliente; el servidor permite continuar solo con `ventas.exceder_credito`                                                                                |
| Cotizaciones          | PDF en servidor + página pública con token; compartir con Web Share API                                                                                          |
| Cancelación de ventas | Permitida con `ventas.cancelar`; revierte inventario. Con pagos: se anula el cobro si aún no entra a un corte, si no se devuelve (egreso «Devolución a cliente») |
| Utilidad estimada     | Ingresos − egresos del periodo. Compras y merma generan egreso automático para que el cálculo sea consistente                                                    |
| Merma                 | Movimiento con motivo específico + egreso automático por costo (último precio de compra prorrateado)                                                             |
| Corte de caja         | Uno global por día (hoy o ayer si quedó sin corte). Caja inicial = contado del corte anterior, editable. Lo posterior al corte cae al siguiente                  |
| Dashboard             | Utilidad, egresos y cuentas por cobrar visibles solo con `reportes.ver_finanzas`                                                                                 |
| Búsqueda global       | Paleta ⌘K (cmdk) solo para clientes y ventas                                                                                                                     |
| Reportes              | Filtros por periodo (M12) y exportación CSV                                                                                                                      |
| Borrado               | Lógico (`is_active`) en todo. Nada se elimina físicamente desde la app                                                                                           |
| Zonas                 | Catálogo editable en Configuración. Cada venta copia la zona del cliente en el momento                                                                           |
| Sucursal              | Campo de texto opcional en cliente, sin lógica                                                                                                                   |
| Móvil                 | Admin en escritorio; **Nueva venta**, **Registrar abono** y **Corte** deben funcionar bien en celular. Responsive, sin PWA                                       |
| Dinero                | `numeric(14,2)`; subtotales `GENERATED ALWAYS AS … STORED`; formato con `lib/i18n/formatters`                                                                    |
| Folios                | `next_folio(prefix)` en SQL: `CLI-`, `PRD-`, `PRV-`, `CMP-`, `COT-`, `VTA-`, `CTE-`                                                                              |

### Fuera del alcance del precio base (sección 11 de la propuesta)

Facturación, WhatsApp, recordatorios automáticos, rutas, GPS, portal de clientes, pedidos en línea, app nativa, firma/evidencia de entrega, comisiones, pronósticos, integraciones. No se construyen ni se dejan "preparados".

### Extras acordados que rebasan la propuesta (decidir si se cotizan aparte)

Jerarquía y permisos configurables (2.16 solo pedía dos roles), vehículos como almacenes con traslados, merma con egreso automático, cancelación de ventas, link público de cotización, exportación CSV, búsqueda global, **devolución híbrida** (aprobada el 19/09/2026: cancelar y corregir ventas ya cobradas anulando el cobro o devolviendo el dinero según si entró a un corte, con merma opcional del producto dañado) y anulación de ingresos y egresos manuales.

---

## 2. Patrones técnicos obligatorios

- **Server actions** devuelven `ActionResult<T> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string> }`. Validación con Zod antes de tocar Supabase.
- **`requirePermission(key)`** al inicio de toda server action que escribe. Devuelve `ActionResult` con error si falta; nunca lanza.
- **RLS por permiso**: helpers SQL `has_permission(text)`, `current_role_level()`. Lecturas con `*.ver`, escrituras con la clave específica.
- **RPCs `SECURITY DEFINER`** para toda operación multi-tabla (compras, ventas, abonos, ajustes, traslados, cortes). La app nunca inserta movimientos de inventario, ingresos ni egresos directamente.
- **Precio**: la única fuente es `resolve_price(customer_id, presentation_id, qty)`. Cada línea guarda `unit_price` y `price_source`.
- **Auditoría**: toda RPC de escritura inserta en `activity_log` (user_id, action, entity, entity_id, metadata).
- **Navegación**: `lib/navigation.ts` filtra por `permission` (reemplaza el `roles?: string[]` del kit).
- **Carpetas**: `components/<modulo>/` para lo específico; `lib/<modulo>/` para queries y actions; `lib/finance/` para cualquier cálculo de dinero.
- **Tipos**: `pnpm supabase gen types` tras cada migración → `types/database.ts`.

---

## 3. Catálogo de permisos (semilla en migración, no editable desde la app)

Módulo `clientes`: ver, crear, editar, desactivar
Módulo `productos`: ver, crear, editar, desactivar
Módulo `proveedores`: ver, crear, editar, desactivar
Módulo `inventario`: ver, ajustar, trasladar, merma
Módulo `compras`: ver, registrar
Módulo `precios`: ver, editar
Módulo `cotizaciones`: ver, crear, editar, convertir
Módulo `ventas`: ver, crear, modificar, cancelar, cambiar_precio, exceder_credito
Módulo `cobranza`: ver, registrar_abono
Módulo `ingresos`: ver, registrar
Módulo `egresos`: ver, registrar
Módulo `caja`: ver, corte
Módulo `reportes`: ver, ver_finanzas, exportar
Módulo `configuracion`: catalogos, usuarios, roles, actividad

Rol **Administrador**: todos. Rol **Empleado**: `clientes.ver/crear/editar`, `productos.ver`, `inventario.ver`, `cotizaciones.ver/crear/editar`, `ventas.ver/crear`, `cobranza.ver/registrar_abono`, `reportes.ver`.

Reglas de jerarquía (en SQL y en UI):

- Un usuario solo crea/edita/desactiva usuarios cuyo rol tenga nivel **mayor** (más bajo) que el suyo.
- Un usuario solo asigna a un rol permisos que él mismo tiene.
- Los roles `is_system` no se borran ni cambian de nivel. No se puede desactivar al último Administrador activo.

---

## 4. Fases

Calendario tentativo (4 semanas hábiles a partir del 17/09):

| Fase                     | Días | Fechas   |
| ------------------------ | ---- | -------- |
| 0 Fundación              | 3    | 17–19/09 |
| 1 Catálogos              | 3    | 22–24/09 |
| 2 Inventario             | 2    | 25–26/09 |
| 3 Compras                | 2    | 29–30/09 |
| 4 Precios y cotizaciones | 3    | 01–03/10 |
| 5 Ventas y cobranza      | 4    | 06–09/10 |
| 6 Caja                   | 2    | 10–13/10 |
| 7 Dashboard y reportes   | 3    | 14–16/10 |
| Pruebas y entrega        | 2    | 17–20/10 |

El calendario ya rebasa el 13/10 en una semana: hay que recortar (las fases 6–7 son las candidatas) o renegociar la fecha.

---

### Fase 0 · Fundación

**Objetivo**: repo funcionando con auth, permisos y la cáscara de todos los módulos.

Setup

1. `gh repo create la-yema-app --template AlexLopez61/kit-estilo-naja-ui-ux --private --clone`
2. Borrar `app/(dashboard)/demo`, `app/(focused)/nuevo` y sus `data.ts`. Conservar `app/design-system`.
3. Marca: `AppSidebar` con `brand={{ name: 'LA YEMA', … }}`, `metadata.title`.
4. `lib/navigation.ts` con el menú de la sección 3 de la propuesta: Inicio, Ventas, Cotizaciones, Clientes, Inventario, Cuentas por cobrar, Caja; grupo **Más** en `drilldown`: Compras, Proveedores, Ingresos y egresos, Reportes, Configuración. Cada item con `ModulePlaceholder` hasta que exista.
5. Supabase CLI, `supabase/config.toml`, `.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`). Cliente server/browser en `lib/supabase/`.
6. `next-themes` claro por defecto; selector en `NavUser`.

Migraciones

- `0001_base.sql`: `next_folio(prefix)`, `set_updated_at()` trigger, tipo `money` = `numeric(14,2)`.
- `0002_access.sql`: `roles`, `permissions`, `role_permissions`, `profiles` (id → auth.users, full_name, email, role_id, default_warehouse_id nullable, is_active), `activity_log`. Helpers `has_permission`, `current_role_level`, `is_active_user`. Trigger que crea `profiles` al insertar en `auth.users`. Semilla de permisos y roles del apartado 3.
- `0003_catalog_config.sql`: `zones`, `customer_types` (name, default_price_tier: general | mayoreo), `expense_categories`, `income_categories` con semillas de la propuesta.

Código

- `lib/auth/`: `getSession`, `requirePermission`, `getCurrentProfile`.
- `lib/access/`: actions para usuarios (crear con admin API + invitación, editar, desactivar) y roles (crear, editar permisos, respetando jerarquía).
- Validación de sesión en `app/(dashboard)/layout.tsx`; `app/login` en molde M7.
- Sidebar filtrado por permisos.

Pantallas (Configuración, molde M10)

- Usuarios: M2 lista + ficha en panel; alta en drawer M6.
- Roles y permisos: matriz módulo × acción con switches; nivel editable solo en roles no de sistema.
- Catálogos: Zonas, Tipos de cliente, Categorías de ingresos, Categorías de egresos (M1 sencillas con drawer).
- Actividad: M1 sobre `activity_log` (se llena en fases siguientes).

**Checkpoint 0**

- [ ] `pnpm typecheck && pnpm lint && pnpm build` limpios
- [ ] Login funciona; usuario inactivo no entra
- [ ] Admin crea un Empleado; el Empleado no puede crear usuarios
- [ ] Quitar `ventas.ver` al rol Empleado oculta "Ventas" del menú y `/ventas` redirige
- [ ] Crear rol "Cajero" nivel 5 desde la app y asignarle permisos

---

### Fase 1 · Catálogos

Migraciones

- `products` (folio, name, base_unit, min_stock numeric, is_active) + `product_presentations` (product_id, name, factor numeric > 0, purchase_price, general_price, wholesale_price, wholesale_min_qty, is_default, is_active). Un solo `is_default` por producto (índice parcial único).
- `customers` (folio, name, business_name, phone, email, address, rfc, customer_type_id, zone_id, branch, credit_limit, credit_days, maps_url, notes, is_active).
- `suppliers` (folio, name, company, phone, email, address, notes, is_active) + `supplier_products` (supplier_id, product_id).
- RLS por `clientes.*`, `productos.*`, `proveedores.*`.

Pantallas

- **Clientes** (M2): lista con búsqueda por nombre/teléfono y filtros de tipo y zona; ficha en panel con tabs Datos · Precios · Historial · Adeudos (las tres últimas con `EmptyState` hasta fases 4–5). Alta/edición en drawer M6.
- **Productos** (M2): ficha con lista densa de presentaciones (`DetailCard`), drawer para presentación.
- **Proveedores** (M2, en Más): ficha con tabs Datos · Compras · Precios (vacías hasta fase 3).

**Checkpoint 1**

- [ ] Producto "Huevo blanco" con presentaciones Caja (360) y Cono (30), Cono por defecto
- [ ] Cliente tipo Mayorista, zona Norte, 15 días de crédito
- [ ] Proveedor ligado a dos productos
- [ ] Desactivar cliente lo saca de la lista activa; sigue visible con filtro "inactivos"

---

### Fase 2 · Inventario

Migraciones

- `warehouses` (name, kind: bodega | vehiculo, is_active). Semilla: "Bodega".
- `inventory_movements` (warehouse_id, product_id, qty_base numeric con signo, kind: compra | venta | ajuste | merma | traslado_salida | traslado_entrada | cancelacion, reason, ref_type, ref_id, user_id, notes, created_at). Índices por (warehouse_id, product_id) y created_at.
- Vista `stock_balances` (warehouse_id, product_id, qty) y vista `stock_totals` (product_id, qty, is_low).
- RPCs `SECURITY DEFINER`: `adjust_stock(warehouse, product, qty_base, reason, notes)`, `transfer_stock(from, to, product, qty_base, notes)` (falla si no alcanza), `register_shrinkage(warehouse, product, qty_base, notes)` → movimiento `merma` + egreso automático con categoría "Merma" por `qty_base × purchase_price_default / factor_default`.
- Cada RPC escribe en `activity_log`.

Pantallas

- **Inventario** (M0): tabs **Existencias** (tabla producto × almacén con total y badge bajo inventario) y **Movimientos** (M1 con filtros fecha, tipo, almacén, producto).
- Drawers M6: Ajuste, Merma, Traslado. Perfil de usuario ya tiene `default_warehouse_id` (fase 0); aquí se edita en Usuarios.
- Configuración › Catálogos: Almacenes.

**Checkpoint 2**

- [ ] Ajuste +1000 piezas a Bodega; traslado 200 a "Camioneta 1"; existencias cuadran en ambas vistas
- [ ] Traslado mayor a la existencia falla con mensaje claro
- [ ] Merma de 12 piezas crea egreso con monto correcto y aparece en Actividad

---

### Fase 3 · Compras

Migraciones

- `purchases` (folio, supplier_id, date, warehouse_id, payment_method, subtotal, total, notes, user_id) + `purchase_lines` (purchase_id, product_id, presentation_id, qty, unit_price, subtotal generado).
- `supplier_price_history` (supplier_id, presentation_id, price, purchase_id, date). Vista `supplier_last_prices`.
- RPC `receive_purchase(payload jsonb)`: inserta compra y líneas, movimientos `compra` (qty × factor), actualiza `product_presentations.purchase_price`, inserta historial, crea egreso automático categoría "Compra de huevo" con `ref_type = purchase`, `activity_log`.

Pantallas

- **Compras** (M1, en Más) con filtros de fecha y proveedor; detalle en `DetailModal`.
- **Nueva compra** (M7): proveedor, almacén destino (Bodega por defecto), líneas con presentación y precio precargado del último; total en vivo.
- Ficha de proveedor: tabs Compras y Precios ya con datos.

**Checkpoint 3**

- [ ] Compra de 20 cajas entra 7200 piezas a Bodega, egreso automático por el total
- [ ] Segunda compra con otro precio: `supplier_last_prices` muestra el nuevo, historial conserva ambos
- [ ] Empleado sin `compras.registrar` no ve el botón ni puede llamar la action

---

### Fase 4 · Precios por cliente y cotizaciones

Migraciones

- `customer_prices` (customer_id, presentation_id, price, starts_at, ends_at, notes, is_active). Vista `customer_prices_status` (vigente | programado | vencido).
- Función `resolve_price(customer_id, presentation_id, qty) → (price, source)`: especial vigente → mayoreo si `customer_types.default_price_tier = mayoreo` o `qty ≥ wholesale_min_qty` → general.
- `quotes` (folio, customer_id, date, status: borrador | enviada | convertida | vencida, valid_until, proposed_payment, global_discount, subtotal, total, location, address, references, notes, public_token único, user_id, sale_id nullable) + `quote_lines` (presentation_id, qty, unit_price, price_source, line_discount, subtotal generado).
- RPC `save_quote(payload)`, `convert_quote_to_sale(quote_id, warehouse_id, payment)` (se completa en fase 5; aquí solo se define la firma).

Código

- `lib/finance/pricing.ts`: cálculo de subtotales, descuentos por línea y global, total. Única implementación, usada por cotizaciones y ventas.
- PDF: `@react-pdf/renderer` en `app/api/quotes/[id]/pdf/route.ts` con logo, datos del cliente, líneas, totales, forma de pago, observaciones, ubicación.
- Página pública `app/(public)/c/[token]/page.tsx`: sin sesión, solo lectura, botón Descargar PDF. Marca visible "cotización vence el …".
- Compartir: Web Share API con el link público y fallback a copiar.

Pantallas

- **Cotizaciones** (M2): lista con estado; ficha en panel; `SplitActionButton` PDF | Compartir | Convertir en venta | Duplicar.
- **Nueva cotización** (M7): cliente → precios automáticos; editar precio de línea solo con `ventas.cambiar_precio` (marca `price_source = manual`).
- Ficha de cliente › tab Precios: vigentes, programados, vencidos; drawer para precio especial.

**Checkpoint 4**

- [ ] Cliente mayorista ve precio mayoreo automático; cliente general con 15 cajas también (por cantidad)
- [ ] Precio especial con vigencia hasta ayer ya no aplica hoy
- [ ] PDF descarga y se ve bien; link público abre sin sesión
- [ ] Descuento 5 % en línea + $100 global calcula igual en pantalla, PDF y base

---

### Fase 5 · Ventas y cuentas por cobrar

Migraciones

- `sales` (folio, customer_id, date, warehouse_id, zone_id, payment_method: efectivo | transferencia | tarjeta | credito, payment_status: pagado | parcial | pendiente, status: activa | cancelada, global_discount, subtotal, total, paid_amount, due_date, quote_id, user_id, notes, cancelled_at, cancelled_by) + `sale_lines`.
- `payments` (sale_id, date, amount, method, user_id, notes).
- `incomes` (date, concept, category_id, amount, method, reference, ref_type, ref_id, notes, user_id).
- Vista `receivables` (sale_id, customer_id, folio, date, total, paid_amount, balance, due_date, days_late, status: pendiente | abonado | pagado | vencido).
- Vista `customer_balances` (customer_id, balance, overdue_balance).
- RPCs: `register_sale(payload)` (valida existencia en el almacén, resuelve precios, revisa límite de crédito → error `credit_limit_exceeded` salvo `ventas.exceder_credito`, inserta venta y líneas, movimientos `venta`, ingreso automático por lo pagado, `activity_log`), `update_sale` (con `ventas.modificar`; recalcula diferencias de inventario), `register_payment(sale_id, amount, method, notes)` (no admite pagar de más; actualiza `paid_amount` y estado; crea ingreso), `cancel_sale(sale_id, reason)` (con `ventas.cancelar`; falla si `paid_amount > 0`; movimientos `cancelacion`), `convert_quote_to_sale` completa.

Pantallas

- **Ventas** (M2): filtros fecha, estado de pago, cliente, forma de pago, zona; ficha con líneas, pagos y acciones.
- **Nueva venta** (M7, mobile-first): cliente con búsqueda, vehículo preseleccionado del perfil, líneas con precio automático, descuentos, forma de pago, pago inicial opcional si es crédito. Aviso visible si rebasa límite de crédito.
- **Cuentas por cobrar** (M2): KPIs arriba (por cobrar, vencido, clientes con adeudo); lista por venta con días de atraso; drawer **Registrar abono** usable en celular.
- Ficha de cliente: tabs Historial (ventas, cotizaciones, pagos) y Adeudos con datos reales.

**Checkpoint 5**

- [ ] Cotización → venta a crédito → inventario del vehículo baja, `receivables` la muestra pendiente
- [ ] Abono parcial → estado `abonado`, ingreso creado, saldo correcto; segundo abono por el resto → `pagado`
- [ ] Venta que rebasa límite de crédito: Empleado no puede, Administrador sí tras confirmar
- [ ] Cancelar venta sin abonos regresa inventario; con abonos se bloquea

---

### Fase 6 · Caja

Migraciones

- `expenses` (date, concept, category_id, amount, method, supplier_id, ref_type, ref_id, notes, user_id). Migrar los egresos automáticos de fases 2–3 a esta tabla si se crearon en una provisional.
- `cash_closings` (date única, opening_cash, cash_sales, transfer_sales, card_sales, other_income, cash_expenses, expected_cash, counted_cash, difference generado, user_id, notes, closed_at).
- RPC `close_cash_day(date, opening_cash, counted_cash, notes)`: calcula todos los totales en SQL a partir de ventas, pagos, ingresos y egresos con método efectivo cuyo `created_at` sea posterior al corte anterior; `opening_cash` propuesto = `counted_cash` del corte previo. Un corte por fecha.

Pantallas

- **Caja** (M0): tabs **Corte de hoy** (M5 compacto: totales en vivo, campo efectivo contado, diferencia, botón Cerrar corte) y **Historial** (M1, detalle en modal).
- **Ingresos y egresos** (Más, M1 con tabs Ingresos · Egresos, filtros y drawers de alta manual).

**Checkpoint 6**

- [ ] Día con 3 ventas en efectivo, 1 transferencia, 1 egreso de combustible: efectivo esperado correcto
- [ ] Diferencia negativa se muestra en coral, positiva neutra
- [ ] Venta en efectivo registrada después del corte no altera el corte cerrado y aparece en el siguiente
- [ ] Devolución híbrida: cancelar una venta cobrada antes del corte pide la forma de devolución y crea el egreso; una posterior al corte se anula sin egreso; editar a la baja/alza regresa o cobra la diferencia

---

### Fase 7 · Dashboard, reportes y búsqueda

Migraciones

- Vistas/RPCs de reporte con parámetros `from`, `to`: `report_sales_summary`, `report_sales_by_zone`, `report_top_customers`, `report_top_products`, `report_income_expense`, `report_purchases`.

Pantallas

- **Inicio** (M5 cockpit): KPIs del día y del mes (ventas, número de ventas, ingresos, egresos, utilidad, por cobrar, clientes con adeudo, inventario, bajo inventario); accesos rápidos (Nueva venta, Nueva cotización, Registrar cliente, Registrar pago, Registrar compra, Corte de caja). Las tarjetas financieras se renderizan solo con `reportes.ver_finanzas` (regla 12 del kit: lo que no se puede ver no se renderiza).
- **Reportes** (Más, M0 con tabs): Ventas, Clientes, Productos, Zonas, Cuentas por cobrar, Ingresos y egresos, Compras, Cortes. Filtro M12 (`MonthPicker` + rango). Gráficas con `recharts`. Botón Exportar CSV con `reportes.exportar`.
- **Búsqueda global**: paleta ⌘K con `command` del kit; busca clientes (nombre, teléfono) y ventas (folio). Icono en `SiteHeader`.
- Configuración › Actividad: filtros por usuario, acción y fecha.

**Checkpoint 7**

- [ ] Dashboard con Empleado no muestra utilidad ni egresos; con Administrador sí
- [ ] Reporte "zona de mayor venta" del mes cuadra con las ventas registradas
- [ ] CSV abre en Excel con acentos correctos (BOM UTF-8)
- [ ] ⌘K encuentra un cliente por teléfono y una venta por folio

---

### Pruebas y entrega

- Recorrido completo con datos reales del cliente: alta de catálogos, compra, traslado, cotización, venta a crédito, abono, merma, corte, reportes.
- Revisión de cada pantalla contra el checklist de la sección 5 del `CLAUDE.md` del kit, en claro y oscuro, en celular.
- Borrar `app/design-system` si estorba (o dejarlo como referencia).
- Promover migraciones a prod, crear el primer Administrador, cargar catálogos iniciales.
- Entregar credenciales, manual breve de usuario (una página por módulo) y notas de la garantía de 60 días.

---

## 5. Prompt de arranque para cada fase

```
Lee PLAN.md, CLAUDE.md, docs/01-sistema.md y docs/02-moldes.md.
Ejecuta únicamente la Fase N tal como está descrita. No avances a la
siguiente. Respeta las decisiones de la sección 1 y los patrones de la
sección 2; si algo no está definido, detente y pregunta antes de asumir.
Al terminar: corre pnpm typecheck && pnpm lint && pnpm build, recorre el
checkpoint de la fase, haz commit y muéstrame el resumen de lo hecho y
lo pendiente.
```

---

## 6. Marca Doña Huevos (octubre 2026)

> La app deja de llamarse La Yema y pasa a **Doña Huevos**. Especificación: `docs/design/marca-dona-huevos.md`, que manda sobre `docs/design/tema-y-dashboard.md` en color, tipografía, logotipo y voz. Kit de marca en `marca-kit/` (raíz del repo, fuera de git); manual de referencia en `docs/design/refs/`.
> Es un cambio de identidad, no de producto: sin migraciones, tablas, rutas ni permisos, y sin instalar ni desinstalar paquetes sin preguntar. Una fase a la vez; al cerrar cada una: `pnpm lint`, `pnpm typecheck` y `pnpm build` limpios (el build con el dev server apagado), capturas en claro y oscuro, commit convencional en español y **alto** hasta la aprobación de Alex.

### Marca · Fase 0 · Inventario

Hecha el 16/10/2026: `marca-kit/` en `.gitignore`, las dos especificaciones copiadas a `docs/design/` y el reporte de hallazgos, archivos a tocar y decisiones pendientes entregado en el chat.

### Marca · Fase 1 · Tokens y tipografía

- `app/globals.css`: valores de la paleta Doña Huevos en los nombres de token actuales (§2 de la especificación), tokens del código de producto y familias `--font-sans`, `--font-display`, `--font-voz`, `--font-mono`. Los tokens propios que la especificación no cubre (`--recessed`, `--border-strong`, `--glass-*`) se derivan con el método de su apéndice B.
- Fuentes con `next/font/google` (Instrument Sans, Bricolage Grotesque 800, Instrument Serif itálica); fuera Geist, Geist Mono y Fraunces.
- `font-medium` → `font-semibold` en toda la app, incluido `components/ui`.
- Encabezado de página, `KpiTile` y folios sin `font-mono` (§5.4).
- Vitrina de diseño con la paleta, los tokens en los dos temas, tipografía, botones y estados; series de reportes revalidadas con el verificador de daltonismo y contraste.
- Documentos en el orden del kit: `docs/01-sistema.md` primero, después la línea nueva de `CLAUDE.md` y `tema-y-dashboard.md` con cada sección reemplazada como una línea que apunta a la especificación nueva.

**Checkpoint marca 1**

- [ ] Capturas de la vitrina y del Inicio en claro y oscuro
- [ ] Ningún hex ni clase `dark:` nuevos en componentes
- [ ] Cifras de KPI legibles a 390 px

### Marca · Fase 2 · Logotipo, íconos y metadatos

- Logotipos oficiales del kit en `public/marca/` (§4.1), sin optimizar ni recolorear, y componente `Logo` (§4.2) en la barra lateral (horizontal; isotipo con el menú colapsado) y en las pantallas de acceso (apilado con frase).
- Favicon e íconos de app desde la foto de perfil del kit (§4.5); `metadata`, `viewport.themeColor` y `app/manifest.ts` (§4.6).
- Fuera el ícono provisional (`Egg` + el nombre en texto, «Doña Huevos» desde el 28/10/2026), `--brand`, `--brand-yolk` y sus mapeos.

**Checkpoint marca 2**

- [ ] Capturas de la barra lateral (abierta y colapsada), el acceso y la pestaña del navegador
- [ ] El logotipo cambia con el tema sin recargar y respeta tamaños mínimos y área de protección

### Marca · Fase 3 · Componentes y textos

- `ProductoSwatch` (§5.1) donde aparezca un producto, solo si el catálogo trae el dato de color; `PuestoEl` (§5.2) solo si existe la fecha de postura.
- Estados vacíos con la voz de la doña (§5.3).
- Renombre visible La Yema → Doña Huevos (§6) y pasada de voz (§7) a botones, avisos, errores y confirmaciones. El renombre se adelantó el 28/10/2026 a pedido de Alex (ver `CLAUDE.md` §8); falta la pasada de voz.
- PDF (cotización y comprobante de entrega), correo de recuperación de contraseña y textos de WhatsApp (§8), sin crear funciones nuevas.

**Checkpoint marca 3**

- [ ] Tabla de textos cambiados (antes → después)
- [ ] Capturas de un PDF, un estado vacío y una tabla con productos

### Marca · Fase 4 · Verificación

- Búsquedas de la §9 de la especificación en cero (o justificadas), contraste revisado en la vitrina y `README` al día.

**Checkpoint marca 4**

- [ ] Salida de las búsquedas
- [ ] Capturas finales del Inicio, el acceso, una tabla y un estado vacío, en claro y oscuro
