# La Yema — Tema (claro/oscuro) y Dashboard de Inicio

Especificación de diseño para implementar en `la-yema-app`. Este documento es la fuente de verdad: el mockup vive en un canvas privado de claude.ai que no puedes abrir. Si hay capturas en `docs/design/refs/`, úsalas como referencia visual. Ante una duda, gana el texto de este documento.

**Stack esperado:** Next.js 15 · TypeScript · Tailwind v4 · shadcn/ui (new-york) · lucide-react · Recharts.

**Antes de empezar:**
- Respeta `CLAUDE.md` y `PLAN.md` del repo. Si algo aquí contradice `CLAUDE.md`, detente y pregunta.
- No agregues dependencias sin preguntar.

---

## 1. Reglas de color (no negociables)

La interfaz es **neutra**. Los cuatro colores de marca son **acentos**: aparecen solo donde algo merece atención. La proporción aproximada por pantalla es de ≈95% neutros y ≈5% acentos.

1. **Base neutra.**
   - Fondos, tarjetas, bordes, íconos y texto usan los tokens neutros (escala "Tinta") y blanco.
   - La barra lateral es del mismo nivel que las tarjetas.
2. **Un solo acento fuerte.** El azul se reserva para:
   - el botón primario (uno por vista);
   - el ícono del ítem activo del menú;
   - enlaces y foco;
   - la serie de datos actual.
3. **Color con motivo.**
   - Coral (alerta) y menta (positivo) van solo en texto o en puntos pequeños.
   - Nunca se usan como fondo de tarjeta ni como pastilla rellena.
4. **Crema es identidad.**
   - Solo en el logotipo y en materiales de marca.
   - Nunca como superficie dentro de la app.
5. **Estados en tablas y listas:** punto de color + texto. Nada de pastillas con fondo de color.
6. **Fondos suaves** (`destructive-soft`): solo para avisos/banners.
7. **Contraste:** nunca texto blanco sobre azul `#67A2C5` ni sobre ningún pastel.
8. **Tarjetas y KPIs:**
   - Sin borde y sin sombra.
   - Se separan del fondo por el tono de la superficie.
9. **Prohibido:** degradados, glassmorphism, hex en componentes y clases `dark:`. El tema cambia solo por variables CSS.

### Colores de marca

| Nombre | HEX | Rol |
|---|---|---|
| Azul | `#67A2C5` | Acción, serie de datos actual |
| Menta | `#9BCEC1` | Positivo |
| Coral | `#FFB6A6` | Alerta |
| Crema | `#FFEBD3` | Identidad (logotipo) |

---

## 2. Tokens (`app/globals.css`)

Reemplaza los tokens de color que traiga el kit por estos. Si el kit trae el tema oscuro "Soft Bento Dark" de NAJA, esos valores **no** se conservan: el tema oscuro de La Yema es el de `.dark`.

