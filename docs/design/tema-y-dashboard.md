# La Yema — Tema (claro/oscuro) y Dashboard de Inicio

Especificación de diseño para implementar en `la-yema-app`. Este documento es la fuente de verdad: el mockup vive en un canvas privado de claude.ai que no puedes abrir. Si hay capturas en `docs/design/refs/`, úsalas como referencia visual. Ante una duda, gana el texto de este documento.

**Stack esperado:** Next.js 15 · TypeScript · Tailwind v4 · shadcn/ui (new-york) · lucide-react · Recharts.

> **16/10/2026.** Marca, color, tipografía, logotipo y voz: manda `docs/design/marca-dona-huevos.md`. Las secciones 1, 2 y 3, el `Logo` de la sección 5 y los criterios de color de la sección 10 quedaron como una línea que apunta allá.

**Antes de empezar:**
- Respeta `CLAUDE.md` y `PLAN.md` del repo. Si algo aquí contradice `CLAUDE.md`, detente y pregunta.
- No agregues dependencias sin preguntar.

---

## 1. Reglas de color

Reemplazada por `docs/design/marca-dona-huevos.md` §1 (16/10/2026).

---

## 2. Tokens (`app/globals.css`)

Reemplazada por `docs/design/marca-dona-huevos.md` §2 (16/10/2026): los nombres de token se conservan y cambian sus valores.

---

## 3. Tipografía

Reemplazada por `docs/design/marca-dona-huevos.md` §3 (16/10/2026).

---

## 4. Cambio de tema

- **Implementación:** clase `.dark` en `<html>`, con opciones Claro / Oscuro / Sistema (por defecto: Sistema).
  - Si el kit ya tiene un mecanismo de tema, reutilízalo.
  - Si no, propón `next-themes` (`attribute="class"`) y **pregunta antes de instalar**.
- **Ubicación del control:** menú de la tarjeta de usuario, al pie de la barra lateral.

---

## 5. Shell de la aplicación

Referencia de diseño: escritorio de 1440×1080.

### Barra lateral

| Propiedad | Valor |
|---|---|
| Ancho | 264px |
| Fondo | `bg-sidebar` |
| Borde | `border-r border-sidebar-border` |
| Padding | `px-4 py-6` |
| Separación entre bloques | 28px |

**Logotipo**
- Reemplazado por el componente `Logo` de `docs/design/marca-dona-huevos.md` §4 (16/10/2026).

**Navegación**
- `<nav aria-label="Principal">` con tres grupos separados por 20px.
- **Etiqueta de grupo:** `text-[11px] uppercase tracking-wider font-medium text-muted-foreground px-3 pb-1.5`.
- **Ítem:**
  - Base: `h-11 px-3 gap-3 rounded-lg text-sm text-sidebar-foreground`; ícono lucide de 18px, `strokeWidth={1.75}`.
  - Hover: `bg-sidebar-accent`.
  - Activo: `aria-current="page"`, `bg-sidebar-accent text-sidebar-accent-foreground font-medium`, ícono `text-link`.
- **Badge de conteo:** `rounded-full bg-muted text-soft-foreground text-xs font-medium px-2 py-0.5`.
- **Punto de alerta:** `size-2 rounded-full bg-destructive-dot` con `aria-label`.

| Grupo | Ítem | Ícono lucide | Extra |
|---|---|---|---|
| Operación | Inicio | `LayoutDashboard` | activo |
| | Pedidos | `ClipboardList` | badge con pedidos abiertos |
| | Clientes | `Users` | |
| | Rutas y entregas | `Truck` | |
| | Inventario | `Package` | |
| Administración | Compras a granjas | `ShoppingBag` | |
| | Cobranza | `Wallet` | punto de alerta si hay saldos vencidos |
| | Caja | `Banknote` | |
| | Reportes | `ChartColumn` (alias `BarChart3`) | |
| Sistema | Usuarios y roles | `ShieldCheck` | |
| | Configuración | `SlidersHorizontal` | |

