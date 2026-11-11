# Moldes de pantalla

> Versión 2.0 · 16/09/2026 · copia del kit. Complementa `01-sistema.md`.
> Un molde = una receta completa de pantalla o de pieza grande: anatomía, componentes que la arman, estado en la URL y referencia viva en este repositorio (`/demo/*` dentro del shell y `/design-system`). Antes de construir una vista, elegir el molde y copiarlo; desviarse requiere una razón escrita.
> Capturas claro/oscuro en `docs/capturas/`.

| # | Molde | Cuándo | Referencia viva |
| --- | --- | --- | --- |
| M0 | Anatomía de página y tabs de módulo | Toda página del dashboard | `/demo/ficha`, showcase › Moldes |
| M1 | Lista plana | Índice de una entidad sin ficha en panel | `/demo/lista`, showcase › Moldes |
| M2 | Lista + ficha en panel | Índice donde seleccionar abre la ficha sin salir | `/demo/lista?ver=…` |
| M3 | Ficha en panel | Detalle de un registro o transacción | `/demo/lista?ver=…` |
| M4 | Ficha en página | Detalle de una entidad raíz con varios tabs | `/demo/ficha` |
| M5 | Cockpit / dashboard | Resumen de un módulo o de la empresa | `/demo` |
| M6 | Alta en drawer | Crear sin salir de la lista o de la ficha | `/demo/lista` › «Nueva orden» |
| M7 | Alta en página enfocada | Alta larga por pasos | `/nuevo` |
| M8 | Modal de formulario | Captura corta o cierre de un flujo | showcase › Modales, `/demo/configuracion` |
| M9 | Modal destructivo | Borrar, cancelar, rescindir | `ConfirmDeleteModal` (showcase › Modales) |
| M10 | Página de configuración | Catálogos y ajustes | `/demo/configuracion` |
| M11 | Estados | Vacío, cargando, error, concurrencia | showcase › Estados |
| M12 | Filtros de periodo | Toda vista financiera | `MonthPicker` (showcase › Formularios) |

---

## M0 · Anatomía de página y tabs de módulo

```
PageContainer (max-w 1700, p-4 md:p-8, space-y-6)
├── Tabs del módulo (variante line)                       ← sin título de página
└── Contenido (entra con fade-in + slide-in-from-bottom-1)
    └── Card de la lista, que abre con su encabezado (M1 · TableToolbar)
```

- **Sin `PageHeader`** en módulos operativos: el sidebar ya nombra el módulo y la primera fila útil son los tabs o el encabezado de la tabla. `PageHeader` (migaja + título + descripción) se reserva a Configuración y a páginas de detalle.
- **Tabs de módulo** (`Tabs variant="line"`): fila `border-b border-border-subtle`, triggers `px-3 py-2 text-sm`, activo en `text-text-primary` con subrayado `h-0.5 bg-foreground` que se desliza (`translateX` + `width` medidos, 300 ms; la última posición vive en memoria de módulo para que no salte al remontar). Contenido del tab con `animate-in fade-in-0 slide-in-from-bottom-1 duration-300`. Cada tab es `?tab=` en la URL. Tope: **siete** tabs; lo nuevo entra como card o como vista de un `SegmentedControl` dentro de un tab. Con `hideSingleTab`, un rol que solo ve una pestaña no recibe la fila (el Repartidor en Entregas, que solo tiene «Mi ruta»).
- **Acción global del módulo** («+ Registrar ⌄», «Nuevo pedido») arriba a la derecha del encabezado de la tabla (junto al título), Yema, única.
- **En celular** (por debajo de `md`) no hay encabezado de vista: la página empieza pegada arriba y toda la navegación vive en la barra inferior. La primaria baja al pulgar: la acción del encabezado se esconde y su lugar lo toma el **«+» de `MobileTabBar`** (`docs/01-sistema.md` §8), que abre la hoja de acciones con la del módulo en pantalla encabezando la lista. Así sigue habiendo un solo relleno Yema. Una vista que pone su propia barra fija abajo (Mi ruta, los M7) llama a `useClaimMobileBar()` y la de navegación se retira.
- El scroll vive en la página salvo en M2, donde vive dentro de la lista y del panel (`PageContainer className="flex h-full min-h-0 flex-col"`). En celular la ficha de M2 sale a pantalla completa y su scroll es el de la pantalla (pedido de Alex, 27/09/2026).