```css
@import "tailwindcss";
/* conserva aquí los demás @import que ya tenga el kit (p. ej. tw-animate-css) */

@custom-variant dark (&:is(.dark *));

:root {
  --radius: 0.625rem; /* 10px: controles. Tarjetas usan rounded-2xl (16px) */

  /* Superficies */
  --background: #FBF7F4;
  --card: #FFFFFF;
  --card-foreground: #36302D;
  --popover: #FFFFFF;
  --popover-foreground: #36302D;
  --muted: #F5EFEA;
  --secondary: #F5EFEA;
  --secondary-foreground: #36302D;
  --accent: #F5EFEA;
  --accent-foreground: #36302D;
  --border: #E7E0DA;
  --input: #E7E0DA;

  /* Texto */
  --foreground: #36302D;
  --soft-foreground: #4E4843;     /* navegación, etiquetas de estado, badges */
  --muted-foreground: #67605B;    /* texto secundario */
  --subtle-foreground: #A09892;   /* solo íconos decorativos, nunca texto */

  /* Acción */
  --primary: #31688A;
  --primary-foreground: #FFFFFF;
  --primary-hover: #204E6B;
  --link: #31688A;
  --ring: #67A2C5;

  /* Estados */
  --success: #2E6E65;
  --success-dot: #63A99B;
  --destructive: #98443A;         /* texto de alerta */
  --destructive-dot: #DE7966;
  --destructive-soft: #FFEBE7;    /* solo avisos */
  --destructive-soft-foreground: #74322B;
  --info-dot: #67A2C5;
  --neutral-dot: #A09892;

  /* Gráficas */
  --chart-1: #67A2C5; /* serie actual */
  --chart-2: #D3CAC4; /* comparativo */
  --chart-3: #A09892; /* barras neutras */
  --chart-4: #DE7966; /* excepción */
  --chart-5: #31688A; /* resaltado (p. ej. "hoy") */

  /* Barra lateral (shadcn Sidebar) */
  --sidebar: #FFFFFF;
  --sidebar-foreground: #4E4843;
  --sidebar-primary: #31688A;
  --sidebar-primary-foreground: #FFFFFF;
  --sidebar-accent: #F5EFEA;
  --sidebar-accent-foreground: #36302D;
  --sidebar-border: #E7E0DA;
  --sidebar-ring: #67A2C5;

  /* Marca */
  --brand: #FFEBD3;
  --brand-yolk: #E3A664;
}

.dark {
  --background: #13100E;          /* nivel 0 */
  --card: #1C1916;                /* nivel 1 */
  --card-foreground: #EFEAE6;
  --popover: #1C1916;
  --popover-foreground: #EFEAE6;
  --muted: #272320;               /* nivel 2 */
  --secondary: #272320;
  --secondary-foreground: #EFEAE6;
  --accent: #272320;
  --accent-foreground: #EFEAE6;
  --border: #332E2B;              /* nivel 3 */
  --input: #332E2B;

  --foreground: #EFEAE6;
  --soft-foreground: #D6CFCA;
  --muted-foreground: #B1A9A3;
  --subtle-foreground: #867F79;

  --primary: #67A2C5;             /* el azul de marca, con texto oscuro */
  --primary-foreground: #13100E;
  --primary-hover: #89BCDB;
  --link: #89BCDB;
  --ring: #89BCDB;

  --success: #9BCEC1;             /* menta de marca como texto */
  --success-dot: #84C3B4;
  --destructive: #FFB6A6;         /* coral de marca como texto */
  --destructive-dot: #F49885;
  --destructive-soft: #3A211D;
  --destructive-soft-foreground: #FFD7CE;
  --info-dot: #67A2C5;
  --neutral-dot: #807973;

  --chart-1: #67A2C5;
  --chart-2: #514C48;
  --chart-3: #807973;
  --chart-4: #F49885;
  --chart-5: #A8D3ED;

  --sidebar: #1C1916;
  --sidebar-foreground: #D6CFCA;
  --sidebar-primary: #67A2C5;
  --sidebar-primary-foreground: #13100E;
  --sidebar-accent: #272320;
  --sidebar-accent-foreground: #EFEAE6;
  --sidebar-border: #272320;
  --sidebar-ring: #89BCDB;

  --brand: #FFEBD3;
  --brand-yolk: #E3A664;
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-hover: var(--primary-hover);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-soft-foreground: var(--soft-foreground);
  --color-subtle-foreground: var(--subtle-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-dot: var(--destructive-dot);
  --color-destructive-soft: var(--destructive-soft);
  --color-destructive-soft-foreground: var(--destructive-soft-foreground);
  --color-success: var(--success);
  --color-success-dot: var(--success-dot);
  --color-info-dot: var(--info-dot);
  --color-neutral-dot: var(--neutral-dot);
  --color-link: var(--link);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-ring: var(--sidebar-ring);
  --color-brand: var(--brand);
  --color-brand-yolk: var(--brand-yolk);

  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);

  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
  --font-display: var(--font-fraunces);
}

@layer base {
  * { @apply border-border outline-ring/50; }
  body { @apply bg-background text-foreground; }
}
```

### Ajustes obligatorios a componentes shadcn

- **Clases `dark:` internas.** Los componentes de shadcn v4 traen algunas, por ejemplo `dark:bg-input/30` en `Input` y en el `Button` outline.
  - Elimínalas para que el tema dependa solo de los tokens.
  - Lista qué archivos tocaste en el checkpoint.
