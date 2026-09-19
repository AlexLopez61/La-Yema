# CLAUDE.md

> Instrucciones para Claude Code en proyectos nacidos del **KIT Estilo NAJA UI/UX**.
> Versión 1.0 · 16/09/2026.

---

## 1. Qué es este repositorio

Kit de arranque Next.js con un sistema de diseño ya calibrado (estilo Vercel / Geist, claro y oscuro). Si estás leyendo esto dentro de un software nuevo creado desde la plantilla, el sistema de diseño **ya está decidido**: no se reinventa, se aplica.

Fuentes de verdad, en este orden:

1. `docs/01-sistema.md` — tokens, tipografía, escala de elevación, interacción, primitivas, reglas absolutas.
2. `docs/02-moldes.md` — una receta por tipo de pantalla (lista, lista + ficha, ficha, alta, modal, dashboard).
3. `/design-system` en el navegador — catálogo visual; cada bloque trae su JSX.
4. `/demo` — las páginas de ejemplo de cada molde dentro del shell.

## 2. Stack

Next.js 15 (App Router, `typedRoutes`), React 19, TypeScript strict, Tailwind v4 (`@theme inline` en `app/globals.css`, sin `tailwind.config`), shadcn/ui new-york sobre Radix copiado en `components/ui`, Geist (paquete `geist`), lucide-react, `next-themes`, sonner, `tw-animate-css`, recharts, react-hook-form + zod, date-fns.

Comandos: `pnpm dev`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format`.

## 3. Convenciones

- **Idioma**: UI en español (México); código, tipos y nombres de archivo en inglés; comentarios técnicos en español o inglés, consistentes con el archivo.
- **Archivos**: componentes `PascalCase.tsx`; utilidades `camelCase.ts`; páginas Next en kebab-case; componentes específicos de un módulo en `components/<modulo>/`; reutilizables en `components/shared/` (piezas de moldes) o `components/patterns/` (estructura de página).
- **Formato**: Prettier (100 columnas, comillas simples). ESLint de Next.
- **Commits**: Conventional Commits en español (`feat(modulo): …`, `fix: …`, `docs: …`).

## 4. Reglas de UI que Claude debe cumplir siempre

1. **Solo tokens.** Nunca `text-green-800`, `bg-amber-100`, `#171717`. Vistas usan `bg-bg-*`, `text-text-*`, `border-border-*`, semánticos `*-subtle` / `*-text`; primitivas y modales usan los tokens shadcn (`bg-card`, `text-muted-foreground`).
2. **Una primaria por pantalla, negra.** `<Button>` sin variante ya es negro. El resto `outline` o `ghost`. En fichas, la primaria es `SplitActionButton` («Acción | ⌄»).
3. **Escala de elevación.** Contenedores de vista en nivel 3 (`DETAIL_CARD_CLASS`: `bg-bg-surface rounded-lg shadow-md dark:border dark:border-border-card`). Cards dentro de paneles y modales en nivel 0 (sin sombra; borde `border-subtle` solo sobre el piso de un modal o drawer). Controles `shadow-xs`. Overlays `shadow-lg`. Nada en `shadow-sm + border-card`.
4. **Filas.** Hover `hover:bg-row-hover`; seleccionada `bg-bg-elevated shadow-row-selected` + `SelectedStripe`; `cursor-pointer` explícito; sin bordes verticales; montos a la derecha con `tabular-nums`.
5. **Foco** = `focus-visible:border-ring/50 focus-visible:shadow-focus`. Nunca `ring-2`, `ring-[3px]`, borde azul sólido.
6. **Tipografía.** 400 cuerpo, 500 labels y valores, 600 títulos. Sentence case; nunca `uppercase`. Placeholders `text-text-disabled`.
7. **Movimiento.** 150 ms hover, 300 ms paneles; entradas `animate-in fade-in-0 slide-in-from-bottom-1 duration-300`; acordeones con `DisclosureRow` o `Collapsible` animado, nunca `<details>`; sin scale, bounce ni blur.
8. **Modales** sobre `NajaModal` (`headerAlign="center"`, `footerMuted`, `StepCard`), destructivos sobre `ConfirmDeleteModal`. Nunca `Dialog` crudo. Drawers: `Sheet` con `sm:max-w-*`, nunca `w-full`.
9. **Páginas** dentro de `PageContainer`. Módulos operativos abren con toolbar o tabs, sin `PageHeader` (reservado a configuración y detalle). Tabs `variant="line"`, tope siete.
10. **Moldes.** Antes de construir una pantalla, elegir su molde en `docs/02-moldes.md` (M1 lista, M2/M3 lista + ficha en panel, M4 ficha en página, M5 cockpit, M6 drawer, M7 página enfocada, M8 modal, M10 configuración) y copiar la receta. Desviarse requiere una razón escrita en el PR.
11. **Datos.** Moneda y fechas por `lib/i18n/formatters`; color por signo en flujos; saldos rojos solo si negativos; periodos cerrados en filtros financieros (`MonthPicker`).
12. **Permisos.** Lo que un rol no puede hacer no se renderiza; si hay alternativa se muestra en su lugar. Nunca `disabled` sin contexto.