## M1 · Lista plana (estilo deployments)

```
Card nivel 3
  ├── Encabezado de la tabla (TableToolbar), dentro de la tarjeta
  │     Pedidos                                                    [+ Nuevo pedido]
  │     [🔍 Buscar…            F] [‹ septiembre 2026 ›] [Filtros 2 ▾]
  │     (Cliente: Abarrotes Ruiz ×) (Zona: Centro ×)
  │     ((Abiertos · 12)) Por confirmar · 3   Por entregar · 4   …      ← vidrio
  │     Lo que falta por hacer: cotizado, por entregar o por cobrar.
  ├── Encabezado de columnas  text-xs text-text-tertiary h-9, sin fondo
  ├── Filas       min-h-16 (o h-10 fijo en listas cortas), zebra, hover tinte, cursor-pointer
  └── Pie         conteo · totales · «Cargar anteriores»
```

- **Encabezado de la tabla** (`TableToolbar`, Alex 27/09/2026; nació en Pedidos y hoy lo usan todas las listas): `border-b border-border-subtle space-y-4 p-4` como primer hijo de la tarjeta. En orden: (1) título del módulo (`h2 text-base font-semibold`) y la única primaria (Yema) a la derecha —sin título cuando la pantalla ya lo dice en su `PageHeader`—; (2) buscador `Input` recesado (`bg-recessed h-9 rounded-lg border-transparent`) con `Search` a la izquierda y `Kbd` `F` a la derecha (atajo real; con texto escrito la tecla cede su lugar al botón de borrar), el periodo (`MonthPicker` / `DateRangePicker` con `className="h-9"`) y **«Filtros»** (`outline h-9 rounded-lg` con `SlidersHorizontal` y el conteo de los aplicados) que abre un `Popover` de 320 px con un `FilterSelect` / `FilterCombobox` por dimensión, en vertical; (3) chips de los filtros aplicados, que se quitan al tocarlos; (4) selector de vistas o colas (`SegmentedControl variant="glass"`, con conteos); (5) línea de ayuda `text-xs text-text-tertiary` de la vista activa. **En celular** (Alex 28/09/2026) el orden cambia: el buscador toma el renglón entero, el periodo el suyo, y el selector de vistas comparte el último con «Filtros» —el selector a la izquierda con `grow basis-0`, «Filtros» anclado a la derecha con `ml-auto`—; si al selector no le alcanza lo que le queda, cae él solo a lista desplegable. Desde `sm` todo vuelve a como estaba: «Filtros» en la fila del buscador y el selector en su propio renglón completo. Todo es opcional y los filtros viven en la URL. Ningún módulo repite estas clases: se pasa contenido al `TableToolbar`.
- **Card**: `DETAIL_CARD_CLASS` (nivel 3). Encabezado `TABLE_HEAD_CLASS` (grid con las mismas columnas que la fila). Fila `tableRowClass(selected, zebra)`: grid, `px-4`, `border-b border-border-subtle`, `hover:bg-row-hover`, zebra `bg-bg-base`. Pie `TableFooter`.
- **Columna principal** con avatar o `IconCircle` + nombre `font-semibold` + subline `text-xs text-text-tertiary` (tipo · «Creado el dd/MM/yyyy por Nombre»). Estado como punto + texto (`text-*-text`), no como badge, cuando hay una columna de estado. Montos a la derecha `tabular-nums`. Folios en `font-mono text-xs`.
- **Altura fija** de la celda principal (`h-10`) y del encabezado (`h-5`) cuando la tabla se comprime en M2, para que no brinque.
- Vista de tarjetas o Kanban como alternativa: un segmento más del mismo selector de vistas del encabezado.