- **`Button` variante `destructive`.** En oscuro `--destructive` es un color de texto (coral claro), así que `bg-destructive text-white` no tiene contraste. Cámbiala a estilo outline: `bg-card border border-border text-destructive hover:bg-muted`.
- **`Button` variante `default`.** Usa `hover:bg-primary-hover`.

### Escalas completas (referencia, no agregar al CSS)

Úsalas solo si un caso no está cubierto por un token. En ese caso, propón un token nuevo en lugar de usar el hex.

| Paso | Tinta | Azul | Menta | Coral | Crema |
|---|---|---|---|---|---|
| 50 | #FBF7F4 | #F1F9FF | #EEFBF8 | #FEF5F3 | #FFF6EC |
| 100 | #F5EFEA | #E1F3FF | #DDF7F0 | #FFEBE7 | **#FFEBD3** |
| 200 | #E7E0DA | #C8E6FA | #C5EBE1 | #FFD7CE | #FBDCB6 |
| 300 | #D3CAC4 | #A8D3ED | **#9BCEC1** | **#FFB6A6** | #F0C38F |
| 400 | #BBB2AC | #89BCDB | #84C3B4 | #F49885 | #E3A664 |
| 500 | #A09892 | **#67A2C5** | #63A99B | #DE7966 | #CE883C |
| 600 | #827A74 | #4683A8 | #438A7E | #BC5A4B | #AB6A28 |
| 700 | #67605B | #31688A | #2E6E65 | #98443A | #8B521D |
| 800 | #4E4843 | #204E6B | #1D534C | #74322B | #693D17 |
| 900 | #36302D | #14354B | #113934 | #4F221E | #492811 |

En negritas, el color base de marca de cada escala.

La escala oscura de Tinta está definida solo por niveles: `#13100E`, `#1C1916`, `#272320` y `#332E2B`.

---

## 3. Tipografía

| Uso | Familia | Detalle |
|---|---|---|
| Interfaz | Geist | 400 texto, 500 títulos y énfasis, 600 cifras de KPI |
| Folios y códigos | Geist Mono | 12px, `text-muted-foreground` |
| Marca | Fraunces | Solo el logotipo "La Yema" (22px/600) y el saludo H1 del Inicio (30px/500, `tracking-tight`) |

Carga Geist, Geist Mono y Fraunces con `next/font`, exponiendo las variables `--font-geist-sans`, `--font-geist-mono` y `--font-fraunces`. Si el kit ya carga Geist, reutiliza esa configuración.

- **Cifras:** todas con `tabular-nums`.
- **Moneda:** `Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 })` → `$48,720`.
- **Fechas:** `es-MX`, con la primera letra en mayúscula (ej. "Jueves 24 de septiembre, 2026").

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
- Componente `Logo`: ícono 40px + "La Yema" (Fraunces 22/600) + "Sistema administrativo" (12px `text-muted-foreground`).
- El ícono es provisional; reemplázalo por el logotipo oficial si el cliente lo entrega.

```tsx
<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
  <path d="M20 4.5C27 4.5 30.5 8.5 33.5 12.5C36.5 16.5 36.5 22 34 26.5C31.5 31 27 35.5 20.5 35.5C13.5 35.5 8 32.5 5.5 27C3 21.5 5 15 8.5 11C12 7 15 4.5 20 4.5Z"
        fill="var(--brand)" stroke="currentColor" strokeWidth="1.5" className="text-foreground" />
  <circle cx="20.5" cy="19.5" r="7.5" fill="var(--brand-yolk)" />
  <circle cx="18" cy="17" r="2" fill="#FFFFFF" opacity="0.55" />
</svg>
```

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
- [ ] El único relleno azul de la pantalla es el botón "Nuevo pedido".
- [ ] Coral y menta aparecen solo como texto o puntos (y en el aviso suave, si lo hay).
- [ ] La crema aparece solo en el logotipo.
- [ ] Estados de la tabla como punto + texto.
- [ ] Cifras con `tabular-nums` y formato es-MX.
- [ ] Layout usable desde 360px hasta 1440px+.
