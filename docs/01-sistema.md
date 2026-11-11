# Sistema de diseño — Doña Huevos sobre el kit estilo Vercel

> Versión 3.1 · 28/10/2026 · copia del kit con la marca Doña Huevos.
> Describe el sistema tal como está **implementado en este repositorio**: `app/globals.css`, `components/ui`, `components/shared`, `components/patterns`, `components/modals` y el showcase `/design-system` cumplen todo lo que sigue. Ante una diferencia entre este documento y el código del kit, es un bug del kit.
> Complementa: `02-moldes.md` (recetas de pantalla). El origen y el historial de decisiones del kit viven en el repositorio `naja-app-2` (`docs/design/CHANGELOG.md`).
> **Interfaz en blanco y grises (28/10/2026).** Decisión de Alex: el Cascarón de fondo, los grises cafés y la Yema profunda se leían amarillentos. Los neutros de la interfaz pasan a grises sin tinte (fondo `#F4F4F4` / `#111111`, texto `#171717` / `#EDEDED`); enlaces, ícono activo y foco van en tinta neutra; la Yema queda solo en el botón primario (con texto Tinta), la serie actual y el punto «en ruta». Pastoreo, Achiote y el código de producto no cambian. Valores en §3 y en el apéndice A de la especificación de marca.
> **Marca Doña Huevos (16/10/2026).** Color, tipografía, logotipo y voz salen de `docs/design/marca-dona-huevos.md` (manual de identidad v2.0), que manda sobre la especificación del tema (`docs/design/tema-y-dashboard.md`). Se conservan los nombres de token y cambian sus valores. Decisiones de Alex del 16/10/2026: siguen las cuatro superficies de vidrio (§8, §11) aunque la marca prohíbe el glassmorphism; la `StatusPill` conserva su forma con el fondo neutro y el color solo en el punto, y la tarjeta de Pedidos su sombra; las cifras de KPI van a `text-xl` en celular y a `text-3xl` desde `md`; Bricolage solo en el H1 de `PageHeader` (los títulos del `TableToolbar` y de las barras M7 siguen a 13 px).
> **Antes, tema de La Yema (24/09/2026).** De la especificación del tema quedan los radios y las tarjetas; los tokens del kit (`bg-bg-*`, `text-text-*`, `border-border-*`, semánticos) son **alias** de la paleta y las vistas pasan a los nombres shadcn al tocar cada módulo; se conserva la escala tipográfica compacta del kit; las pastillas `*-subtle` quedan neutras.

---

## 1. Principios

1. **Base neutra: blanco y grises.** Fondos, tarjetas, bordes, iconos y texto son grises sin tinte, del blanco a la tinta neutra `#171717` (Alex, 28/10/2026: nada de crema, beige ni café). La Yema es el único acento fuerte: ≈ 95 % neutros y ≈ 5 % acento por pantalla.
2. **Elevación por tono, no por borde ni sombra.** Tarjetas y KPIs van sin borde y sin sombra en los dos temas: se separan del fondo por el tono de la superficie (§5). La sombra queda para lo que flota (overlays).
3. **Densidad legible.** Escala tipográfica un paso más chica que la de Tailwind (13 px de cuerpo en listas), filas de 40 a 64 px, números tabulares.
4. **Color con motivo.** Yema = acción: relleno solo en el botón primario y siempre con texto Tinta; también es la serie de datos actual (`--chart-1`) y el punto «en ruta». Los enlaces, el icono del menú activo y el foco van en tinta neutra (`--link` y `--ring`, iguales a `--foreground`), sin Yema. Pastoreo = positivo; Achiote = alerta (atención y peligro comparten el Achiote); grises = neutro. Pastoreo y Achiote solo como texto, puntos o el huevo del código de producto, nunca como fondo de tarjeta ni pastilla rellena. Nunca Yema como texto ni icono sobre un fondo claro (da 2.15:1) ni texto blanco o Cascarón sobre Yema.
5. **Una sola acción primaria por pantalla**, Yema con texto Tinta. El resto son outline o ghost.
6. **Sentence case siempre.** Sin Title Case ni MAYÚSCULAS, ni en encabezados de tabla ni en etiquetas pequeñas.
7. **Microinteracciones discretas.** 150 ms para hover, 300 ms para paneles y tabs, entradas con fade y 4 px de subida. Sin bounce, sin elastic, sin escala.
8. **Dos temas de primera clase.** Todo token existe en claro y oscuro y el tema cambia solo por variables CSS: nunca hex ni literales de color en componentes, nunca clases `dark:`.

---

## 2. Stack

| Capa | Elección | Nota |
| --- | --- | --- |
| Framework | Next.js 15, App Router | Server components por defecto |
| Estilos | Tailwind v4 con `@theme inline` en `app/globals.css` | Sin `tailwind.config.ts` |
| Primitivas | shadcn/ui estilo new-york sobre Radix | Copiadas al repo y ajustadas; no se actualizan desde el registry sin revisar |
| Tema | `next-themes` con clase `.dark` | Crossfade de 350 ms vía View Transitions |
| Tipografía | Instrument Sans, Bricolage Grotesque 800 e Instrument Serif itálica, con `next/font/google` | Variables `--font-instrument-sans` (`font-sans`), `--font-bricolage` (`font-display`) y `--font-instrument-serif` (`font-voz`) |
| Iconos | lucide-react únicamente | Stroke 1.5, `currentColor` |
| Animación | `tw-animate-css` | `animate-in`, `fade-in-0`, `slide-in-from-bottom-1`, `animate-collapsible-*` |
| Toasts | sonner | Sigue `resolvedTheme` |
| Drawers | Radix Sheet y vaul Drawer | Ambos con el chrome flotante de §7 |
| Comandos / combobox | cmdk | `CommandInput` con placeholder en `text-disabled`; todo combobox se monta en `PickerPopover` (§7) |
| Gráficas | recharts | Color por entidad, sin animación, sin trazo |

---

## 3. Tokens

### 3.1 Arquitectura

Tres capas en `globals.css`:

1. **Variables por tema** en `:root, .light` y `.dark`: la paleta de Doña Huevos con nombres shadcn (`--background`, `--card`, `--muted`, `--border`, `--primary`…) más los tokens propios (`--soft-foreground`, `--subtle-foreground`, `--primary-hover`, `--link`, `--success`, `--success-dot`, `--destructive-dot`, `--destructive-soft`, `--info-dot`, `--neutral-dot`, `--producto-*`, `--recessed`, `--border-strong`). Los neutros son grises sin tinte escritos en hex; los colores de marca y de estado toman sus valores de la paleta oficial del manual, que vive como `--dh-*` (`--dh-tinta`, `--dh-yema`, `--dh-achiote`, `--dh-pastoreo`, `--dh-cafe`, `--dh-cascaron`) en un `:root` propio y no se expone en `@theme` (solo la vitrina la lee, para mostrarla), o de sus derivados (apéndice B de la especificación). Es la **única** capa con valores de color. El bloque claro responde también a `.light` para que una superficie pueda fijar su tema dentro del otro (la vitrina pone los dos lado a lado). `--brand` y `--brand-yolk` (el logotipo provisional) apuntan a Cascarón y Yema y se retiran en la Fase 2 de marca.
2. **Alias del kit** (`--ds-*`), en un bloque `:root, .light, .dark`: no llevan valores propios, solo apuntan a la capa 1 (`--ds-bg-surface: var(--card)`). Existen para que las ~1,400 clases del kit que ya usan las vistas sigan funcionando.
3. **`@theme inline`** que expone ambas como colores de Tailwind (`bg-card`, `text-soft-foreground`, `bg-bg-surface`…). En los componentes se escribe siempre la utilidad, nunca el valor.