## M2 · Lista + ficha en panel (`HybridSplit`)

```
<HybridSplit open={!!ver} panelKey={ver} wide?
  list={  card nivel 3 con la tabla de M1 (se comprime a 3–4 columnas al abrir) }
  panel={ <DetailPanelFrame …> (M3) } />
```

- **Dos cards independientes** separadas por `gap-4`: la lista y el panel (`rounded-2xl`, sin borde ni sombra, fondo sólido `bg-bg-overlay` = `muted`, el mismo tono de la fila seleccionada). Ningún contenedor común con borde.
- **Anchos**: lista `calc(100cqw − 396px)` (xl: −436) y panel `380px` (xl: `420px`); con `wide` la lista se comprime a `clamp(300px, 36cqw, 420px)` y el panel toma el resto (fichas grandes). Transición de 300 ms en `width`, `opacity`, `visibility`; el panel entra desde 12 px a la derecha y sale igual, de lado y desvaneciéndose. El contenido de la ficha lleva su ancho fijo (380/420 px, o en `wide` el que deja la lista, calculado contra el `@container`): nunca se recompone mientras el panel se encoge, así que la ficha no crece hacia abajo al cerrar. `lg:sticky top-4` para que la ficha acompañe el scroll de la lista.
- **Identidad**: `panelKey` remonta la entrada (`fade-in slide-in-from-right-2`, de lado como el panel) al cambiar de selección; el último detalle se retiene durante la salida.
- **Estado en la URL**: `?ver=<id>`. Dos variantes: (a) selección en cliente con `useShallowSearchParam('ver')` (pushState, sin navegación) cuando la ficha se arma con datos ya cargados; (b) server-driven, `page.tsx` valida el id y renderiza la ficha en `<Suspense key={id} fallback={<DetailSkeleton/>}>` cuando la ficha necesita queries propias. `/módulo/[id]` redirige a `?ver=`.
- **Fila seleccionada**: `bg-bg-elevated` + `SelectedStripe`, sin sombra. Con el panel abierto la tabla oculta columnas secundarias y conserva la principal + monto.
- **Cerrar**: chevron `›` en la toolbar del panel (`PanelCloseControl`); en móvil «← Volver». Sin cierre por clic fuera. En móvil lista y panel se alternan.
- **En celular** (por debajo de `lg`) la ficha **es la pantalla**: el envoltorio del panel pasa a `fixed inset-0 z-40` con `shadow-lg` —la sombra de overlay del kit, para que se lea por encima de la lista mientras se desliza— y entra y sale deslizándose por la derecha (`translate-x-full` ↔ `translate-x-0`, 300 ms). **`translate` tiene que estar en la lista de `transition-property`**: en Tailwind v4 los utilitarios `translate-x-*` escriben la propiedad `translate`, no `transform`, así que una transición que solo nombraba `transform` no animaba nada y el panel saltaba en un cuadro (Alex 28/09/2026); por lo mismo el arrastre escribe `translate` y no `transform`, o al soltar se sumaban las dos y brincaba. La lista se queda montada detrás (ya no `hidden`: así conserva su posición de scroll y se ve durante el deslizamiento) con `inert` mientras la ficha está abierta. La barra inferior se retira (`useClaimMobileBar(open)`): la ficha manda en toda la pantalla y su primaria vuelve a ser el único relleno Yema. Se sale de tres maneras: «Volver», el botón atrás del navegador (la ficha vive en `?ver=`) y **arrastrándola con el dedo hacia la derecha** (`useSwipeToDismiss`: `touch-action: pan-y` deja el scroll vertical al navegador, el eje se decide en los primeros 8 px y con la duda gana el scroll; cierra al pasar el 30 % del ancho o con un empujón corto y rápido). Pedido de Alex, 27/09/2026.
- Los tabs del módulo con el panel abierto cambian la lista (`?tab=`) sin perder `?ver=` si la selección sigue siendo válida.
- **No hay** riel de avatares ni modo teatro: si una ficha no cabe en 420 px, usa `wide`; si tampoco, es una entidad raíz y va en página (M4).