## 5. Antes de dar por terminado un componente

- [ ] Está en un solo nivel de la escala de elevación.
- [ ] Todos los colores salen de tokens y se ve bien en oscuro sin `dark:*` extra.
- [ ] Una sola primaria, negra.
- [ ] Foco glow, hover de 150 ms, sin halo en filas.
- [ ] Montos formateados y alineados; sentence case; pesos 400/500/600.
- [ ] Funciona en móvil y 50 % más estrecho.
- [ ] Se parece al molde que le corresponde, o hay una razón escrita.

## 6. Qué NO trae el kit

Base de datos, autenticación, RLS, lógica de negocio, PDFs. `app/(dashboard)/layout.tsx` marca dónde va la validación de sesión y los providers. Las páginas de `app/(dashboard)/demo` y `app/(focused)/nuevo` son ejemplos con datos ficticios: bórralas cuando existan las reales.

## 7. Mantenimiento del kit

Los cambios de diseño se hacen primero en `docs/01-sistema.md` o `02-moldes.md`, después en `globals.css` o la primitiva, y por último en el showcase. Nunca al revés. Si el kit y un proyecto derivado divergen, gana el kit y el proyecto se actualiza al tocar cada módulo.

---

## 8. Estado del proyecto LA YEMA

> El plan por fases y sus checkpoints están en `PLAN.md`. Actualizar esta sección al cerrar cada fase. Última revisión: 19/09/2026 · Fase 5 (Ventas y cuentas por cobrar).