Regla de las dos familias:

- **Código nuevo y primitivas** usan la familia shadcn: `bg-background`, `bg-card`, `bg-muted`, `text-foreground`, `text-soft-foreground`, `text-muted-foreground`, `border-border`, `text-link`, `text-success`, `bg-success-dot`, `text-destructive`, `bg-destructive-dot`.
- **Vistas existentes** conservan la familia del kit (`bg-bg-*`, `text-text-*`, `border-border-*`, semánticos `*-subtle` / `*-text`) hasta que se toque su módulo; entonces pasan a la familia shadcn. Las dos resuelven a los mismos valores.
- Prohibido: hex, literales de Tailwind (`text-green-800`, `bg-amber-100`) y clases `dark:`. El tema cambia solo por variables CSS.
- Si un caso no está cubierto por un token, se propone uno nuevo en `globals.css` (con su valor en los dos temas) en lugar de escribir el color.

### 3.2 Colores de marca

Paleta oficial del manual de identidad Doña Huevos v2.0 (pág. 10):

| Nombre | HEX | Papel en la app |
| --- | --- | --- |
| Tinta | `#231C15` | Texto sobre Yema (botón primario); contorno del huevo blanco. El texto de la interfaz es la tinta neutra `#171717` (§3.5) |
| Yema | `#F0A01C` | El único acento fuerte: relleno del botón primario, serie de datos actual y punto «en ruta» |
| Achiote | `#A8381F` | Alerta; huevo rojo del código de producto |
| Pastoreo | `#2E4A34` | Positivo |
| Café tostado | `#5A3825` | Solo piezas de marca: la interfaz no lo usa desde el 28/10/2026 |
| Cascarón | `#FFF9F0` | Huevo blanco del código de producto y logotipo provisional; ya no es fondo de la app |

La proporción del manual (Cascarón 50 %, Tinta 22 %, Yema 12 %, Achiote 8 %, Pastoreo 5 %, Café 3 %) es para piezas de marca; en la interfaz manda ≈ 95 % neutros y ≈ 5 % acento. Los neutros son grises sin tinte (R = G = B), elegidos por luminosidad; los derivados de marca y de estado (hover del primario, versiones para oscuro, avisos) salen de mezclas de la paleta. El contraste de todos está medido en el apéndice A de la especificación y la derivación en el B; un valor nuevo se elige igual.

### 3.3 Fondos

| Token | Utilidad | Claro | Oscuro | Uso |
| --- | --- | --- | --- | --- |
| `background` | `bg-background` | `#F4F4F4` | `#111111` (nivel 0) | Fondo de la app y de la vista |
| `card` | `bg-card` · alias `bg-bg-surface` | `#FFFFFF` | `#1B1B1B` (nivel 1) | Tarjetas, KPIs, tablas, barra lateral, popovers |
| `recessed` | `bg-recessed` · alias `bg-bg-base` | `#FAFAFA` | `#161616` | Filas alternas (zebra) y campos sobre una card: buscadores de toolbar e inputs recesados de StepCard. A medio camino entre `card` y el fondo, distinto de los dos (Alex, 24/09/2026). Token propio: el punto medio entre los dos en cada tema |
| `muted` | `bg-muted` · alias `bg-bg-elevated` y `bg-bg-overlay` | `#EDEDED` | `#262626` (nivel 2) | Fila seleccionada, panel derecho, chips, pistas de barras, hover de menú, tooltips, inputs recesados |
| `border` | solo borde | `#E0E0E0` | `#303030` (nivel 3) | Bordes e inputs |

`secondary` y `accent` = `muted`; `popover` = `card`. En oscuro la escala se define solo por esos cuatro niveles. En shadcn `accent` es el hover, no el acento de marca.

### 3.4 Bordes

| Token | Claro | Oscuro | Uso |
| --- | --- | --- | --- |
| `border` · alias `border-border-subtle`, `border-border-card` | `#E0E0E0` | `#303030` | Divisores, encabezados de tabla, cards planas dentro de modales |
| `input` · alias `border-border-default` | `#E0E0E0` | `#303030` | Inputs, botones outline |
| `border-strong` · alias `border-border-strong` | `#D4D4D4` | `#474747` | Chips activos, contorno de foco de tarjetas outline. Token propio (= `chart-2`; no viene en la especificación) |
| `muted` como borde | `#EDEDED` | `#262626` | Divisor entre filas de una tabla o lista (`divide-muted`) |

### 3.5 Texto

| Token | Alias del kit | Claro | Oscuro | Uso |
| --- | --- | --- | --- | --- |
| `foreground` | `text-text-primary` | `#171717` (tinta neutra) | `#EDEDED` | Títulos, valores, cuerpo principal |
| `soft-foreground` | `text-text-secondary` | `#404040` | `#D4D4D4` | Navegación, etiquetas de estado, badges, labels |
| `muted-foreground` | `text-text-tertiary` | `#595959` | `#A8A8A8` | Texto secundario, metadata, encabezados de tabla, sublines, folios |
| `subtle-foreground` | `text-text-disabled` | `#8F8F8F` | `#757575` | Iconos decorativos; como texto, solo placeholders y deshabilitados |
| `link` | `text-brand-text`, `text-info-text` | `#171717` (= `foreground`) | `#EDEDED` (= `foreground`) | Enlaces, acciones de texto, icono del menú activo y texto de los tonos `info` y `brand` |

Nunca blanco puro para texto. Nunca texto blanco o Cascarón sobre Yema, ni Yema como texto o icono sobre un fondo claro. Como `link` ya no tiene color propio, **un enlace sin icono va subrayado** (`underline underline-offset-2`, con `hover:decoration-2`); uno con icono (↗, →) basta con el subrayado al pasar el puntero.

### 3.6 Acción y estados