## M3 · Ficha en panel (`DetailPanelFrame`)

```
DetailPanelFrame onClose actions={<SplitActionButton primary menu/>}
├── cápsula de liquid glass sticky: ‹cerrar                   [Acción | ⌄]
├── PanelHero (nivel 0 sobre el gris)
│   ├── PanelHeroHead lead={IconCircle | Avatar} title subtitle badges
│   ├── PanelTile label value sub     ← monto text-3xl font-semibold tabular-nums, shadow-md
│   ├── rejilla de PanelField (2 col desde @xs, 3 desde @3xl)
│   └── PanelFoot: «Registrado por {avatar} Nombre · fecha»
├── PanelSubCard title action …  (Relación · Comprobante · Notas · Historial)
└── (abajo no hay nada: el contenido llega al borde)
```

- **Toolbar**: cápsula de **liquid glass** (Alex 27/09/2026), hermana del encabezado de la vista: `.liquid-glass` + `LiquidGlassRefraction` con su propio `filterId` (`useId`, porque el filtro se calcula a la medida del elemento), `h-12` con el **radio de las cards** (`rounded-2xl`, no la cápsula del shell), sticky a 8 px del borde dentro del `AutoHideScrollArea` —y también a 8 px en reposo, para que no brinque al pegarse— con 24 px de aire debajo, más de los 16 que separan las cards entre sí: así se lee como encabezado y no como una tarjeta más. El contenido pasa POR DETRÁS al scrollear. Antes era un degradado sólido (`PANEL_GLASS_TOP_CLASS`, ya borrado). Cerrar a la izquierda, a la derecha **una** primaria (Yema) con el resto de acciones detrás del chevron. Prioridad de la primaria: la acción que el usuario puede ejecutar ahora (Editar › Cobrar / Pagar › Ver origen › Solicitar corrección). Sin primaria posible, un `⋯` ghost abre el menú. **Excepción aprobada**: la ficha de cliente abre con «Nuevo pedido» (Alex 29/10/2026; se llamaba «Nueva nota» hasta el 04/11/2026), lo que más se hace con un cliente, como el portal abre con «Nuevo pedido»; «Editar» pasa al menú y vuelve a ser la primaria para quien no vende.
- **Hero** plano (`bg-bg-surface rounded-lg`, sin borde): franja de identidad con el mismo icono de la fila, título `text-sm font-semibold`, subtitle terciario, badges de estado (`Badge tone`). El **tile** de valor principal va sin sombra, con `rounded-2xl`, dentro del hero. La rejilla de campos usa `PanelField` (label `text-xs` secundaria, valor `text-sm`). Pie de auditoría siempre.
- **Sub-cards** planas con título `text-sm font-semibold` y acción a la derecha («Ver … ↗», «Subir»). Avisos (posible duplicado, saldo) entre el hero y las sub-cards.
- **Abajo no hay nada** (Alex 27/09/2026): se quitó el degradado del pie (`PANEL_GLASS_BOTTOM_CLASS`) y el `pb-16` que le hacía sitio. El contenido sigue hasta el borde y termina con el mismo aire que los lados, más el área segura del teléfono.
- **Container queries**: desde `@2xl/<containerName>` la franja de identidad pasa a una línea y tile + rejilla van lado a lado; las sub-cards a dos columnas.
- **Celular** (por debajo de `lg`, Alex 27/09/2026): como la ficha ocupa la pantalla entera (M2), su scroll interno ES el de la pantalla y ya no se siente una caja dentro de otra. La altura la da la cadena flex (`max-lg:h-full` desde el envoltorio hasta el viewport), no un `max-h` de 70vh; el toolbar sticky se queda arriba del todo y `overscroll-contain` evita que el gesto siga de largo en la lista de atrás. El pie reserva el área segura del teléfono.
- Montos con la regla del libro (`01-sistema` §10).