**Tarjeta de usuario (al pie)**
- Contenedor: `border border-border rounded-xl p-2.5`.
- Avatar de 36px con iniciales: `bg-muted text-soft-foreground`.
- Textos: nombre (14/500) y nivel de rol (12px `text-muted-foreground`, ej. "Nivel 1 · Acceso total").
- Botón de ícono `ChevronsUpDown` con `aria-label="Cambiar de cuenta"`; abre el menú de cuenta y tema.

**Móvil / tablet (< lg):** la barra lateral pasa a *offcanvas* (Sheet/Sidebar de shadcn).

### Encabezado de página

- **Contenedor principal:** `px-8 py-7`, `gap-5` entre bloques.
- **Izquierda:**
  - Fecha: 13px `text-muted-foreground`.
  - H1 con el saludo según la hora ("Buenos días / Buenas tardes / Buenas noches"): Fraunces 30/500.
- **Derecha** (`gap-3`, todo de 44px de alto):
  - Búsqueda: `Input`, `w-80 pl-10`, ícono `Search` de 16px dentro, `<label>` `sr-only` "Buscar", placeholder "Buscar pedido, cliente o producto".
  - Notificaciones: botón de ícono `Bell` con `border` y `aria-label="Notificaciones"`. Indicador: `size-2 rounded-full bg-destructive-dot ring-2 ring-card` en la esquina superior derecha.
  - Botón primario "Nuevo pedido" con ícono `Plus`.

---

## 6. Componentes del dashboard

### Contenedores

- **`SectionCard`:** `bg-card rounded-2xl p-6`, sin borde ni sombra.
- **Encabezado de `SectionCard`:**
  - Título: `text-base font-medium`.
  - Subtítulo: `text-[13px] text-muted-foreground`.
  - Acción opcional a la derecha: enlace `text-[13px] font-medium text-link`.

### `KpiCard`

- **Contenedor:** `bg-card rounded-2xl p-5`, sin borde ni sombra, alto ~144px.
- **Contenido, de arriba abajo:**
  - Etiqueta (13px `text-muted-foreground`) e ícono de 18px `text-subtle-foreground` a la derecha.
  - Valor: `text-3xl font-semibold tracking-tight tabular-nums`. La unidad opcional ("cajas") va en `text-base font-medium text-muted-foreground`.
  - Pie: `text-xs text-muted-foreground`.
- **Variantes del pie:**
  - Tendencia positiva: `TrendingUp` de 14px + porcentaje en `text-success font-medium`, seguido de texto neutro.
  - Alerta: punto `bg-destructive-dot` de 6px + texto en `text-destructive font-medium`.

### `StatusDot`

Texto de 13px con un punto de 7px a la izquierda.

| Estado | Punto | Texto |
|---|---|---|
| Entregado | `bg-success-dot` | `text-soft-foreground` |
| En ruta | `bg-info-dot` | `text-soft-foreground` |
| Pendiente | anillo `border-[1.5px] border-neutral-dot` | `text-soft-foreground` |
| Por cobrar | `bg-destructive-dot` | `text-destructive font-medium` |

### Barras

- **Progreso de ruta:** pista `h-1 rounded-full bg-muted`, relleno `bg-chart-1`.
- **Inventario:**
  - Pista `h-1.5 bg-muted`, relleno `bg-chart-3`.
  - Si está bajo el umbral: relleno `bg-destructive-dot` y etiqueta "· Stock bajo" en `text-destructive text-xs font-medium`; la cantidad también va en `text-destructive`.

### Gráfica "Ventas de la semana"

Usa `ChartContainer` de shadcn si el kit lo trae; si no, Recharts directo.

- **Series:** dos `Bar`.
  - `previous`: `var(--chart-2)`.
  - `current`: `var(--chart-1)`. La barra de hoy usa `Cell` con `var(--chart-5)` y etiqueta con el valor encima (11px, 500, `foreground`).
- **Barras:** `radius={[4, 4, 0, 0]}`, `barGap={4}`.
- **Rejilla:** `CartesianGrid vertical={false}`, stroke `var(--muted)`.
- **Ejes X y Y:**
  - `axisLine={false}` y `tickLine={false}`.
  - Ticks de 11–12px en `var(--muted-foreground)`.
  - Y formatea `20k`, `40k`, `60k`.