| Token | Claro | Oscuro | Uso |
| --- | --- | --- | --- |
| `primary` / `primary-foreground` | `#F0A01C` / `#231C15` | `#F0A01C` / `#231C15` | Botón primario (uno por vista), siempre con texto Tinta |
| `primary-hover` | `#DE941D` | `#F3B44B` | Hover del botón primario |
| `ring` | `#171717` | `#EDEDED` | Foco (§6.1), la tinta neutra de `foreground` |
| `success` · alias `success-text` | `#2E4A34` (Pastoreo) | `#A6CA9B` (hoja del logotipo) | Texto positivo |
| `success-dot` | `#4B8B5A` | `#A6CA9B` | Punto positivo, franja de fila seleccionada |
| `destructive` · alias `danger-text`, `warning-text` | `#A8381F` (Achiote) | `#E58872` | Texto de alerta (atención y peligro) |
| `destructive-dot` · alias `bg-danger`, `bg-warning` | `#A8381F` | `#E1755C` | Punto de alerta, barra bajo umbral |
| `destructive-soft` / `-foreground` | `#F5E7E4` / `#792E1C` | `#3D221C` / `#F1DFDB` | **Solo avisos y banners** |
| `info-dot` · alias `bg-info` | `#F0A01C` | `#F0A01C` | Punto informativo («en ruta») |
| `info-foreground` | `#87570A` | `#F0A01C` | Texto ámbar sobre el tinte de la Yema: solo en la `StatusPill` teñida (4.8:1 en el peor caso, la fila seleccionada) |
| `neutral-dot` | `#8F8F8F` | `#757575` | Punto neutro; «pendiente» como anillo |
| `producto-blanco` / `-borde` | `#FFF9F0` / `#231C15` | `#FFF9F0` / `#FFF9F0` | Huevo blanco del código de producto (Fase 3 de marca) |
| `producto-rojo` / `-borde` | `#A8381F` / `#A8381F` | `#A8381F` / `#E1755C` | Huevo rojo (el Achiote solo da 2.7:1 sobre la card oscura: lleva contorno) |

- Estados en tablas y listas: **punto de color + texto**. Nada de pastillas con fondo de color. Excepción de Alex (25/09 y 16/10/2026): la `StatusPill` de Pedidos, Cotizaciones (que salió de Pedidos el 22/10/2026), Ubicaciones, Portal e Importar conserva la forma de pastilla, con fondo neutro (`bg-muted`) y el color solo en el punto. **En las tablas de Cotizaciones y Pedidos la pastilla va teñida** con el color del estado (`StatusPill tinted`, Alex 28/10/2026; en Pedidos, las tres columnas: Estado, Entrega y Cobro): fondo del punto al 15 % (`bg-success-dot/15`, `bg-info-dot/15`, `bg-destructive-dot/15`; el neutro, `bg-muted`) y el texto en su tono (`text-success`, `text-info-foreground`, `text-destructive-soft-foreground`, `text-soft-foreground`), todos arriba de 4.5:1 también en la fila seleccionada. Las demás tablas siguen neutras.
- Los alias `*-subtle` del kit (`bg-success-subtle`, `bg-danger-subtle`, `bg-brand-subtle`…) apuntan a `muted`: la pastilla queda neutra y conserva el color del texto. Es transitorio, hasta que `Badge` pase a punto + texto (Fase 3 del tema).
- `brand` del kit era su acento: sus alias quedan en `bg-brand-subtle` = `muted` y `text-brand-text` = `link`. La utilidad sin sufijo (`bg-brand`, `text-brand`) era la crema del logotipo provisional: apunta a Cascarón y se retira en la Fase 2 de marca, cuando el logotipo sea archivo.
- `success` sin sufijo es texto (la especificación); para puntos, barras y franjas se usa `success-dot`.
- `--destructive` es un color de **texto** (Achiote aclarado en oscuro): nunca `bg-destructive` con texto encima.
- Sobre Yema, siempre Tinta: `primary-foreground` es Tinta en los dos temas.

### 3.7 Radios

| Token | Valor | Uso |
| --- | --- | --- |
| `--radius` | 10 px | Base de la escala |
| `rounded-sm` | 6 px | Badges, chips, kbd |
| `rounded-md` | 8 px | Inputs, botones, menús, avatares cuadrados |
| `rounded-lg` | 10 px | Tablas, paneles, filas de lista, ítems de navegación |
| `rounded-xl` | 14 px | Modales, drawers, marco de la vista (`SidebarInset`), tarjeta de cuenta |
| `rounded-2xl` | 16 px | Tarjetas y KPIs de toda la app |

Se escribe siempre la utilidad, nunca `rounded-[6px]`. `rounded-3xl` ya no se usa.

### 3.8 Sombras

| Token | Claro | Oscuro | Nivel (§5) |
| --- | --- | --- | --- |
| `shadow-xs` | Tailwind | Tailwind | 1 · controles |
| `shadow-sm` | `0 1px 3px rgba(0,0,0,.08)` | `0 1px 2px rgba(0,0,0,.24)` | Pastilla del switch |
| `shadow-md` | `0 4px 12px rgba(0,0,0,.10)` | `0 4px 12px rgba(0,0,0,.32)` | Marco de la vista (`SidebarInset`) hasta la Fase 2 del tema |
| `shadow-lg` | `0 12px 32px rgba(0,0,0,.14)` | `0 12px 32px rgba(0,0,0,.40)` | 4 · overlays |
| `shadow-focus` | contorno 1 px al 25 % + halo 6 px al 20 % del `--ring` | 35 % + 8 px al 26 % | Foco de cualquier control |

Sin sombras internas, sin sombras con tinte, sin sombras decorativas. Tarjetas y KPIs no llevan sombra.

### 3.9 Otros tokens

- `--color-row-hover`: `foreground` al 5 % en claro y al 7 % en oscuro. Utilidad `hover:bg-row-hover`.
- Scrollbar: thumb `foreground` al 16 %, hover 20 %; 10 px con borde transparente, track invisible; oculto en móvil salvo `.scrollbar-soft`.
- Barra lateral: `--sidebar` = `card` (mismo nivel que las tarjetas), `--sidebar-primary` = Yema (con `--sidebar-primary-foreground` Tinta), `--sidebar-accent` = `muted`. El ítem activo lleva fondo `sidebar-accent`, texto en 600 y el icono en `text-link` (tinta neutra). La vista (`SidebarInset`) usa `bg-background` en los dos temas.
- `--ink-filter`: `none` en claro, `invert(1)` en oscuro. Para imágenes de tinta oscura sobre transparente que también se imprimen (la firma de entrega): `[filter:var(--ink-filter)]`.
- Gráficas (`--chart-1…5`): 1 = serie actual (Yema), 2 = comparativo (gris claro), 3 = barras neutras (gris medio), 4 = excepción (Achiote), 5 = resaltado («hoy», en tinta neutra). Si una gráfica separa huevo blanco y rojo, usa `--producto-*` de relleno y su `-borde` de contorno. Los reportes nombran sus series en `components/reports/series.ts` y las resuelven a estos tokens, sin `dark:`: ingresos y ventas = `--chart-1`, egresos = `--chart-3` (par revalidado el 28/10/2026 con el verificador de paletas y la paleta neutra: daltonismo ΔE 17.0 claro · 17.3 oscuro, visión normal ΔE 20.3 · 20.7; croma y banda de luminosidad fallan por diseño, un acento + un gris). La Yema queda a 2.15:1 sobre blanco: la leyenda y la tabla «Detalle por día» son obligatorias.

---

## 4. Tipografía

### 4.1 Escala