## M4 · Ficha en página (encabezado "project page")

```
PageContainer
├── migaja  text-[13px] text-text-tertiary   Módulo › Nombre
├── fila título
│   ├── h1 text-[26px] font-semibold tracking-tight  + Badge tone="neutral" (tipo)
│   ├── meta text-[13px] terciaria: folio font-mono · estado editable · «Creado el fecha por {avatar} Nombre»
│   └── derecha: [Editar] outline · [Primaria | ⌄] Yema dividido · [⋯] icon-sm
├── ProjectTabs (M0, tope 7)
└── contenido del tab: DetailCard nivel 3 en grid, o M2 dentro del tab
```

- **Sin hero card**: los datos viven en las cards del primer tab. El encabezado es texto + acciones.
- **Cards de detalle** (`DetailCard`): `DetailCardHeader` (título `text-sm font-semibold` + subline terciaria + enlace «Ver … ↗» con `ArrowUpRight`), cuerpo `DenseList` / `DenseRow` (grid `32px · 1fr · auto`, `px-5 py-2.5`, hover tinte, cada fila navega a donde se resuelve), `KpiTile` (label `text-sm` secundaria + icono, valor `text-2xl font-semibold`, detalle terciario), `Meter` (barra `h-1.5` con relleno y pista del mismo ramp, clicable), `SignedAmount`, `RowPill`.
- **Cuándo página y cuándo panel**: entidad raíz con tres o más tabs (proyecto, cliente, contrato) = página; registro, transacción o elemento de una lista (movimiento, orden, etapa) = panel M3. La variante con hero card y foto queda para entidades donde la imagen es protagonista; el resto usa este encabezado.
- Estado finalizado: banner de cierre como card nivel 3 con `IconCircle` en `success-subtle` o `danger-subtle` sustituye a la card principal; acciones cambian (Reabrir, Acta, Archivar).

## M5 · Cockpit / dashboard

```
grid gap-4 (12 col opcional)
├── 2 cards hero nivel 3 (dona · posición con Meter)
├── fila de tiles KpiTile (sm:grid-cols-2 xl:grid-cols-4)
├── lista densa «Últimos …» (DetailCard + DenseList)
└── «Por cerrar» (pendientes derivados con deep link)
```

- Todas las cards en nivel 3 con `DetailCardHeader` y enlace contextual «Ver … ↗». Cards y KPIs van sin borde ni sombra y con `rounded-2xl` (16 px). En Inicio los KPI miden `w-64`: el alto lo da el contenido y no se estiran al ancho de la fila.
- Reparto acordado: **Dashboard** = ¿cómo va el negocio? (dos lentes, deltas, brazos); **Resumen de un módulo** = ¿cómo está su caja / su operación hoy?. No repetir KPIs entre ambos.
- Gráficas: el color sigue a la entidad (misma tarjeta, misma rebanada, misma fila); leyenda clicable con punto + nombre + % + valor; la identidad nunca depende solo del color; con menos de dos series no se pinta la dona. Sin animación, sin trazo.
- KPI clicable = filtro de la bandeja de abajo; sube un nivel en hover.
- Sin `PageHeader`; tabs o «+ Registrar» arriba.
- **En celular**: los KPI pasan a rejilla de dos (`grid grid-cols-2 gap-3 md:flex md:flex-wrap`) con el valor a `text-xl` y el detalle a dos líneas, así los seis caben en tres filas; la fila de accesos rápidos se esconde (`hidden md:flex`) porque sus acciones son la hoja del «+»; y «Por cerrar» va antes de los medidores, que es lo accionable.
- **Mesa de trabajo con mapa** (Ubicaciones y Entregas, Alex 29/10/2026): KPI que filtran arriba; debajo, la lista en su tarjeta con el `TableToolbar` a la izquierda y el mapa alto y fijo a la derecha (`lg:sticky lg:top-4`, alto de la pantalla), así lo que se trabaja se ve al abrir. La ficha del elemento elegido va en una tarjeta ENCIMA del mapa (`shadow-lg`, `max-h-[72%]` con scroll propio), no en un cajón que tape la lista; su pin se dibuja solo y encima, con su número, y el mapa lo acomoda arriba de la tarjeta (`panInside`). Los pines encimados se agrupan con su número (`clusterByScreen`); si acercar ya no los separa (el mismo domicilio), tocar el grupo abre la lista de sus elementos. Un filtro sin resultados no mueve el mapa: encuadra los puntos de respaldo, nunca el centro de México. En celular la lista va primero y «Lista | Mapa» —el selector de vistas del `TableToolbar`, solo en celular con `viewsClassName="lg:hidden"`— cambia entre las dos; el mapa no se monta hasta pedirlo y la ficha sale a pantalla completa como en M2 («Volver», el botón atrás y deslizar).