- **Acceso**: login en `app/login` (correo + contraseña, sin registro público), guard de sesión en `middleware.ts` y validación de perfil activo en `app/(dashboard)/layout.tsx`. Sesión y permisos en `lib/auth/` (`getCurrentProfile`, `requirePermission`, `requirePagePermission`); en cliente `useCan` (`components/providers/PermissionsProvider`).
- **Roles y permisos**: tablas `roles`, `permissions`, `role_permissions`, `profiles`, `activity_log` (`supabase/migrations/0002_access.sql`) con helpers `has_permission`, `current_role_level`, `is_active_user` y RPCs `admin_update_user`, `admin_set_user_active`, `save_role`, `set_role_active`, `log_activity`. La jerarquía se valida en SQL y en UI. `lib/permissions.ts` refleja la semilla.
- **Catálogos**: `zones`, `customer_types`, `expense_categories`, `income_categories` (`0003_catalog_config.sql`), editables en `/configuracion/catalogos` con `configuracion.catalogos`.
- **Catálogos de negocio (fase 1)**: `products` + `product_presentations` (factor de conversión, precios compra / general / mayoreo, una predeterminada por producto), `customers` (tipo, zona, crédito, Maps) y `suppliers` + `supplier_products` (`0004_catalogs.sql`). Folios por trigger `assign_folio` (PRD-, CLI-, PRV-); cambiar `is_active` exige `<modulo>.desactivar` (trigger `enforce_write_permissions`). RPCs: `create_product`, `save_presentation`, `set_presentation_active`, `set_supplier_products`. Pantallas: `/clientes` y `/proveedores` (M2 + drawer M6, ficha con tabs), Productos como tab de `/inventario` (`components/inventory/InventoryTabs`, `?tab=`), presentaciones en modal M8. Tipos y helpers de producto compartidos en `lib/products/model.ts` (los `queries.ts` son `server-only`: nunca importar valores desde un componente cliente).
- **Inventario (fase 2)**: `warehouses` (bodega | vehículo; editables como catálogo «Almacenes»; con existencia no se desactivan), `inventory_movements` (libro inmutable en unidad base con signo; las dos patas de un traslado comparten `ref_id`), vistas `stock_balances` y `stock_totals` (`security_invoker`; bajo inventario = mínimo > 0 y total ≤ mínimo) y `expenses` con el esquema definitivo de la fase 6 (`method` null = no salió dinero, como la merma) (`0005_inventory.sql`). RPCs: `adjust_stock`, `transfer_stock`, `register_shrinkage` (egreso automático categoría «Merma» = cantidad × precio de compra de la presentación predeterminada / factor); validan existencia con candado por almacén y producto y lanzan `insufficient_stock` con el disponible en `detail`. `/inventario` abre en **Existencias** (producto × almacén, M1) y suma **Movimientos** (M1, filtros en la URL `?desde&hasta&preset&tipo&almacen&producto`); la acción global es «Registrar ⌄» (`components/inventory/InventoryActions`) con un solo drawer M6 para las tres operaciones (`StockOperationSheet`), que captura en unidad base o en una presentación. Código en `lib/inventory/` (`model.ts` compartido, `queries.ts` server-only). `profiles.default_warehouse_id` ya tiene FK y se edita en Usuarios. Quien tiene `inventario.ver` también lee productos y presentaciones.
- **Compras (fase 3)**: `purchases` + `purchase_lines` (folio CMP-, `factor` de la presentación congelado por línea, subtotal generado), `supplier_price_history` y la vista `supplier_last_prices` (`0006_purchases.sql`). RPC `receive_purchase(payload jsonb)`: compra y líneas, movimientos `compra` (`reason` = folio, `ref_type = 'purchase'`), precio de compra de la presentación (una compra con fecha atrasada no pisa uno más reciente), historial, liga proveedor–producto, egreso automático «Compra de huevo» con la forma de pago y `activity_log`; una compra en $0 entra al inventario sin egreso. Una compra registrada es de solo lectura. Pantallas: `/compras` (M1 con `MonthPicker` y proveedor en la URL, detalle en `DetailModal` con `?ver=`, que abre aunque la compra caiga fuera del periodo) y `/compras/nueva` (M7 en `app/(focused)`, sin tiles de pasos porque se captura de una pasada; `?proveedor=` prellenado; el precio se precarga del último pagado a ese proveedor). Ficha de proveedor: tabs Compras y Precios solo con `compras.ver`, «Registrar compra» en su menú con `compras.registrar`. El layout de `app/(focused)` valida sesión y provee permisos igual que el dashboard. Quien tiene `compras.ver` también lee proveedores, productos y presentaciones. Dinero compartido en `lib/finance/money.ts` (`MoneyMethod`, `roundMoney`, `lineSubtotal`); código en `lib/purchases/`.
- **Precios y cotizaciones (fase 4)**: `customer_prices` (precio especial por cliente y presentación con vigencia opcional; vista `customer_prices_status`: vigente | programado | vencido | inactivo), `resolve_price(customer, presentation, qty)` como ÚNICA fuente del precio (especial vigente → mayoreo por tipo de cliente o por `wholesale_min_qty` → general; `resolve_prices` lo aplica por lote) y `quotes` + `quote_lines` (folio COT-, descuento por línea en % en `line_discount_pct`, descuento global en $, `public_token`) (`0007_pricing_quotes.sql`). «Vencida» no se guarda: se deriva de `valid_until` (`quote_effective_status` en SQL, `effectiveQuoteStatus` en TS). RPCs: `save_customer_price`, `set_customer_price_active`, `save_quote` (el servidor resuelve cada precio; uno distinto solo se respeta con `ventas.cambiar_precio` y queda `manual`, o si ya era manual con ese precio), `mark_quote_sent`, `get_public_quote` (ejecutable por `anon`) y la firma de `convert_quote_to_sale` (lanza `not_implemented` hasta la fase 5; por eso «Convertir en venta» todavía no se renderiza). Totales en `lib/finance/pricing.ts` con aritmética entera (`documentTotals`, `lineTotal`), iguales al centavo que la columna generada. Pantallas: `/cotizaciones` (M2 + ficha M3 con «PDF | ⌄»: Compartir por Web Share API con respaldo a copiar, Descargar, página pública, Editar, Duplicar), `/cotizaciones/nueva` y `/cotizaciones/[id]/editar` (M7, `components/quotes/QuoteForm`; `?desde=` duplica, `?cliente=` prellena), tab Precios de la ficha del cliente (con `precios.ver`) y su drawer M6 (`components/pricing/CustomerPriceSheet`, con `precios.editar`). PDF con `@react-pdf/renderer` en `app/api/quotes/[id]/pdf/route.tsx` (sesión con `cotizaciones.ver`, o `?token=`); página pública sin sesión en `app/(public)/c/[token]`; ambas rutas están en `PUBLIC_PREFIXES` del middleware. Datos de la empresa para documentos en `lib/company.ts` (teléfono y dirección por completar). `has_any_permission(text[])` simplifica las políticas; quien tiene `cotizaciones.ver` lee clientes, productos y presentaciones, y quien tiene `precios.ver`, productos y presentaciones.
- **Ventas y cuentas por cobrar (fase 5)**: `sales` + `sale_lines` (folio VTA-, copia la zona del cliente, `factor` congelado, mismo descuento por línea % y global $ que las cotizaciones), `payments` (`kind`: venta | abono), `incomes` (esquema definitivo; aquí solo los automáticos) y las vistas `receivables` (pendiente | abonado | pagado | vencido, con `days_late`) y `customer_balances` (`0008_sales.sql`). RPCs: `register_sale` (precios con `price_document_lines` → `resolve_price`; existencia por producto con `assert_stock_for`, que suma presentaciones del mismo producto; límite de crédito: sin `ventas.exceder_credito` lanza `credit_limit_exceeded`, con el permiso lanza `credit_limit_confirm` hasta que el payload trae `allow_over_credit`; contado = pago e ingreso «Venta» por el total, crédito = pago inicial opcional y `due_date` = fecha + días de crédito), `convert_quote_to_sale` (respeta los precios cotizados; rechaza cotizaciones vencidas con `quote_expired`), `update_sale` (líneas, descuento y notas; ajusta inventario solo por la diferencia; el total no baja de lo cobrado y una venta de contado conserva su total), `register_payment` (no admite pagar de más; ingreso «Abono de cliente») y `cancel_sale` (solo sin pagos: movimientos `cancelacion` y la cotización de origen vuelve a «enviada»). Las actions devuelven `SaleOutcome` (`done` | `confirm_credit`). Pantallas: `/ventas` (M2, filtros server-driven `?desde&hasta&preset&estado&cliente&pago&zona`, ficha con «Registrar abono» o «Editar» como primaria), `/ventas/nueva` y `/ventas/[id]/editar` (M7 mobile-first, `components/sales/SaleForm`: barra inferior fija con el total y la primaria en celular, aviso en vivo de límite de crédito y de existencia, almacén preseleccionado del perfil; en edición cliente, almacén y forma de pago no cambian), `/cuentas-por-cobrar` (M2 con tres `KpiTile` clicables y drawer M6 `components/receivables/PaymentSheet`), «Convertir en venta» en modal M8 (`components/quotes/ConvertQuoteModal`) y tabs Historial y Adeudos de la ficha del cliente con carga bajo demanda (`getCustomerHistoryAction`). Los tres formularios M7 llevan al primer campo con error en un envío inválido. Quien vende o cobra lee clientes, productos, presentaciones, ventas y pagos. Código en `lib/sales/`.
- **Piezas compartidas nuevas**: `ActiveFilter` (Activos · Inactivos · Todos), `ActiveStatusDot`, `ConfirmActionModal` (acciones reversibles), `useSearchShortcut` (atajo F), `lib/forms.ts` (utilidades Zod opcionales), `formatNumber`.
- **Navegación**: `lib/navigation.ts` (menú de la propuesta §3 + secciones de Configuración) filtrado por `permission`. Inicio muestra la rejilla de módulos visibles; será el cockpit M5 en la fase 7. Los módulos operativos son `ModulePlaceholder` con guard de permiso hasta su fase.
- **Supabase**: proyecto dev `La-Yema-dev` (ref `nifjnlbpuzmeaqwkrumj`, enlazado con `supabase link`; migraciones 0001–0008 aplicadas, la 0008 el 19/09/2026) y `La-Yema-prod` (ref `pcejfxfliwukjnlwocnq`, sin tocar: la promoción la hace Alex). Clientes en `lib/supabase/` (`client`, `server`, `admin`, `middleware`); variables en `.env.example`; tipos en `types/database.ts` (`pnpm db:types`); `/api/health` comprueba la conexión.
- **Convenciones de escritura**: Server Actions devuelven `ActionResult` (`lib/actionResult.ts`), validan con Zod y llaman `requirePermission` primero; los códigos de error de las RPCs se traducen en `lib/auth/errors.ts`; toda escritura deja rastro en `activity_log` (RPC o `logActivity`).
- **Siguiente**: Fase 6 · Caja (`cash_closings`, `close_cash_day`, pantalla de corte y de ingresos y egresos con alta manual sobre las tablas `incomes` y `expenses` que ya existen) según `PLAN.md`.