| Utilidad | Tamaño / interlínea | Peso típico | Uso |
| --- | --- | --- | --- |
| `text-xs` | 11 / 1.4 | 400 | Metadata, encabezados de tabla, sublines, badges, folios |
| `text-sm` | 13 / 1.5 | 400 · 600 | Cuerpo en listas, labels, títulos de card |
| `text-base` | 14 / 1.5 | 400 | Cuerpo por defecto, labels de formularios grandes |
| `text-lg` | 16 / 1.5 | 600 | Títulos de modal |
| `text-xl` | 18 / 1.4 | 600 · 800 | Heading 3; valor de KPI en celular (Bricolage) |
| `text-2xl` | 22 / 1.3 | 600 | Heading 2 |
| `text-3xl` | 28 / 1.2 | 600 · 800 | Valor de KPI desde `md` (Bricolage), tile de monto |
| `text-4xl` | 36 / 1.1 | 600 | Valor hero |

El H1 de `PageHeader` usa `font-display font-extrabold text-[30px] tracking-tight` y el encabezado de ficha `text-[26px]` con `tracking-tight`. La escala compacta del kit se conserva (decisión del 24/09/2026) aunque las especificaciones suponen la de Tailwind: los tamaños exactos del mockup (12, 13, 16, 22, 30 px) se escriben en su componente con `text-[…px]` en lugar de mover la escala.

### 4.2 Familias

| Uso | Familia | Detalle |
| --- | --- | --- |
| Texto de interfaz | Instrument Sans (`font-sans`) | Todo el texto de la app, también montos y cifras de tablas |
| H1 de página y cifras de KPI | Bricolage Grotesque (`font-display`) | Siempre `font-display font-extrabold` (solo está cargado el 800), en tipo oración y `tracking-tight`. H1: `text-[30px]`, uno por vista, solo en `PageHeader`; KPI: `text-xl md:text-3xl tabular-nums` |
| Voz de la doña | Instrument Serif itálica (`font-voz italic`) | Solo frases cortas: estados vacíos y 404. Nunca párrafos, tablas, formularios, botones ni cifras (no tiene cifras tabulares) |
| Folios y códigos | Instrument Sans | `text-xs tabular-nums text-muted-foreground`. Sin `font-mono` |

`font-mono` (`ui-monospace`) solo existe para los fragmentos de código de la vitrina y para mostrar una contraseña generada, donde importa distinguir `l`, `I`, `1`, `O` y `0`.

### 4.3 Pesos

Instrument Sans trae Regular, SemiBold y Bold; **no se usa 500** (`font-medium` no existe en la app).

- **400** cuerpo y sublines.
- **600** labels, valores, montos, nombres dentro de filas, botones, ítem activo, encabezados de tabla y **títulos** (títulos de card, sección y modal).
- **700** solo si hace falta un nivel más sobre el 600.
- **800** solo en Bricolage (`font-display font-extrabold`): H1 de `PageHeader` y cifras de KPI.

### 4.4 Reglas

- `tabular-nums` en todo número que se alinee con otro (montos, fechas, folios, conteos). Instrument Sans y Bricolage tienen cifras tabulares; Instrument Serif no, por eso nunca lleva números.
- Folios, SKU, CLABE, RFC, placas y coordenadas en Instrument Sans con `tabular-nums`, no en mono.
- Sentence case en todo texto de UI. Sin eyebrows en mayúsculas: la etiqueta pequeña sobre un valor es `text-xs text-text-tertiary` en sentence case. Las únicas mayúsculas son las que la marca ya tiene (etiquetas de grupo del menú, si existen, y el sello «Puesto el»).
- `tracking-tight` (−0.01 em) solo en títulos de 22 px o más.
- Nada de negritas a media frase; para nombrar una entidad se usa `font-semibold`, no `<strong>`.
- Español completo en las tres familias (subset `latin`): ñ, acentos, ü, ¿ y ¡.

---

## 5. Escala de elevación

Cinco niveles. Cada superficie pertenece a uno y no cambia de nivel salvo en hover (sube uno).

| Nivel | Receta | Qué vive ahí |
| --- | --- | --- |
| **0 Plano** | sin sombra. Sobre el gris del panel: `bg-bg-surface rounded-lg`. Sobre el piso de un modal o drawer: `bg-bg-surface border border-border-subtle rounded-lg` | Hero, sub-cards y tile dentro de un panel; StepCard y FormCard dentro de modales y drawers; toolbars, tabs, chips, filas en reposo |
| **1 Control** | `shadow-xs` | Inputs, selects, botones outline y primario. El hover de un control es de fondo, no de sombra |
| **2** | retirado | Existió como `shadow-sm + border-border-card` (02/09/2026). `border-card` queda como alias de `border` |
| **3 Superficie** | `bg-card rounded-2xl` sin borde ni sombra en los dos temas (`DETAIL_CARD_CLASS`) | Todo contenedor de vista: card de tabla, KPI tiles, cards del dashboard, panel derecho, tile de monto |
| **4 Overlay** | `shadow-lg` + `border border-border` | Modales, drawers, menús, barra flotante de acciones |

Reglas:

- Una card no lleva sombra ni la gana en hover. El hover, si existe, es de fondo.
- El contenido de la página no pasa de nivel 3; el 4 es solo para lo que flota sobre ella.
- Tarjetas y KPIs se separan del fondo solo por el tono (`card` sobre `background`), también en oscuro: `#1C1916` sobre `#13100E`. Sin borde de respaldo.
- Cuando una superficie anima su ancho dentro de un envoltorio `overflow-hidden`, la sombra va en el **envoltorio** (la del hijo se recorta).
- Sobre el panel (`bg-muted`) las cards de nivel 0 no llevan borde: el tono ya separa.
- El foco es siempre `shadow-focus` y no se mezcla con sombra de elevación en el mismo estado.

---

## 6. Interacción

### 6.1 Foco

Glow de tinta neutra (`--ring` = `foreground`: `#171717` en claro, `#EDEDED` en oscuro), nunca línea: `focus-visible:border-ring/50 focus-visible:shadow-focus`. Ya está en todas las primitivas; un control custom lo copia. Prohibido `ring-2`, `ring-[3px]`, `ring-brand`, borde Yema al 100 %. Un input sin caja (título grande) lleva `border border-transparent border-b-border-subtle` en reposo y al enfocar muestra la caja completa con glow.

### 6.2 Filas y listas

- Reposo: `border-b border-border-subtle`, opcional zebra `odd:bg-bg-base` en tablas largas.
- Hover: `hover:bg-row-hover` (tinte), `transition-colors duration-150`. Sin halo, sin cambio de sombra.
- Seleccionada: `bg-bg-elevated` + `SelectedStripe` (pill `bg-success-dot` de 3 px en el borde izquierdo, dentro de la primera celda `relative`). Sin halo. La fila seleccionada y el panel comparten `bg-bg-elevated`: se leen como una superficie continua.
- Clicable = `cursor-pointer` explícito en `div`/`tr` (la regla global de `globals.css` solo cubre `button`, roles de Radix, `summary` y `label[for]`).
- Sin bordes verticales; solo divisores horizontales. Montos a la derecha.

### 6.3 Movimiento