## M6 · Alta en drawer

```
Sheet sm:max-w-xl (card flotante, M0 §7)
├── header fijo: título + descripción (o título grande borderless editable)
├── body scroll: FormCard × N  (Hero · ¿Dónde? · Fechas · ¿Quién? · Vincular · Adjuntos)
└── footer fijo: [Cancelar] outline   [Crear …] Yema
```

- **`FormCard`** = nivel 0 sobre el piso del drawer: `bg-bg-surface border border-border-subtle rounded-lg p-6`, título `text-base font-semibold` con icono terciario y hint debajo; sin título es la card hero. Controles a escala grande (`h-11 text-base`) cuando el formulario es el foco de la pantalla.
- **Labels** `text-sm` o `text-base font-semibold text-text-primary`; requerido con asterisco `text-brand-text`; error `text-danger-text`; hint terciario. No usar el `Field` chico de StepCard aquí.
- **Opciones excluyentes** como chips (`CHIP_CLASS`, activo `border-border-strong bg-bg-elevated font-semibold`) o `SegmentedControl tint`. Opcionales plegados como `AddOnTile` (botón punteado que se convierte en bloque).
- **Contexto prellenado** desde la ficha que lo abre (`?nueva=`, `?proyecto=`): lo fijo se muestra como chip sin ✕. Alta inline en la misma página cuando la lista y el formulario caben juntos.
- Altas de catálogo dentro del formulario (marca, proveedor, cliente) abren un M8 sobre el drawer y regresan seleccionadas.

## M7 · Alta en página enfocada

```
app/(focused)/…  — sin sidebar
├── topbar sticky h-12 grid [1fr auto 1fr]: ← Volver · título · [Cancelar] [Guardar] Yema
├── main max-w-[960px] px-6 pt-10 pb-24
│   ├── pasos como 3 tiles (grid-cols-3 gap-3) con estado
│   ├── SettingsCard × N por paso (título · descripción · contenido · footer strip hint + acción)
│   └── confirmación: tile resumen + acción final
```