- **Leyenda:** personalizada en el encabezado de la tarjeta, no la de Recharts. Cada entrada es un cuadrado de 10px con `rounded-[3px]` + texto de 12px `text-muted-foreground`.
- **Etiquetas:** "Semana anterior" y "Esta semana".
- **Accesibilidad:** agrega `aria-label` descriptivo al contenedor.

---

## 7. Página Inicio

Grid del contenido principal:

```
┌───────────── Encabezado (fecha, saludo, búsqueda, notificaciones, Nuevo pedido) ─────────────┐
│ KPI Ventas de hoy │ KPI Cajas vendidas │ KPI Por cobrar │ KPI Inventario disponible            │  grid 4 col, gap-5
├──────────────────────────────────────────────┬───────────────────────────────────────────────┤
│ Ventas de la semana (col-span-2)             │ Inventario por producto                       │  grid 3 col, gap-5
├──────────────────────────────────────────────┼───────────────────────────────────────────────┤
│ Pedidos recientes (tabla, col-span-2)        │ Rutas de hoy                                  │
└──────────────────────────────────────────────┴───────────────────────────────────────────────┘
```

**Responsive**
- KPIs: 4 → 2 (md) → 1 (sm) columnas.
- Filas de 3 columnas: pasan a 1 columna por debajo de `lg`.
- Nada de alturas fijas: usa las del mockup solo como referencia.

**Tabla "Pedidos recientes"** (shadcn `Table`)

| Columna | Ancho aprox. | Alineación | Estilo |
|---|---|---|---|
| Folio | 84px | izquierda | `font-mono text-xs text-muted-foreground` |
| Cliente | flexible | izquierda | `font-medium` |
| Ruta | 104px | izquierda | `text-muted-foreground` |
| Cajas | 52px | derecha | `tabular-nums` |
| Total | 84px | derecha | `tabular-nums font-medium` |
| Estado | 112px | izquierda | `StatusDot` |

- Encabezados: `text-xs font-medium text-muted-foreground`, borde inferior `border-border`.
- Filas: `h-11` con divisor `border-muted`.
- Acción del encabezado de la tarjeta: "Ver todos los pedidos".

**Lista "Rutas de hoy"**
- Filas separadas por `divide-y divide-muted`, `py-3.5`.
- Cada fila, de izquierda a derecha:
  - Caja de ícono `size-9 rounded-lg bg-muted text-soft-foreground` (`Truck`; `Clock` si está programada).
  - Nombre (14/500) + detalle (12px `text-muted-foreground`, ej. "Unidad 01 · 5 de 8 entregas").
  - Estado a la derecha en 12px `text-muted-foreground`. Si está completada: `Check` + "Completada" en `text-success font-medium`.
- Barra de progreso debajo.
- Acción del encabezado de la tarjeta: "Mapa".

### Datos de ejemplo (fixtures)

En esta fase no hay conexión a Supabase. Pon los datos en un archivo de fixtures claramente marcado como mock (por ejemplo `lib/mock/dashboard.ts`, o donde indiquen las convenciones del repo) y tipa las estructuras para poder reemplazarlas después por consultas reales. **No crees tablas ni migraciones para esto.**