| Qué | Receta |
| --- | --- |
| Hover de color o fondo | 150 ms |
| Paneles, anchos, columnas | 300 ms `ease-out`, `transition-[width,opacity,visibility]` |
| Entrada de contenido (tab, lista) | `animate-in fade-in-0 slide-in-from-bottom-1 duration-300 ease-out` |
| Entrada y salida de la ficha en panel (M2) | de lado: `slide-in-from-right-2` + `fade-in` al entrar, 12 px a la derecha + `opacity-0` al salir, con el ancho del contenido congelado |
| Cambio de módulo | La misma entrada, solo el contenido de la vista (`ModuleTransition`). Sidebar y header quietos. No corre al cambiar tab, filtro o ficha del mismo módulo |
| Subrayado de tabs | Indicador absoluto `h-0.5 bg-foreground` que se desplaza con `translateX` + `width` medidos; la última posición se guarda en memoria de módulo para no saltar al remontar |
| Pastilla de SegmentedControl | Se desliza entre segmentos |
| Acordeones | Radix `Collapsible` + `animate-collapsible-down/up`; chevron rota 90°. Nunca `<details>` nativo |
| Cambio de tema | View Transition de 350 ms; `transition-colors` congelado durante el crossfade |
| Reduced motion | `motion-reduce:transition-none` / `motion-reduce:animate-none` en todo lo anterior |

Prohibido: `transform: scale` en hover, bounce, elastic, transiciones mayores a 300 ms.

### 6.4 Carga y vacío

Skeleton (`bg-bg-elevated` animado) para listas y paneles; spinner solo en botones durante una acción. Estado vacío con `EmptyState` (icono en círculo, título, descripción, una acción). Un panel que cambia de selección conserva el contenido anterior durante el re-fetch (`Suspense` con la misma `key`) y solo muestra skeleton con `key` nueva.

---

## 7. Primitivas (`components/ui`)

Las 57 primitivas de shadcn viven copiadas en el repo. Ajustes que las distinguen del registry y que el kit conserva. Las clases `dark:` que trae el registry se quitan al copiar una primitiva: el tema sale solo de los tokens.

| Primitiva | Ajuste |
| --- | --- |
| `Button` | `default` = **Yema con texto Tinta** (`bg-primary text-primary-foreground`), `shadow-xs`, hover `bg-primary-hover`, texto en 600. Variantes: `outline` (borde default, hover `bg-accent`), `ghost`, `destructive` con estilo outline (`bg-card border border-border text-destructive hover:bg-muted`: en oscuro `--destructive` es un color de texto y no admite texto encima), `link` (`text-link`). Tamaños: `xs` 24 px · `sm` 32 px · `default` 36 px · `lg` 40 px · `icon-*`. Con icono: `size-3.5 strokeWidth 1.5` |
| Botón dividido | `SplitActionButton`: segmento principal + `w-px bg-background/30` + chevron que abre el resto de acciones en `DropdownMenu`. Es la forma canónica de la primaria en fichas |
| `Badge` | API `tone` (`success · warning · danger · info · brand · neutral`) → `bg-*-subtle text-*-text`, `rounded-sm px-2 py-0.5 text-xs`. Mientras `*-subtle` = `muted` la pastilla es neutra con texto de color; en la Fase 3 del tema pasa a **punto + texto** (`StatusDot`: punto de 7 px + texto de 13 px), que ya es la forma para estados en tablas y listas |
| `Avatar` | Circular para personas y contactos; `square` (`rounded-md`) para propiedades, unidades, materiales, archivos. Fallback de iniciales `bg-muted text-soft-foreground` (la excepción de iniciales blancas sobre negro se retiró con el tema de La Yema); `tone` explícito opcional con tokens. Con `src` la foto va `object-cover` (nunca se deforma) y, si no carga, regresan las iniciales. A las personas del equipo se les pinta con `UserAvatar` (`components/shared`), que toma su foto de perfil del `UserPhotosProvider` del layout o deja las iniciales. Tamaños 20 · 24 · 32 · 40 |
| `Input`, `Textarea`, `Select` | 36 px (`sm` 32), `bg-bg-surface border-border-default rounded-md px-3 shadow-xs`; placeholder `text-text-disabled`; foco §6.1. Dentro de StepCard van recesados `bg-bg-base`. Sin flechas en `type=number` |
| `DatePicker` | Toda fecha de un formulario; nunca `<input type="date">` (el nativo cambia con el navegador y no toma los tokens). Disparador con el cuerpo de `Input` (icono de calendario `text-muted-foreground`, fecha `dd/MM/yyyy` en `tabular-nums`, placeholder `text-text-disabled`, glow también mientras está abierto) que abre `Calendar` en español en un `Popover`, con pie «Hoy» (si hoy es elegible por `min` / `max`) y «Quitar fecha» con `clearable`. Emite `YYYY-MM-DD`; con react-hook-form va en `Controller` pasando `field.ref` y `onBlur` |
| Combobox (`PickerPopover`, `components/shared`) | Campo que abre una lista con buscador (cmdk): cliente y producto de la captura, cliente del portal, `FilterCombobox` y la vitrina. En escritorio es un `Popover` anclado al campo (`align="start"`, ancho del campo). **Por debajo de `md` es una hoja propia** (Alex 11/11/2026): con el teclado arriba un popover no tenía dónde abrirse, Radix lo volteaba encima del campo con el buscador fuera de la pantalla y la lista brincaba al bajar el teclado. La hoja va `top-2` hasta el borde de abajo, `bg-popover` (es la misma lista de escritorio), título y «Cerrar» arriba, buscador de 44 px y la lista con su propio scroll y opciones de 44 px; no sube el teclado al abrir y, con el teclado arriba, se encoge hasta él sin moverse de su lugar (`useVisualViewport`, `hooks/use-visual-viewport.ts`) y deja 56 px de aire al final de la lista. El consumidor pasa `trigger`, `title` y el `Command` de siempre |
| `Label` | `text-sm font-semibold text-text-primary` en formularios de página y drawer; `text-xs text-text-secondary` en el `Field` de StepCard (modales). Requerido: asterisco `text-brand-text`. Error `text-danger-text text-sm`; hint `text-text-tertiary` |
| `Card` | `rounded-2xl`, sin borde ni sombra. Se usa en Configuración y formularios; en vistas se prefiere `DetailCard` |
| `Table` | Encabezado `text-xs text-text-tertiary` sin fondo, `h-9`; filas §6.2; pie con conteo |
| `ImageField` (+ `useImageField`) | Campo de foto de un formulario (producto, presentación): miniatura `rounded-2xl` (`size-32` o `size-20`), «Elegir foto» / «Cambiar» y «Quitar», error debajo. Reduce la imagen en el navegador (`compressImage`, ~200 KB) para caber en el límite de 1 MB de las Server Actions y la deja en el FormData con `appendTo`; la acción la sube al bucket y en la base solo se guarda la RUTA |
| `ImageCircle` | Miniatura de 32 px en el lugar del `IconCircle` de una fila: con foto se ve la foto recortada, sin ella el icono de siempre, así la columna no cambia de forma |
| `TableToolbar` | Encabezado de la tabla, DENTRO de la tarjeta y arriba del encabezado de columnas (§`02-moldes` M1): título + única primaria, buscador recesado con `Kbd` F (y botón de borrar al escribir), periodo en `controls`, «Filtros» en `Popover` con el conteo de los aplicados, chips de lo aplicado, selector de vistas (`SegmentedControl variant="glass"`) y línea de ayuda. Todo opcional; los filtros se pasan como hijos y el bloque los acomoda en vertical. `viewsClassName` esconde el renglón del selector donde no aplica (`lg:hidden` en el «Lista \| Mapa» de Entregas, que en escritorio muestra los dos a la vez) |
| `Tabs` | Variante `line`: `border-b border-border-subtle`, trigger `px-3 py-2 text-text-secondary`, activo `text-text-primary` con subrayado `bg-foreground` deslizante. Variante `default` (píldoras sobre `bg-muted`) solo dentro de formularios |
| `SegmentedControl` | `glass` (riel `bg-muted` en cápsula y pastilla `.liquid-glass-thumb`) para todo selector de vista o cola de una lista, dentro del `TableToolbar` (Alex 27/09/2026); `switch` (riel `bg-muted`, pastilla `bg-background shadow-sm ring-border`) para un selector de vista que no es de una lista; `tint` (pastilla neutra `bg-card ring-border` con el texto en el tono) solo para opciones dentro de un formulario. `value={null}` = sin selección |
| `Sheet` / `Drawer` | Card flotante: `inset-y-2 right-2 w-[calc(100%-1rem)] rounded-xl border shadow-lg overflow-hidden`, animación `slide-in-from-right-[calc(100%+0.5rem)]`. El consumidor solo pasa `sm:max-w-*` (`md` formularios · `xl` fichas · `2xl` resúmenes); nunca `w-full`. Scroll dentro del body con header y footer fijos |
| `Dialog` | No se usa crudo: todo modal pasa por `NajaModal` (§ `02-moldes` M8) o `ConfirmDeleteModal` (M9). Overlay `bg-black/50` sin blur |
| `DropdownMenu`, `Popover`, `Tooltip`, `HoverCard` | Nivel 4, `bg-popover`, `rounded-md`, entrada de `tw-animate-css` |
| `Kbd` | Chip `rounded-sm` para atajos (`F` en buscadores), en Instrument Sans 600 |
| `Sidebar` | Variante `inset`: 16 rem expandido, 3 rem en icono, 18 rem en móvil; fondo `bg-sidebar` (= `card`); la vista (`SidebarInset`) lleva `m-2 rounded-xl shadow-md z-20` y `bg-background` en los dos temas. Ítem activo: `bg-sidebar-accent`, texto en 600 e icono en `text-link`. La Fase 2 del tema rehace el shell (264 px, `border-r`) |
| `Sonner` | Tema de `resolvedTheme`; mensajes en español |
| `Checkbox`, `Switch`, `RadioGroup`, `Slider`, `Calendar` | Marcado y seleccionado en **tinta** (`bg-foreground text-background`), no en Yema: el relleno Yema es solo del botón primario; el menú activo, los enlaces y el foco también van en tinta (`--link`, `--ring`) y la serie actual en Yema (`--chart-1`) |
| `Progress` (`h-1.5`) | Relleno neutro `bg-chart-3` por defecto sobre pista `bg-muted`; `bg-chart-1` cuando la barra es la serie actual (progreso de ruta) y `bg-destructive-dot` bajo umbral |
| `Skeleton`, `Empty`, `Spinner` | Sin cambios de estilo |