- Para altas largas o con sub-entidades (una entidad con varias unidades, un artículo con variantes). El scroll vive en el layout con `scrollbar-gutter: stable`; los pasos hacen scroll-to-top.
- **`SettingsCard`**: `rounded-lg border bg-card overflow-hidden`; header con título `font-semibold` + chip opcional («Opcional») + descripción; footer `border-t bg-muted/30 min-h-12 px-6 py-2.5` con hint a la izquierda y acción a la derecha. Sub-secciones repetibles en acordeón `DisclosureRow`.
- Proporción 7/5 entre columna de formulario y columna de ayuda cuando hay dos columnas.
- **Un formulario, dos salidas** (Alex 04/11/2026: «que la cotización y el pedido compartan el formato y que al finalizar esté la opción de generar el pedido de una vez»): la captura de una cotización y la de un pedido son la misma. La puerta solo decide la primaria («Crear cotización» en Nueva cotización, «Generar pedido» en Nuevo pedido) y la otra salida va al final del Resumen, como botón outline a todo el ancho con una línea de ayuda; «Vista previa» pasa a ghost debajo. Lo que solo pide el pedido (cómo se entrega de verdad y cómo paga) vive en el **paso de pedido**: un M8 con dos `StepCard`, Entrega · Pago (`components/sales/OrderCheckout`), el mismo de «Convertir en pedido» de una cotización guardada, con la bodega de donde sale y lo que no alcanza ahí (no deja confirmar). Cerrarlo no pierde nada. Cada salida pide su permiso; editar o renovar un documento guardado solo guarda.
- **Captura con resumen** (Nueva cotización y Nuevo pedido, Alex 28/10/2026): cuando lo que se arma es un documento con total, desde `lg` va en dos columnas dentro de `max-w-[1120px]`: el formulario a la izquierda y un **resumen fijo** de 340 px a la derecha (`lg:sticky lg:top-16`) con el total, el descuento global, los datos que cierran el documento y la ayuda. Por debajo de `lg` el resumen baja al final del formulario y el total y la primaria viven en una **barra fija abajo** (`fixed`, `shadow-lg`, con `env(safe-area-inset-bottom)`); la primaria de la topbar se oculta ahí para que solo haya una. Los renglones del documento se agregan desde un buscador arriba de la lista (nunca un renglón vacío esperando producto), con cantidad de − y +, y lo que pocas veces se usa (descuento por renglón) detrás de «⋯». Lo opcional va plegado (`Collapsible` animado), no en una tarjeta propia.
- **En celular, los buscadores de la captura** (cliente y «Agregar producto») abren como hoja propia (`PickerPopover`, `docs/01-sistema.md` §7), no como popover: con el teclado arriba el popover se volteaba encima del campo. Y como el scroll vive en el layout, `KeyboardScrollReset` regresa la página a su lugar cuando el teclado la deja corrida (§8 del sistema).

## M8 · Modal de formulario (lenguaje Vercel)

```
NajaModal size="md|lg|xl" headerAlign="center" footerMuted icon={Lucide}
├── header: chip circular + título text-lg + descripción centrada (border-b)
├── body scroll px-6 py-5 sobre bg-background
│   └── StepCard step={1..n} title hint action   (nivel 0: bg-bg-surface border-subtle)
│       └── Field label required hint error → inputs recesados bg-bg-base
└── footerMuted: banda bg-muted/30 border-t   [Cancelar] outline  [Confirmar] Yema
```

- Tamaños: `sm` 384 · `md` 448 · `lg` 512 · `xl` 672 · `2xl` 768 · `3xl` 896.
- El botón del footer envía el `<form id>` que vive en el body (`form="<id>"`). El body se monta keyed por registro (`{open && <Body key={id ?? 'new'}/>}`) para resetear sin `useEffect`. `isPending` sube al padre para que el footer lo refleje.
- **Dos tonos**: piso `bg-background`; cards, inputs y chips de archivo en `bg-card`/`bg-bg-surface`; inputs dentro de StepCard recesados `bg-bg-base`. Nunca un tercer tono.
- Contexto de solo lectura como **filas-card outline** (`divide-y rounded-lg border`, chip + label + valor a la derecha). Desgloses de dinero como tabla Concepto / Monto con fila total. Secciones ricas como `DisclosureRow`.
- Éxito con estado propio dentro del modal (círculo que escala + palomita que se dibuja, 200/300 ms) cuando el flujo termina ahí (cobro).
- `dismissable={false}` solo en wizards. Variantes listas: `QuickFormModal` (campos simples), `DetailModal` (lectura con avatar y secciones), `WizardModal` (pasos con validez por paso). Campos compuestos siempre en inputs separados.
- **No**: `glassHeader` / `glassFooter` (legado heredado de NAJA, solo válido en `DetailPanelFrame`), `Dialog` crudo, títulos en mayúsculas.