```ts
export const kpis = {
  salesToday: 48720, salesTodayDeltaPct: 9.5,          // vs. mismo día semana anterior
  boxesSold: 56, piecesSold: 20160, ordersToday: 23,   // supuesto: 1 caja = 360 piezas (confirmar con el cliente)
  receivable: 86350, overdueClients: 7,
  stockBoxes: 310, coverageDays: 6,
};

export const weeklySales = [ // MXN
  { day: "Vie", current: 41200, previous: 38600 },
  { day: "Sáb", current: 52800, previous: 49100 },
  { day: "Dom", current: 23500, previous: 26200 },
  { day: "Lun", current: 44100, previous: 40300 },
  { day: "Mar", current: 46900, previous: 43800 },
  { day: "Mié", current: 45600, previous: 44000 },
  { day: "Hoy", current: 48700, previous: 44500, isToday: true },
]; // total 302,800 · +5.7% vs. semana anterior

export const inventory = [ // cajas; umbral de stock bajo por definir (en el mock: < 10)
  { product: "Blanco jumbo", boxes: 36 },
  { product: "Blanco extra", boxes: 72 },
  { product: "Blanco grande", boxes: 104 },
  { product: "Blanco mediano", boxes: 58 },
  { product: "Rojo grande", boxes: 34 },
  { product: "Rojo mediano", boxes: 6 },
]; // la barra se escala contra el máximo de la lista

export type OrderStatus = "delivered" | "in_route" | "pending" | "receivable";
export const recentOrders = [
  { folio: "P-1048", client: "Súper Los Pinos", route: "Norte", boxes: 12, total: 10440, status: "in_route" },
  { folio: "P-1047", client: "Panadería El Trigal", route: "Centro", boxes: 6, total: 5160, status: "delivered" },
  { folio: "P-1046", client: "Cocina Económica Doña Rosa", route: "Oriente", boxes: 1, total: 890, status: "pending" },
  { folio: "P-1045", client: "Abarrotes La Esquina", route: "Poniente", boxes: 3, total: 2640, status: "delivered" },
  { folio: "P-1044", client: "Hotel Jardín", route: "Centro", boxes: 15, total: 12900, status: "receivable" },
  { folio: "P-1043", client: "Taquería El Paso", route: "Norte", boxes: 2, total: 1780, status: "delivered" },
] as const;

export const routesToday = [ // 13 de 23 entregas completadas
  { name: "Ruta Norte", unit: "Unidad 01", done: 5, total: 8, status: "in_route" },
  { name: "Ruta Centro", unit: "Unidad 02", done: 6, total: 6, status: "completed" },
  { name: "Ruta Oriente", unit: "Unidad 03", done: 2, total: 5, status: "in_route" },
  { name: "Ruta Poniente", unit: "Unidad 04", done: 0, total: 4, status: "scheduled", departsAt: "12:30" },
] as const;
```

Nombres de clientes y cifras son ficticios.

---

## 8. Accesibilidad

- Elementos reales: `<a>`/`Link` para navegación, `<button>` para acciones y `<label>` asociado a cada `<input>`.
- `aria-label` en botones de solo ícono. Íconos decorativos con `aria-hidden`.
- Contraste AA mínimo en ambos temas; todos los pares de texto de este documento ya lo cumplen.
- Foco visible con el `ring` de shadcn.
- Objetivos táctiles de 44px en navegación y controles del encabezado.
- El color nunca es la única señal: todo estado lleva texto.

---

## 9. Plan por fases

Al cerrar cada fase, detente para revisión. El checkpoint incluye:
- lint, typecheck y build limpios;
- capturas de la vista en **claro y oscuro**;
- commit según las convenciones del repo.

1. **Tokens y tipografía.**
   - `globals.css` con `:root`, `.dark` y `@theme inline`.
   - Fuentes cargadas.
   - Ajustes a los componentes shadcn de la sección 2.
   - Si el kit trae una vitrina de diseño (p. ej. `/dev/design-system`), actualízala con estos tokens.
2. **Shell.** `AppSidebar` (logo, navegación, tarjeta de usuario), encabezado de página y cambio de tema.
3. **Componentes.** `KpiCard`, `SectionCard`, `StatusDot`, barras de progreso/inventario y gráfica de ventas.
4. **Página Inicio.** Composición con los fixtures y comportamiento responsive.

---

## 10. Criterios de aceptación

- [ ] Ningún componente usa hex ni clases `dark:`; todo sale de tokens.
- [ ] Cambiar entre claro/oscuro/sistema no requiere recargar y no deja elementos sin tema.
- [ ] Tarjetas y KPIs sin borde ni sombra en ambos temas.
- [ ] Color: reemplazado por los criterios 6 y 7 de `docs/design/marca-dona-huevos.md` §10 (16/10/2026).
- [ ] Estados de la tabla como punto + texto.
- [ ] Cifras con `tabular-nums` y formato es-MX.
- [ ] Layout usable desde 360px hasta 1440px+.