---

## 8. Layout

- **Marco**: sidebar inset a la izquierda + vista con `m-2 rounded-xl shadow-md`. Sin topbar global: las acciones viven junto al contenido.
- **Encabezado de la vista (liquid glass, Alex 24/09/2026; solo escritorio desde el 27/09/2026)**: la marca Doña Huevos prohíbe el glassmorphism, pero Alex conservó las cuatro superficies de vidrio de esta sección el 16/10/2026 (son neutras: no compiten con la Yema). Cápsula flotante `sticky` dentro del contenedor de scroll de la vista (`[data-view-scroller]` en `app/(dashboard)/layout.tsx`), `h-12 rounded-full`, a 8 px del borde; el contenido pasa por detrás. El vidrio es CSS con el mismo look que el shader de `@ybouane/liquidglass`: clase `.liquid-glass` en `globals.css` (orilla con `--glass-rim` / `--glass-rim-soft`, sombra `--glass-shadow`) y, en Chromium, `components/shell/LiquidGlassRefraction` (`data-refract`): vidrio transparente, `blur(3px)`, después un filtro SVG que reproduce el modelo del shader (bisel de media circunferencia de 20 px, lente biconvexa IOR 1.5, acercamiento leve al centro y aberración cromática por canal) y `brightness(1.06)`. Lo pinta el navegador sobre lo que ya está en pantalla: sin costo al hacer scroll y también en celular. En Safari y Firefox no hay refracción: el vidrio lleva tinte `--glass-bg` y `blur(10px)` para que se lea. Con `prefers-reduced-transparency` queda sólido. Es la superficie de vidrio de la vista; la otra es la **pastilla activa del selector de vistas de una lista** (nació en las colas de Pedidos, Alex 25/09/2026, y el 27/09/2026 pasó a todas las listas junto con el `TableToolbar`): `SegmentedControl variant="glass"`, riel `bg-muted` en cápsula sin vidrio y pastilla `.liquid-glass-thumb` ENCIMA de las etiquetas (deja pasar los clics): aclara con brillo (`--glass-thumb-brightness`, sin desenfoque) y en Chromium refracta con su propio filtro (`LiquidGlassRefraction` acepta `filterId`, `bevel`, `refraction`, `dispersion` y `verticalScale`; la gota usa bisel 9, refracción 0.55, dispersión 0.015 y 0.15 en vertical para no copiar las letras arriba y abajo). En reposo la etiqueta activa se lee nítida; al deslizarse (500 ms) los extremos de la gota doblan las letras que cruza. **Cuando los segmentos no caben** (Alex 28/09/2026) el selector de vista cae a lista desplegable —`switch` y `glass` sí, `tint` no, que son opciones de formulario y deben verse todas—: la decisión se mide contra el ancho disponible con un fantasma de 0×0 siempre montado, no contra un breakpoint, así depende del largo real de las etiquetas, que cambia con los conteos. Antes la mitad de las colas quedaba detrás de un scroll horizontal que nadie veía. Con `prefers-reduced-transparency` la gota queda sólida y debajo de las etiquetas. La tercera, desde el 27/09/2026, es la **barra inferior de celular** (`MobileTabBar`, abajo en esta sección): mismo `.liquid-glass` y mismo filtro con `filterId` propio (`liquid-glass-tabbar`). La cuarta, del mismo día, es el **toolbar de la ficha en panel** (`DetailPanelFrame`, `02-moldes` M3): barra `h-12` sticky dentro del cuerpo de la ficha, con el radio de las cards (`rounded-2xl`) y su `filterId` por instancia (`useId`); sustituyó al degradado sólido que llevaba antes, y el degradado del pie se borró: el contenido de la ficha llega hasta el borde de abajo. Por debajo de `md` el encabezado NO se renderiza (`hidden md:flex`, Alex 27/09/2026): sus tres funciones ya están abajo —el menú lateral en «Más» y la búsqueda en la hoja del «+»— y la vista empieza pegada arriba. Se pierde la migaja en celular: el módulo lo dicen la ranura activa de la barra y el título del `TableToolbar`. Se descartó `@ybouane/liquidglass` (copiaba el DOM con html-to-image: ~0.7 s por captura).
- **`PageContainer`** envuelve toda página del dashboard: `mx-auto w-full max-w-[1700px] space-y-6 p-4 md:p-8` (16 px de gutter en celular, el mínimo del kit; 32 en escritorio). Con `flex h-full min-h-0 flex-col` cuando el scroll debe vivir dentro de la lista y del panel.
- **Apertura de página** (`02-moldes` M0): los módulos operativos abren con su toolbar o sus tabs, sin título. `PageHeader` (migaja + título + descripción) queda para Configuración y páginas de detalle.
- **Barra inferior de celular (`components/shell/MobileTabBar`, Alex 27/09/2026)**: por debajo de `md` la navegación baja al pulgar. Cápsula flotante `fixed inset-x-2 h-16 rounded-full`, gemela del encabezado, a 8 px del borde más `env(safe-area-inset-bottom)`. **Capas**: la barra va en `z-30`, por debajo de la ficha de pantalla completa de M2 (`z-40`), que le pasa por encima al deslizarse, y las dos por debajo de modales y drawers (`z-50`); el contenido pasa por detrás y el scroller reserva su alto (`pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0`). Ranuras: los tres primeros destinos que el rol ve (`flatNavItems`), el **«+»** al centro y «Más», que abre el menú lateral (`setOpenMobile`). El «+» es la ÚNICA primaria (Yema) de la pantalla en celular; la ranura activa va en `text-link` y la única puerta que queda sin encabezado: abre una hoja (`Sheet side="bottom"`) que es **buscar y crear**. Arriba el buscador global —el mismo motor del ⌘K de escritorio, `components/shell/GlobalSearch` (`useGlobalSearch` + `GlobalSearchGroups`), que `CommandPalette` y la hoja comparten— y debajo, mientras no haya texto, las acciones de crear del rol (`quickActionsFor`, en `lib/navigation.ts`) con la del módulo en pantalla primero; al escribir, los resultados toman su lugar. Las listas esconden su primaria (`TableToolbar actionInBar`) y el Inicio su fila de accesos rápidos (`hidden md:flex`). Sin nada que buscar ni que crear —el rol Repartidor— no se pinta el «+». La hoja abre a la medida de lo que ofrece y crece a `min-h-[70svh]` al tocar el buscador (`transition-[min-height]`), porque el teclado del teléfono no empuja una hoja `fixed` en iOS: la tapa; y no roba el foco al abrir (`onOpenAutoFocus` prevenido), para que ir a registrar algo no levante el teclado. Va FUERA de `ModuleTransition`: su `slide-in-from-bottom-1` crea contexto de transformación y el `fixed` dejaría de anclarse al viewport. Una vista que ya manda en el borde de abajo llama a `useClaimMobileBar(activo)` y la barra **se desvanece** (`transition-opacity` 300 ms, `pointer-events-none` e `inert` mientras está apagada) en lugar de desmontarse: quitarla del árbol la hacía aparecer y desaparecer de golpe y rehacía el filtro de refracción cada vez (Alex 28/09/2026). La reclaman Mi ruta y la ficha de pantalla completa de M2; los formularios M7 viven en `app/(focused)`, que no la monta.
- **Teclado del teléfono (Alex 11/11/2026)**: en el dashboard y en las rutas enfocadas el documento no se desplaza (el scroll vive en un contenedor de alto fijo, `h-svh`). Para mostrar un campo encima del teclado Safari de iOS corre la página entera y a veces no la regresa al bajarlo (iOS 26 lo hace seguido): la barra de arriba salía de la pantalla y abajo quedaba un hueco gris del alto del teclado, con la vista cortada. `components/shell/KeyboardScrollReset`, montado en esos dos layouts, regresa la ventana a cero cuando ya no hay un campo de texto enfocado (al soltar el foco, al cambiar el área visible y si algo vuelve a correrla), nunca con zoom del usuario. No se monta donde el documento sí se desplaza (la cotización pública, el acceso).
- **Rutas enfocadas** (`app/(focused)`): flujos de alta a pantalla completa sin sidebar, topbar propio de 48 px, contenido `max-w-[960px]`.
- **Grid** opcional de 12 columnas y `gap-4` para dashboards; un tile que no llena su tamaño se reduce, no se infla.
- **Responsive**: gutter mínimo 16 px; lista y panel se alternan en móvil con regreso explícito; tablas se comprimen a las columnas esenciales antes de scrollear. Área táctil mínima 44 px en celular; toda barra pegada al borde inferior suma `env(safe-area-inset-bottom)`.