## M9 · Modal destructivo

`ConfirmDeleteModal` sobre `AlertDialog`: rol `alertdialog`, sin cierre por clic fuera, título en pregunta, descripción con lo que se pierde, `requireTypedConfirmation` para lo irreversible, botón `destructive`, `isLoading` durante la acción. Toast de confirmación al terminar. El botón que lo abre es ghost o vive en el menú `⋯`; nunca es la primaria de la pantalla.

## M10 · Página de configuración

`PageHeader` con migaja permitido. Lista de `SettingsCard` apiladas (`space-y-6`), cada catálogo con su tabla compacta dentro de la card y «Agregar» en el footer strip. Altas y ediciones en M8; borrado en M9. Solo admin ve las acciones (ocultar, no deshabilitar).

## M11 · Estados

- **Vacío**: `EmptyState` (`min-h-[400px]`, icono en círculo, título, descripción, una acción; `variant="error"` con círculo `destructive/10`). Dentro de una card de M1 el vacío ocupa el cuerpo de la card.
- **Cargando**: `Skeleton` con la silueta de la lista o `DetailSkeleton` en el panel; el panel conserva el contenido anterior si solo cambia el filtro.
- **Error de acción**: `ActionErrorAlert` bajo el formulario, texto en español, con la causa; toast solo para errores fuera de un formulario.
- **Concurrencia**: formularios de edición llevan `VersionField` (candado `updated_at`); el conflicto se muestra como alerta con «Recargar».
- **Permisos**: lo que un rol no puede hacer no se renderiza; si existe alternativa («Solicitar corrección») se muestra en su lugar.

## M12 · Filtros de periodo

`MonthPicker` como cara única de las vistas financieras: mes primario con stepper ‹ ›, periodos cerrados (trimestre, año, histórico) en el menú; emite `{from, to, preset}` a la URL (`?desde&hasta&preset`). `DateRangePicker` solo donde el rango libre ya existía y no es la cara principal. `MonthOnlyPicker` para estados de cuenta mensuales.

---

## Capturas

Tomadas de las páginas de demo del kit (1440 × 960, Microsoft Edge) en ambos temas. Se regeneran con Playwright contra `pnpm start`.

| Molde | Claro | Oscuro |
| --- | --- | --- |
| M1 Lista plana | [M1-lista-light](capturas/M1-lista-light.png) | [M1-lista-dark](capturas/M1-lista-dark.png) |
| M2 + M3 Lista + ficha en panel | [M2-M3-lista-panel-light](capturas/M2-M3-lista-panel-light.png) | [M2-M3-lista-panel-dark](capturas/M2-M3-lista-panel-dark.png) |
| M4 Ficha en página | [M4-ficha-pagina-light](capturas/M4-ficha-pagina-light.png) | [M4-ficha-pagina-dark](capturas/M4-ficha-pagina-dark.png) |
| M5 Cockpit | [M5-cockpit-light](capturas/M5-cockpit-light.png) | [M5-cockpit-dark](capturas/M5-cockpit-dark.png) |
| M7 Alta en página enfocada | [M7-pagina-enfocada-light](capturas/M7-pagina-enfocada-light.png) | [M7-pagina-enfocada-dark](capturas/M7-pagina-enfocada-dark.png) |
| M10 Configuración | [M10-configuracion-light](capturas/M10-configuracion-light.png) | [M10-configuracion-dark](capturas/M10-configuracion-dark.png) |
| Showcase | [showcase-light](capturas/showcase-light.png) | [showcase-dark](capturas/showcase-dark.png) |

M6 (drawer de alta), M8 (modal) y M9 (destructivo) se ven en vivo en `/demo/lista` («Nueva orden»), `/demo/configuracion` («Agregar», «Eliminar») y en `/design-system` › Modales y drawers.