---

## 9. Iconos y avatares

- Solo lucide-react, `strokeWidth 1.5` (2 en iconos de 16 px dentro de círculos). Tamaños: 14 inline, 16 default, 20 en botones grandes, 24 decorativo máximo.
- Icono con círculo (`IconCircle`): `size-8 rounded-full bg-*-subtle text-*-text` (círculo neutro mientras `*-subtle` = `muted`); identifica el tipo de fila y se repite en la ficha.
- Avatares: §7. Color por hash de nombre **eliminado**; la identidad la da la foto de perfil o, sin ella, la inicial, no el color. La foto de perfil se recorta en cuadrado al centro y se reduce a 512 px en el navegador; su campo (`ImageField round`) ya se ve circular.
- Nunca emojis decorativos.

---

## 10. Formato de datos

- Moneda y fechas siempre por `lib/i18n/formatters` (`formatCurrency`, `formatCurrencyCompact`, `formatDate` dd/MM/yyyy, `formatDateTime`, `formatMonthYear`, `formatBytes`). Nunca `toLocaleString` ad hoc.
- **Color por signo** en flujos: `+` en `success-text`, `−` en `danger-text`, sin signo en primario. **Regla del libro** en tablas de movimientos: solo las salidas en Achiote, las entradas en tinta.
- **Saldos y balances** son estados: Achiote solo si negativo, primario si positivo. Pendientes (por cobrar, por pagar) en primario sin signo.
- Fechas relativas deterministas ("hoy", "ayer", "hace 3 días") solo en actividad reciente; en tablas, fecha completa.
- Periodos en filtros: mes como primario, trimestre / año / histórico como cerrados (`MonthPicker`). Nunca un rango libre como cara principal de una vista financiera.
- Todo número mostrado se redondea antes de renderizar.
- Moneda del mockup: `$48,720` (`es-MX`, MXN, sin decimales en KPIs); fechas largas con la primera letra en mayúscula («Jueves 24 de septiembre, 2026»). Los formatos nuevos se agregan a `lib/i18n/formatters`.

---

## 11. Reglas absolutas

1. Nunca blanco puro para texto; nunca literales de color de Tailwind ni hex en componentes; nunca clases `dark:` (el tema cambia solo por variables CSS).
2. Nunca gradientes, glassmorphism, neumorphism, glow ni neon. Excepciones sancionadas y encapsuladas: el glow de foco, el encabezado de la vista con liquid glass (`.liquid-glass`, pedido por Alex el 24/09/2026 aunque la especificación del tema prohíbe glass), la pastilla activa del selector de vistas de una lista (`.liquid-glass-thumb`, Alex 25/09/2026 en Pedidos y 27/09/2026 en todas), la barra inferior de celular y el toolbar del panel de ficha (`DetailPanelFrame`). La marca Doña Huevos también prohíbe el glassmorphism; Alex las conservó el 16/10/2026.
3. Nunca `backdrop-blur` / `backdrop-filter` fuera de `panelChrome.ts` y `.liquid-glass`.
4. Nunca bordes redondeados en un solo lado ni `border-l` como divisor de panel.
5. Nunca Title Case ni MAYÚSCULAS en texto de UI.
6. Nunca emojis decorativos ni un segundo sistema de iconos.
7. Pesos según §4.3: Instrument Sans en 400 / 600 (700 solo si hace falta un nivel más), Bricolage solo en 800; nunca 500.
8. Una sola acción primaria visible por pantalla, y es Yema con texto Tinta. Es el único relleno Yema de la pantalla.
9. Pastoreo y Achiote solo como texto, puntos pequeños o el huevo del código de producto; `destructive-soft` solo en avisos; estados como punto + texto. Sobre Yema, siempre Tinta; nunca Yema como texto ni icono sobre fondo claro.
10. Ocultar el botón que un rol no puede usar; nunca `disabled` sin alternativa. Si hay alternativa, mostrarla ("Solicitar corrección").
11. Skeleton sobre spinner para listas.
12. Tablas sin bordes verticales; montos a la derecha con `tabular-nums`.
13. Hover de fila = tinte; halo solo en la seleccionada.
14. Acordeones siempre animados; nunca `<details>`.
15. Cards de vista en nivel 3; dentro de paneles y modales en nivel 0. Nada en nivel 2.
16. Modales sobre `NajaModal` con el lenguaje Vercel; destructivos sobre `AlertDialog`. Nunca `Dialog` crudo.
17. Placeholders en `text-text-disabled`.
18. Campos compuestos (dirección, datos bancarios, documento) van en inputs separados, nunca en un textarea "todo junto".
19. Toda página dentro de `PageContainer`.
20. Fechas y moneda por los formatters; periodos cerrados en filtros financieros.
21. Datos sensibles con visibilidad progresiva (colapsados, fuera de listas y exportaciones), no con restricción visual improvisada.
22. Neutros sin tinte: nada de crema, beige ni café en fondos, bordes, iconos o texto (Alex, 28/10/2026). Un gris nuevo lleva R = G = B.
23. En celular nada con buscador se abre como popover: todo combobox va en `PickerPopover`, que por debajo de `md` es una hoja arriba del teclado (Alex, 11/11/2026).

---

## 12. Estado en el kit

Todo lo anterior está aplicado en este repositorio. Ajustes hechos al extraer el kit desde NAJA (16/09/2026):

- Variables intermedias renombradas de `--sb-*` a `--ds-*`; `--primary` = `foreground`; `--sidebar-ring` = `--ring`; token nuevo `--ds-row-hover` / `bg-row-hover`.
- `Card` en `rounded-lg` y nivel 3; `Table` con `hover:bg-row-hover`; `Tabs line` con subrayado `foreground`; `SegmentedControl` con `switch` por defecto y `glass` en los selectores de vista de las listas; `Avatar` con tonos por token; foco `shadow-focus` también en el sidebar.
- `FormCard` sin sombra (nivel 0). Retirados `KpiCard`, `DataTable`, `EntityFormModal` y la clase `.details-animate`.
- Sin dependencias de datos: el shell trae un usuario ficticio y las páginas de `/demo` usan datos locales.

Tema de La Yema, Fase 1 (24/09/2026): paleta cálida con primaria azul, alias `--ds-*`, Fraunces, radios de la especificación, tarjetas `rounded-2xl` sin borde en los dos temas, `Button` `default` / `destructive` / `link` ajustados, controles marcados en tinta, avatar sin excepción de negro, pastillas `*-subtle` neutras y cero clases `dark:` en el código. Pendiente en las fases 2–4: shell (barra lateral de 264 px, tarjeta de usuario con Claro / Oscuro / Sistema), `KpiCard`, `SectionCard`, `StatusDot`, barras y la gráfica semanal, e Inicio.

Marca Doña Huevos, Fase 1 (16/10/2026): paleta oficial del manual (`--dh-*`) con sus derivados en los mismos nombres de token, primaria Yema con texto Tinta, enlaces y foco en Yema profunda, Pastoreo y Achiote como estados, tokens del código de producto, Instrument Sans / Bricolage Grotesque / Instrument Serif en lugar de Geist, Geist Mono y Fraunces, `font-medium` → `font-semibold` en toda la app, folios sin mono, H1 de `PageHeader` y cifras de KPI en Bricolage, `StatusPill` con fondo neutro y bloque claro también en `.light`. Pendiente en las fases 2–4 de marca: logotipo, favicon e íconos, metadatos y manifest; código de producto, estados vacíos, renombre visible, voz, PDF, correo y WhatsApp.

Interfaz en blanco y grises (28/10/2026, decisión de Alex): grises sin tinte en superficies, bordes, texto e iconos en lugar de Cascarón, Tinta y Café; enlaces, ícono activo y foco en tinta neutra (los enlaces sin icono, subrayados); la Yema solo en el botón primario, la serie actual y «en ruta»; avisos rederivados sobre blanco y la tarjeta; par de series de Reportes revalidado.

## 13. Test mental antes de aprobar un componente

- [ ] ¿Está en un nivel de la escala de elevación y solo en uno?
- [ ] ¿Todos los colores salen de tokens? ¿Se ve bien en oscuro sin ninguna clase `dark:`? ¿Los neutros son grises sin tinte?
- [ ] ¿La jerarquía lleva el ojo al dato más importante primero?
- [ ] ¿Hay una sola primaria y es Yema con texto Tinta? ¿Es el único relleno Yema?
- [ ] ¿Pastoreo y Achiote solo como texto o punto? ¿Tarjetas sin borde ni sombra?
- [ ] ¿Los montos están formateados, alineados a la derecha y en `tabular-nums`?
- [ ] ¿Sentence case, pesos 400/600 (Bricolage 800), placeholders en `disabled`?
- [ ] ¿Foco con glow, hover de 150 ms, sin halo en filas?
- [ ] ¿Funciona 50 % más estrecho y en móvil?
- [ ] ¿Se parece al molde de `02-moldes.md` que le corresponde, o hay una razón escrita para no hacerlo?
