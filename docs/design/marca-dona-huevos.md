# Doña Huevos — Marca en la app

Especificación para implementar en la app (repo `la-yema-app`) la identidad del *Manual de identidad Doña Huevos v2.0* (octubre 2026). La app deja de llamarse La Yema y ahora se llama **Doña Huevos**. Este documento es la fuente de verdad para color, tipografía, logotipo y voz. Si algo aquí choca con `CLAUDE.md`, detente y pregunta.

**Stack:** Next.js 15 · TypeScript · Tailwind v4 · shadcn/ui (new-york) · lucide-react · Recharts · Supabase.

---

## 0. Alcance y reglas de trabajo

Es un cambio de identidad, no de producto. No toques lógica de negocio, tablas, migraciones, rutas, permisos ni la estructura de las pantallas. Siguen igual: layout, espaciados, radios, tarjetas sin borde ni sombra, estados con punto + texto e íconos de lucide.

**Relación con `docs/design/tema-y-dashboard.md`** (si no está en esa ruta, búscalo): este documento reemplaza sus secciones 1 (reglas de color), 2 (tokens) y 3 (tipografía), el componente `Logo` de la sección 5 y los criterios de aceptación que hablan de azul, coral, menta o crema. Lo demás sigue vigente. Ojo con un nombre: allá «Tinta» era la escala neutra; aquí **Tinta es el color de marca `#231C15`**.

| Insumo | Ubicación |
|---|---|
| Este documento | `docs/design/marca-dona-huevos.md` |
| Manual (PDF, solo referencia) | `docs/design/refs/Manual_de_identidad_Dona_Huevos_v2.pdf` |
| Kit de marca (logotipos, redes, fuentes) | `marca-kit/` en la raíz del repo, fuera de git |

| Regla | Detalle |
|---|---|
| Fases | Trabaja por las fases de la sección 9 y detente al cerrar cada una. |
| Dependencias | No instales ni desinstales paquetes sin preguntar. |
| Tema | Cambia solo por variables CSS. Prohibido en componentes: hex, clases `dark:`, degradados y glassmorphism. |
| Logotipo | Siempre el archivo oficial del kit. Nunca lo dibujes, lo escribas con una fuente, lo edites ni lo recolorees. |
| Faltantes | Si falta un archivo del kit o un dato, pregunta. No lo inventes. |

### 0.1 Qué cambia

| Elemento | Antes (La Yema) | Ahora (Doña Huevos) |
|---|---|---|
| Nombre visible | La Yema | Doña Huevos |
| Logotipo | SVG provisional + texto en Fraunces | Archivos oficiales del kit, por tema |
| Acento | Azul (`#31688A` / `#67A2C5`) | Yema `#F0A01C`, con texto Tinta |
| Positivo | Menta | Pastoreo |
| Alerta | Coral | Achiote |
| Fondo claro | `#FBF7F4` | Cascarón `#FFF9F0` |
| Fondo oscuro | `#13100E` | Tinta `#231C15` |
| Texto principal | `#36302D` | Tinta `#231C15` |
| Tipografía | Geist · Geist Mono · Fraunces | Instrument Sans · Bricolage Grotesque · Instrument Serif |

El 28/10/2026 Alex cambió otra vez el fondo y el texto: la interfaz pasó a blanco y grises sin tinte (sección 1). Hoy el fondo es `#F4F4F4` en claro y `#111111` en oscuro, y el texto principal `#171717` y `#EDEDED`.

---

## 1. Color en la interfaz

### Paleta oficial (manual, pág. 10)

| Color | HEX | Uso según el manual | Papel en la app |
|---|---|---|---|
| Tinta | `#231C15` | Logotipo y textos | Texto sobre Yema (botón primario) · contorno del huevo blanco |
| Yema | `#F0A01C` | Yema del huevo, acentos | El único acento fuerte |
| Achiote | `#A8381F` | Frase y huevo rojo | Alertas · código de producto «huevo rojo» |
| Pastoreo | `#2E4A34` | Hoja y fondos de campo | Positivo |
| Café tostado | `#5A3825` | Textos secundarios | Solo piezas de marca |
| Cascarón | `#FFF9F0` | Fondo principal | Código de producto «huevo blanco» |

La proporción del manual (Cascarón 50 %, Tinta 22 %, Yema 12 %, Achiote 8 %, Pastoreo 5 %, Café 3 %) aplica a piezas de marca. En la interfaz se mantiene la regla del proyecto: UI sobria, con ≈95 % de neutros y ≈5 % de acento.

> **Interfaz en blanco y grises (decisión de Alex, 28/10/2026).** El Cascarón de fondo, los grises cafés y la Yema profunda de los enlaces hacían que la app se viera amarillenta. Los neutros de la interfaz (fondos, tarjetas, bordes, texto, íconos, enlaces y foco) pasan a grises sin tinte, del blanco a la tinta neutra `#171717`. La paleta oficial se queda para lo que es de marca: la Yema como único acento, Tinta sobre Yema, Pastoreo y Achiote como estados y el código de producto. Se aparta del manual a propósito; las reglas de abajo, la sección 2 y los apéndices ya traen los valores nuevos.

### Reglas (no negociables)

| # | Regla |
|---|---|
| 1 | **Base neutra.** Blanco y grises sin tinte: fondo de la app `#F4F4F4` (claro) o `#111111` (oscuro); tarjetas, barra lateral y menús usan su nivel de superficie (sección 2). Nada de Cascarón, Café ni grises cálidos en la interfaz (Alex, 28/10/2026). |
| 2 | **Un solo acento: Yema.** Relleno Yema solo en el botón primario, uno por vista, con texto Tinta. La serie de datos actual (`--chart-1`) y el punto «en ruta» también son Yema. El ícono del ítem activo, los enlaces y el foco van en tinta neutra (`--link` y `--ring`, iguales a `--foreground`): la Yema pura sobre fondo claro da 2:1 y su versión profunda se leía mostaza. Un enlace sin ícono va subrayado. |
| 3 | **Sobre Yema, siempre Tinta.** Nunca texto blanco o Cascarón sobre Yema. Nunca Yema como color de texto sobre fondos claros. |
| 4 | **Achiote y Pastoreo con motivo.** Solo como texto, puntos o el huevo del código de producto. Nunca como fondo de tarjeta ni pastilla rellena. En oscuro, los tokens ya usan sus versiones claras. Excepción de Alex (28/10/2026): en las tablas de Cotizaciones y Pedidos el estado va en una pastilla teñida con su color al 15 % (`docs/01-sistema.md` §3.6). |
| 5 | **Estados:** punto + texto, como hoy. El color nunca es la única señal. |
| 6 | **Código de producto:** blanco = huevo crema con contorno; rojo = huevo Achiote. Va como un huevo pequeño junto al nombre del producto (sección 5.1), nunca como pastilla de color. |
| 7 | **Fondos suaves** (`destructive-soft`): solo en avisos. |
| 8 | **Sin colores sueltos.** Solo la paleta y los derivados de la sección 2. Si falta un caso, propón un token nuevo. |
| 9 | **Fuera de las pantallas:** el patrón de huevos y las piezas de redes y empaque del manual no se usan en la interfaz. |

---

## 2. Tokens (`app/globals.css`)

Conserva los nombres de los tokens actuales, porque los componentes ya los usan, y cambia sus valores por estos. Conserva también los `@import` y la capa `@layer base` que ya tenga el archivo. Las variables `--dh-*` son la paleta oficial: solo se usan dentro de este archivo y no se mapean en `@theme`.

```css
@import "tailwindcss";
/* Conserva aquí los demás @import que ya tenga el archivo (p. ej. tw-animate-css). */

@custom-variant dark (&:is(.dark *));

/* Paleta oficial · Manual de identidad Doña Huevos v2.0, pág. 10.
   Solo se usa dentro de este archivo. No la mapees en @theme. */
:root {
  --dh-tinta: #231C15;
  --dh-yema: #F0A01C;
  --dh-achiote: #A8381F;
  --dh-pastoreo: #2E4A34;
  --dh-cafe: #5A3825;
  --dh-cascaron: #FFF9F0;
}

:root {
  color-scheme: light;
  --radius: 0.625rem; /* sin cambios: 10px en controles; tarjetas con rounded-2xl */

  /* Superficies: grises sin tinte (Alex, 28/10/2026) */
  --background: #F4F4F4;                    /* piso de la app; las tarjetas se separan por tono */
  --card: #FFFFFF;
  --card-foreground: #171717;
  --popover: #FFFFFF;
  --popover-foreground: #171717;
  --muted: #EDEDED;
  --secondary: #EDEDED;
  --secondary-foreground: #171717;
  --accent: #EDEDED;                        /* en shadcn "accent" es el hover, no el acento de marca */
  --accent-foreground: #171717;
  --border: #E0E0E0;
  --input: #E0E0E0;

  /* Texto */
  --foreground: #171717;                    /* tinta neutra */
  --soft-foreground: #404040;               /* navegación, etiquetas de estado, badges */
  --muted-foreground: #595959;              /* textos secundarios */
  --subtle-foreground: #8F8F8F;             /* solo íconos decorativos, nunca texto */

  /* Acción */
  --primary: var(--dh-yema);
  --primary-foreground: var(--dh-tinta);
  --primary-hover: #DE941D;
  --link: #171717;                          /* tinta neutra: enlaces e ícono del ítem activo */
  --ring: #171717;

  /* Estados */
  --success: var(--dh-pastoreo);
  --success-dot: #4B8B5A;
  --destructive: var(--dh-achiote);         /* texto de alerta */
  --destructive-dot: var(--dh-achiote);
  --destructive-soft: #F5E7E4;              /* solo avisos */
  --destructive-soft-foreground: #792E1C;
  --info-dot: var(--dh-yema);
  --neutral-dot: #8F8F8F;

  /* Código de producto · manual pág. 12: crema = blanco, achiote = rojo */
  --producto-blanco: var(--dh-cascaron);
  --producto-blanco-borde: var(--dh-tinta);
  --producto-rojo: var(--dh-achiote);
  --producto-rojo-borde: var(--dh-achiote);

  /* Gráficas */
  --chart-1: var(--dh-yema);                /* serie actual */
  --chart-2: #D4D4D4;                       /* comparativo */
  --chart-3: #8C8C8C;                       /* barras neutras */
  --chart-4: var(--dh-achiote);             /* excepción */
  --chart-5: #171717;                       /* resaltado ("hoy") */

  /* Barra lateral (shadcn Sidebar) */
  --sidebar: #FFFFFF;
  --sidebar-foreground: #404040;
  --sidebar-primary: var(--dh-yema);
  --sidebar-primary-foreground: var(--dh-tinta);
  --sidebar-accent: #EDEDED;
  --sidebar-accent-foreground: #171717;
  --sidebar-border: #E0E0E0;
  --sidebar-ring: #171717;

  /* Logotipo por tema (archivos oficiales, sección 4) */
  --logo-horizontal: url("/marca/logo-horizontal-claro.svg");
  --logo-apilado: url("/marca/logo-apilado-frase-claro.svg");
  --logo-isotipo: url("/marca/isotipo-claro.svg");
}

.dark {
  color-scheme: dark;

  --background: #111111;                   /* nivel 0 */
  --card: #1B1B1B;                         /* nivel 1 */
  --card-foreground: #EDEDED;
  --popover: #1B1B1B;
  --popover-foreground: #EDEDED;
  --muted: #262626;                        /* nivel 2 */
  --secondary: #262626;
  --secondary-foreground: #EDEDED;
  --accent: #262626;
  --accent-foreground: #EDEDED;
  --border: #303030;                       /* nivel 3 */
  --input: #303030;

  --foreground: #EDEDED;
  --soft-foreground: #D4D4D4;
  --muted-foreground: #A8A8A8;
  --subtle-foreground: #757575;

  --primary: var(--dh-yema);
  --primary-foreground: var(--dh-tinta);
  --primary-hover: #F3B44B;
  --link: #EDEDED;
  --ring: #EDEDED;

  --success: #A6CA9B;                      /* verde de la hoja del logotipo sobre fondo oscuro */
  --success-dot: #A6CA9B;
  --destructive: #E58872;                  /* Achiote aclarado para texto */
  --destructive-dot: #E1755C;
  --destructive-soft: #3D221C;
  --destructive-soft-foreground: #F1DFDB;
  --info-dot: var(--dh-yema);
  --neutral-dot: #757575;

  --producto-blanco: var(--dh-cascaron);
  --producto-blanco-borde: var(--dh-cascaron);
  --producto-rojo: var(--dh-achiote);
  --producto-rojo-borde: #E1755C;          /* el Achiote solo da 2.7:1 sobre la tarjeta oscura */

  --chart-1: var(--dh-yema);
  --chart-2: #474747;
  --chart-3: #8A8A8A;
  --chart-4: #E1755C;
  --chart-5: #EDEDED;

  --sidebar: #1B1B1B;
  --sidebar-foreground: #D4D4D4;
  --sidebar-primary: var(--dh-yema);
  --sidebar-primary-foreground: var(--dh-tinta);
  --sidebar-accent: #262626;
  --sidebar-accent-foreground: #EDEDED;
  --sidebar-border: #262626;
  --sidebar-ring: #EDEDED;

  --logo-horizontal: url("/marca/logo-horizontal-oscuro.svg");
  --logo-apilado: url("/marca/logo-apilado-frase-oscuro.svg");
  --logo-isotipo: url("/marca/isotipo-oscuro.svg");
}
```

Cambios en `@theme inline` (lo demás se queda como está):

```css
@theme inline {
  /* …conserva todos los --color-* que ya existen… */

  /* Nuevos: código de producto */
  --color-producto-blanco: var(--producto-blanco);
  --color-producto-blanco-borde: var(--producto-blanco-borde);
  --color-producto-rojo: var(--producto-rojo);
  --color-producto-rojo-borde: var(--producto-rojo-borde);

  /* Se van en la Fase 2, cuando el logotipo ya sea archivo: --color-brand y --color-brand-yolk */

  /* Fuentes (sección 3) */
  --font-sans: var(--font-instrument-sans), ui-sans-serif, system-ui, sans-serif;
  --font-display: var(--font-bricolage), ui-sans-serif, system-ui, sans-serif;
  --font-voz: var(--font-instrument-serif), ui-serif, Georgia, serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; /* solo en /dev */
}
```

**Excepciones al «sin hex»:** `viewport.themeColor`, el manifest, los correos HTML y los PDF no pueden leer variables CSS. Ahí usa los hex de la paleta oficial (sección 1) o los neutros de este bloque, y ningún otro.

El contraste verificado y la derivación de cada valor están en los apéndices A y B.

---

## 3. Tipografía

Las tres familias tienen licencia SIL OFL y están en Google Fonts. Cárgalas con `next/font/google` donde hoy se carga Geist, y quita Geist, Geist Mono y Fraunces.

```ts
import { Bricolage_Grotesque, Instrument_Sans, Instrument_Serif } from "next/font/google";

// Texto de interfaz. Fuente variable: cubre 400, 600 y 700.
export const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument-sans",
  display: "swap",
});

// Títulos y cifras de KPI. El manual solo usa ExtraBold.
export const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: "800",
  variable: "--font-bricolage",
  display: "swap",
});

// La voz de la doña.
export const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: "italic",
  variable: "--font-instrument-serif",
  display: "swap",
});
```

Aplica las tres `.variable` en el `className` de `<html>`, igual que hoy con Geist.

| Uso | Familia | Detalle |
|---|---|---|
| Texto de interfaz | Instrument Sans (`font-sans`) | 400 para texto. 600 para títulos de tarjeta, énfasis, botones, ítem activo y encabezados de tabla. 700 solo si hace falta un nivel más. |
| H1 de página y saludo del Inicio | Bricolage Grotesque (`font-display`) | `font-extrabold text-[30px] tracking-tight`, en tipo oración. Un H1 por vista. |
| Cifra de KPI | Bricolage Grotesque | `font-display font-extrabold text-3xl tracking-tight tabular-nums` |
| Voz de la doña | Instrument Serif Italic (`font-voz italic`) | Solo frases cortas: estados vacíos y 404. Nunca párrafos, tablas, formularios, botones ni cifras. |
| Folios y códigos | Instrument Sans | `text-xs tabular-nums text-muted-foreground`. Sale Geist Mono. |

| Regla | Detalle |
|---|---|
| Pesos de Instrument Sans | El manual define Regular, SemiBold y Bold. No uses 500: cambia `font-medium` por `font-semibold` en toda la app, incluidos los componentes de shadcn. |
| `font-display` | Siempre con `font-extrabold`: solo está cargado el archivo de 800. |
| Cifras | `tabular-nums` en tablas, KPIs y montos. Instrument Sans y Bricolage tienen cifras tabulares; Instrument Serif no, por eso nunca lleva números. |
| Mayúsculas | Solo donde ya existen (etiquetas de grupo del menú) y en el sello «Puesto el». Títulos y botones en tipo oración. |
| Español | Las tres fuentes traen ñ, acentos, ü, ¿ y ¡ en el subset `latin`. |

---

## 4. Logotipo e íconos

### 4.1 Archivos

Copia desde `marca-kit/01_Logotipos` (SVG) a `public/marca/` con estos nombres. Cópialos tal cual: sin optimizar, editar ni recolorear. Si falta una versión, detente y pregunta.

| Destino en `public/marca/` | Versión del kit |
|---|---|
| `logo-horizontal-claro.svg` | Horizontal sin frase · Color fondo claro |
| `logo-horizontal-oscuro.svg` | Horizontal sin frase · Color fondo oscuro |
| `logo-apilado-frase-claro.svg` | Principal apilado (con frase) · Color fondo claro |
| `logo-apilado-frase-oscuro.svg` | Principal apilado (con frase) · Color fondo oscuro |
| `isotipo-claro.svg` | Isotipo · Color fondo claro |
| `isotipo-oscuro.svg` | Isotipo · Color fondo oscuro |

Si la app genera PDF o correos, agrega también la versión horizontal con frase (fondo claro) en SVG y PNG.

### 4.2 Componente `Logo`

Reemplaza el contenido del componente `Logo` actual (el ícono provisional y el texto en Fraunces) y conserva su nombre. El archivo cambia con el tema a través de las variables `--logo-*` de la sección 2, sin clases `dark:`.

```tsx
import { cn } from "@/lib/utils";

type Variante = "horizontal" | "apilado" | "isotipo";

// ancho / alto tomado del viewBox de cada SVG oficial.
// Las versiones clara y oscura deben compartir viewBox; si no, avísame.
const PROPORCION: Record<Variante, string> = {
  horizontal: "ANCHO / ALTO",
  apilado: "ANCHO / ALTO",
  isotipo: "ANCHO / ALTO",
};

export function Logo({
  variante = "horizontal",
  className,
}: {
  variante?: Variante;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label="Doña Huevos"
      className={cn("block shrink-0 bg-contain bg-center bg-no-repeat", className)}
      style={{ backgroundImage: `var(--logo-${variante})`, aspectRatio: PROPORCION[variante] }}
    />
  );
}
```

### 4.3 Dónde va cada versión

| Lugar | Versión | Tamaño |
|---|---|---|
| Barra lateral | `horizontal` | ~168 px de ancho |
| Pantalla de acceso | `apilado` (con frase) | 200 px de ancho, centrado |
| Barra superior móvil o menú colapsado, si existen | `isotipo` | 32–40 px |
| Favicon e íconos de app | Foto de perfil del kit (isotipo sobre Yema) | sección 4.5 |
| PDF y correos | Horizontal con frase · fondo claro | sección 8 |

En la barra lateral, el subtítulo «Sistema administrativo» se queda solo si cabe fuera del área de protección; si no, se quita. La pantalla de acceso lleva el logotipo apilado y, debajo, la tarjeta del formulario, sin patrón ni ilustraciones.

### 4.4 Reglas del manual (págs. 6 y 9)

| Regla | Detalle |
|---|---|
| Área de protección | Alrededor del logotipo queda libre un espacio igual al alto del huevo (la «O»). Ningún texto, borde ni imagen entra ahí. |
| Tamaños mínimos en pantalla | Apilado con frase 120 px · horizontal con frase 160 px · apilado sin frase 90 px · isotipo 32 px. El manual no fija mínimo para el horizontal sin frase; en la app, no menos de 120 px. |
| Prohibido | Deformar o estirar; rotar o inclinar (también en spinners y animaciones); cambiar colores con `fill`, `filter` u `opacity`; escribir el nombre con una fuente; sombras, contornos o efectos; ponerlo sobre fondos que no correspondan a sus versiones oficiales. |
| Isotipo | No es un ícono de interfaz: nunca por debajo de 32 px ni como viñeta. Para el código de producto se usa el ícono `Egg` de lucide (sección 5.1). |

### 4.5 Favicon e íconos de app

Fuente: la foto de perfil de `marca-kit/02_Redes_sociales` (isotipo sobre Yema), como en la pág. 18 del manual. Funciona en pestañas claras y oscuras. Si no hay una cuadrada de al menos 512 px, avísame.

| Archivo | Tamaño |
|---|---|
| `app/favicon.ico` | 32 × 32 (con 16 × 16) |
| `app/apple-icon.png` | 180 × 180 |
| `public/marca/icon-192.png` | 192 × 192 |
| `public/marca/icon-512.png` | 512 × 512 |
| `public/marca/icon-maskable-512.png` | 512 × 512, con el isotipo dentro del 80 % central |

Si necesitas una herramienta para redimensionar (por ejemplo `sharp`), pregunta antes de instalarla.

### 4.6 Metadatos y manifest

Integra esto con lo que ya tenga `app/layout.tsx`, sin borrar otras claves.

```ts
export const metadata: Metadata = {
  title: { default: "Doña Huevos", template: "%s · Doña Huevos" },
  description: "Sistema administrativo de Doña Huevos.",
  applicationName: "Doña Huevos",
};

// El fondo de la app (--background) desde el 28/10/2026, no el Cascarón.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F4F4" },
    { media: "(prefers-color-scheme: dark)", color: "#111111" },
  ],
};
```

```ts
// app/manifest.ts (créalo si no existe)
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Doña Huevos",
    short_name: "Doña Huevos",
    start_url: "/",
    display: "standalone",
    background_color: "#F4F4F4",
    theme_color: "#F4F4F4",
    icons: [
      { src: "/marca/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/marca/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/marca/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
```

---

## 5. Componentes de marca

### 5.1 `ProductoSwatch`: código de color por producto

El manual distingue el producto por color: crema = blanco, Achiote = rojo («se distingue sin leer»). En la app va como un huevo pequeño junto al nombre, tan discreto como un punto de estado.

```tsx
import type { ReactNode } from "react";
import { Egg } from "lucide-react";
import { cn } from "@/lib/utils";

export type ColorHuevo = "blanco" | "rojo";

const HUEVO: Record<ColorHuevo, string> = {
  blanco: "fill-producto-blanco text-producto-blanco-borde",
  rojo: "fill-producto-rojo text-producto-rojo-borde",
};

export function ProductoSwatch({
  color,
  children,
  className,
}: {
  color: ColorHuevo;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Egg aria-hidden className={cn("size-3.5 shrink-0", HUEVO[color])} strokeWidth={1.75} />
      <span>{children}</span>
    </span>
  );
}
```

Úsalo donde aparezca un producto: tabla de pedidos, «Inventario por producto», selectores y vistas de detalle. El color sale de un campo explícito. En los fixtures agrega `color: "blanco" | "rojo"` a cada producto; en datos reales usa el campo del catálogo. Si el catálogo no tiene ese campo, no lo deduzcas del nombre: anótalo en el reporte.

### 5.2 `PuestoEl`: fecha de postura (solo si existe el dato)

El sello «Puesto el» es la firma de frescura del manual. Úsalo solo si la app ya registra la fecha de postura (por ejemplo en compras a granjas o en inventario). Si el dato no existe, no lo agregues en este cambio.

```tsx
// fecha: "AAAA-MM-DD" tal como viene de la base. No la conviertas a Date para no mover el día por zona horaria.
export function PuestoEl({ fecha }: { fecha: string }) {
  const [anio, mes, dia] = fecha.split("-");
  return (
    <span className="inline-flex items-baseline gap-2 rounded-md border-[1.5px] border-foreground px-2 py-0.5 text-foreground">
      <span className="text-[10px] font-bold uppercase tracking-[0.16em]">Puesto el</span>
      <time dateTime={fecha} className="font-display text-sm font-extrabold tabular-nums">
        {`${dia}/${mes}/${anio.slice(2)}`}
      </time>
    </span>
  );
}
```

### 5.3 Estados vacíos

Una frase corta con la voz de la doña y una línea de ayuda. Si la vista ya tiene botón primario, la acción del estado vacío va como botón secundario. Aplica el mismo patrón a la página 404 si existe («Esta página no existe.» y un enlace «Volver al inicio»).

```tsx
<div className="flex flex-col items-center gap-2 py-12 text-center">
  <p className="font-voz text-2xl italic text-foreground">Hoy todavía no hay pedidos.</p>
  <p className="text-sm text-muted-foreground">Cuando registres uno, aparece aquí.</p>
</div>
```

### 5.4 Ajustes a componentes existentes

| Componente | Cambio |
|---|---|
| Encabezado de página | H1 y saludo del Inicio: `font-display font-extrabold text-[30px] tracking-tight` (antes Fraunces 30/500). |
| `KpiCard` | Valor: `font-display font-extrabold text-3xl tracking-tight tabular-nums`. Unidad: `text-base font-semibold text-muted-foreground`. |
| Tabla «Pedidos recientes» | Folio: `text-xs tabular-nums text-muted-foreground`, sin `font-mono`. |
| «Inventario por producto» | Nombre con `ProductoSwatch`. Las barras siguen igual: `bg-chart-3`, y `bg-destructive-dot` bajo el umbral. |
| Gráfica «Ventas de la semana» | Sin cambios de código: toma de los tokens la Yema (semana actual), el comparativo y el resaltado de «hoy». Si una gráfica separa blanco y rojo, usa `--producto-*` como relleno y su `-borde` como contorno. |
| Botón `default` | Sigue con `hover:bg-primary-hover`; ahora es Yema con texto Tinta. |
| Botón `destructive` | Se queda en estilo outline con `text-destructive`, como hoy. |

---

## 6. Renombre: La Yema → Doña Huevos

| Dónde | Qué hacer |
|---|---|
| Textos visibles: interfaz, títulos, metadatos, manifest, acceso, pie de página | «Doña Huevos», con Ñ y mayúsculas iniciales. |
| Logotipo | Archivo SVG (sección 4), nunca texto. |
| Correos de Supabase Auth | Si las plantillas están en el repo (`supabase/templates`, `supabase/config.toml`), actualízalas. Si viven en el dashboard, entrégame asunto y HTML listos para pegar en dev y en prod. |
| PDF y mensajes a clientes | Sección 8. |
| Documentación (`CLAUDE.md`, `README`, `docs/design`) | Actualiza las referencias vigentes. En `PLAN.md` no reescribas fases cerradas. |
| Identificadores internos: repo `la-yema-app`, `package.json`, proyectos de Supabase y Vercel, variables de entorno, tablas, buckets, cookies y llaves de `localStorage` | No los cambies. Lístalos en la Fase 0 para que yo decida. |
| Identificadores nuevos | En ASCII: `dona-huevos`. |

Búsqueda: `rg -i "la[ _-]?yema"`. Revisa cada coincidencia a mano: «yema» sola ahora es el nombre de un color, y la frase de marca «La frescura se nota en la yema» es válida.

---

## 7. Voz y textos

El manual pide una voz **cercana, segura y breve**: habla como la doña que conoce a sus clientes por su nombre, sin tecnicismos, sin exagerar y sin prometer lo que no cumple. Aplica en toda la interfaz y en todo lo que ve el cliente.

| Regla | Detalle |
|---|---|
| Trato | De tú. Nada de «estimado cliente», «le informamos» ni «su satisfacción es nuestra prioridad». |
| Sin exagerar | Sin superlativos, «premium», «calidad superior» ni signos dobles (¡¡ !!). |
| Botones | Verbo + objeto, en tipo oración: «Guardar pedido», «Registrar cobro». |
| Avisos | Mismo verbo que el botón: «Pedido guardado.», «Cobro registrado.». |
| Errores | Qué pasó y qué hacer. Sin disculpas ni códigos técnicos; el detalle técnico va al log. |
| Promesas | «Menos de 24 h de postura» y «libre pastoreo» van en piezas fijas, como el pie de los PDF. No las afirmes pedido por pedido en mensajes automáticos. |

| Así sí | Así no |
|---|---|
| Pedido guardado. | ¡Su pedido se ha guardado exitosamente! |
| No se pudo guardar el pedido. Revisa tu conexión e inténtalo de nuevo. | Ocurrió un error inesperado (500). |
| ¿Cancelar el pedido P-1046? No se puede deshacer. | ¿Está seguro de que desea cancelar el registro seleccionado? |
| Falta el nombre del cliente. | Campo obligatorio. |
| Hoy todavía no hay pedidos. | No se encontraron registros. |

| Término | Equivale a | Nota |
|---|---|---|
| pieza | un huevo | |
| reja | 30 piezas | En la interfaz no uses «tapa», «cartón» ni «charola»; si existen en los datos, cambia solo la etiqueta. |
| caja | 12 rejas · 360 piezas | El manual confirma el supuesto que estaba pendiente en los fixtures. |
| huevo blanco · huevo rojo | | Nunca «café» ni «moreno». |
| libre pastoreo | | |
| postura · «Puesto el» | fecha en que se puso el huevo | |

El manual también habla de pedidos por reja («¿Te aparto tus 10 rejas para el lunes?»). Si hoy la app solo maneja cajas, no lo cambies: anótalo como pendiente en el reporte.

---

## 8. Lo que ve el cliente: PDF, correos y WhatsApp

Aplica esta sección solo a lo que la app ya genera. No crees funciones nuevas.

| Dato | Valor |
|---|---|
| WhatsApp | 999 593 2867 · enlace `https://wa.me/529995932867` |
| Teléfono | 999 129 7138 |
| Ciudad | Mérida, Yucatán |
| Frase | «Del patio a tu cocina.» en Instrument Serif Italic: Achiote sobre claro, Yema sobre oscuro |

**PDF (cotización, nota, remisión).** El encabezado sigue el del manual (pág. 18). A la izquierda va el logotipo horizontal con frase. A la derecha, el tipo de documento en Bricolage ExtraBold y mayúsculas (`COTIZACIÓN`), la línea «Folio … · Fecha dd/mm/aaaa» y la línea de contacto. Debajo, una raya Yema de 2 px a todo lo ancho. El cuerpo va en Instrument Sans con cifras tabulares, sobre papel blanco. Al pie, «Huevo blanco y rojo de libre pastoreo · menos de 24 horas de postura» en texto pequeño y el isotipo a la derecha (mínimo 8 mm). Respeta los folios que ya genera la app. Las librerías de PDF no suelen aceptar fuentes variables: usa los archivos estáticos de `marca-kit/09_Fuentes`.

**Correos.** HTML con hex en línea: fondo Cascarón, texto Tinta y botón Yema con texto Tinta. Logotipo en PNG (horizontal, fondo claro, ~160 px) con URL absoluta. Fuente Instrument Sans con respaldo `Arial, Helvetica, sans-serif`. De tú y breves. Firma: «Doña Huevos · Ventas y pedidos» con los datos de contacto.

**WhatsApp (textos prellenados).**

| Momento | Texto |
|---|---|
| Confirmar pedido | Listo, {cliente}: te aparto {cantidad} {unidad} de huevo {tipo} para el {día}. Gracias por cocinar con nosotros. |
| Pedido en camino | {cliente}, tu pedido ya va en camino. Llega hoy entre {hora_inicio} y {hora_fin}. |
| Recordatorio de pago | Hola, {cliente}. Te recuerdo la nota {folio} por {monto}, que vence el {fecha}. ¿Te paso los datos para transferir? |
| Enviar cotización | Hola, {cliente}. Te mando tu cotización {folio}. Cualquier duda, aquí estoy. |

---

## 9. Plan por fases

Al cerrar cada fase de la 1 a la 4, detente. El checkpoint incluye lint, typecheck y build limpios, capturas en claro y oscuro, y un commit convencional en español (por ejemplo `feat(marca): tokens de color y tipografía de Doña Huevos`).

| Fase | Qué hacer | Entrega en el checkpoint |
|---|---|---|
| 0 · Inventario | No toques código: solo agrega `marca-kit/` a `.gitignore` y las fases 1–4 a `PLAN.md`. Lee `CLAUDE.md`, `PLAN.md`, `tema-y-dashboard.md` y este documento. Busca «La Yema» en todas sus formas; los hex antiguos; Geist, Fraunces, `--brand`, `brand-yolk`, `font-mono` y `font-medium`; favicon, íconos y manifest; plantillas de correo; PDF; textos de WhatsApp; campo de color en productos; fecha de postura. Inventaría `marca-kit/`. | Reporte con hallazgos, archivos a tocar, mapeo del kit a `public/marca/` (y lo que falta), identificadores internos con «yema» y las decisiones que necesito tomar. |
| 1 · Tokens y tipografía | `globals.css` (sección 2). Fuentes (sección 3) y retiro de Geist, Geist Mono y Fraunces. `font-medium` → `font-semibold`. Encabezado, `KpiCard` y folio (sección 5.4). Vitrina `/dev/design-system` con paleta, tokens en ambos temas, tipografía, botones y estados. En `CLAUDE.md`, una línea: «Marca, color, tipografía y voz: `docs/design/marca-dona-huevos.md` (manda sobre `tema-y-dashboard.md`)». En `tema-y-dashboard.md`, cada sección reemplazada queda como una línea que apunta aquí. | Capturas de la vitrina y del Inicio. |
| 2 · Logotipo, íconos y metadatos | Archivos (4.1), `Logo` (4.2) en barra lateral y acceso (4.3), favicon e íconos (4.5), metadatos y manifest (4.6). Retira el SVG provisional, `--brand`, `--brand-yolk` y sus mapeos. | Capturas de la barra lateral, el acceso y la pestaña del navegador. |
| 3 · Componentes y textos | `ProductoSwatch` (5.1) y el campo `color` en fixtures. `PuestoEl` (5.2) solo si existe el dato. Estados vacíos (5.3). Renombre visible (sección 6). Pasada de voz a botones, avisos, errores y confirmaciones (sección 7). PDF, correos y WhatsApp si existen (sección 8). Actualiza el comentario de «1 caja = 360 piezas» en los fixtures. | Tabla de textos cambiados (antes → después) y capturas. |
| 4 · Verificación | Búsquedas en cero (abajo), contraste revisado en la vitrina y `README` al día. | Salida de las búsquedas y capturas finales del Inicio, el acceso, una tabla y un estado vacío. |

Búsquedas de la Fase 4. Deben salir vacías en `app`, `components` y `lib`, salvo lo que justifiques en el reporte:

```bash
rg -i "la[ _-]?yema" app components lib
rg -i "geist|fraunces|brand-yolk|--brand\b|font-medium" app components lib
rg -i "ffb6a6|ffebd3|9bcec1|67a2c5|fbf7f4|36302d|f5efea|e7e0da|4e4843|67605b|a09892|31688a|204e6b|2e6e65|63a99b|98443a|de7966|ffebe7|74322b|d3cac4|e3a664|13100e|1c1916|efeae6|272320|332e2b|d6cfca|b1a9a3|867f79|89bcdb|84c3b4|f49885|3a211d|ffd7ce|514c48|807973|a8d3ed" app components lib
rg "dark:" app components
```

---

## 10. Criterios de aceptación

| # | Criterio |
|---|---|
| 1 | Ningún texto visible dice «La Yema»: interfaz, pestaña, manifest, correos, PDF ni WhatsApp. |
| 2 | El nombre se escribe «Doña Huevos», con Ñ. El logotipo siempre es un archivo oficial, nunca texto. |
| 3 | El logotipo respeta tamaños mínimos y área de protección, y cambia con el tema sin recargar. |
| 4 | Favicon, ícono de app y título de la pestaña son de Doña Huevos. |
| 5 | Ningún componente usa hex ni clases `dark:`, fuera de las excepciones de la sección 2. |
| 6 | El único relleno Yema de cada vista es el botón primario, con texto Tinta. |
| 7 | Achiote y Pastoreo aparecen solo como texto, puntos o el huevo del código de producto. |
| 8 | Tarjetas y KPIs sin borde ni sombra; estados con punto + texto. |
| 9 | Instrument Sans solo en 400, 600 y 700; Bricolage solo en 800; Instrument Serif solo en itálica y en frases cortas. |
| 10 | Cifras con `tabular-nums` y formato es-MX. |
| 11 | Todos los pares de texto cumplen AA en ambos temas (apéndice A). |
| 12 | Las búsquedas de la Fase 4 salen vacías. |

---

## Apéndice A. Contraste (WCAG 2)

Medido con la paleta neutra del 28/10/2026.

| Par | Claro | Oscuro |
|---|---|---|
| Texto principal sobre fondo | 16.3 | 16.1 |
| Texto principal sobre tarjeta | 17.9 | 14.7 |
| Texto secundario sobre tarjeta | 7.0 | 7.2 |
| Texto secundario sobre `muted` | 6.0 | 6.4 |
| `--link` sobre tarjeta | 17.9 | 14.7 |
| `--link` sobre `muted` | 15.3 | 12.9 |
| `--success` sobre tarjeta | 9.8 | 9.5 |
| `--destructive` sobre tarjeta | 6.5 | 6.6 |
| `--destructive` sobre `muted` | 5.5 | 5.8 |
| Texto de aviso sobre `destructive-soft` | 7.9 | 11.3 |
| Tinta sobre Yema (botón primario) | 7.8 | 7.8 |
| Cascarón sobre Achiote | 6.2 | 6.2 |

Prohibidos por contraste: la Yema como texto o ícono sobre fondos claros (2.15 sobre blanco, 2.0 sobre el fondo) y el texto blanco o Cascarón sobre Yema (2.2 y 2.1). En oscuro, el huevo Achiote sobre la tarjeta da 2.7; por eso lleva el contorno `--producto-rojo-borde`.

## Apéndice B. Cómo se derivaron los colores

Desde el 28/10/2026 los neutros no se derivan de la paleta: son grises sin tinte (R = G = B), elegidos por su luminosidad y medidos en el apéndice A. Los colores de marca y de estado sí son mezclas en sRGB entre colores de la paleta (o con el blanco y la tarjeta), salvo donde dice OKLCH (mismo tono y croma, otra luminosidad). Si hay que ajustar un valor, deriva de la misma forma.

| Token | Claro | Oscuro |
|---|---|---|
| `background` | `#F4F4F4` | `#111111` (nivel 0) |
| `card`, `popover`, `sidebar` | `#FFFFFF` | `#1B1B1B` (nivel 1) |
| `recessed` | `#FAFAFA`, entre tarjeta y fondo | `#161616`, entre fondo y tarjeta |
| `muted`, `secondary`, `accent`, `sidebar-accent` | `#EDEDED` | `#262626` (nivel 2) |
| `border`, `input` | `#E0E0E0` | `#303030` (nivel 3) |
| `border-strong`, `chart-2` | `#D4D4D4` | `#474747` |
| `foreground`, `link`, `ring`, `chart-5` | `#171717` | `#EDEDED` |
| `soft-foreground` | `#404040` | `#D4D4D4` |
| `muted-foreground` | `#595959` | `#A8A8A8` |
| `subtle-foreground`, `neutral-dot` | `#8F8F8F` | `#757575` |
| `chart-3` | `#8C8C8C` | `#8A8A8A` |
| `primary-hover` | `#DE941D` = Yema + 12 % Café | `#F3B44B` = Yema + 22 % Cascarón |
| `success-dot` | `#4B8B5A` = Pastoreo con L 0.58 y C 0.10 en OKLCH | `#A6CA9B`* |
| `success` | Pastoreo | `#A6CA9B`* |
| `destructive` | Achiote | `#E58872` = Achiote con L 0.72 y C 0.12 en OKLCH |
| `destructive-dot`, `chart-4`, `producto-rojo-borde` | Achiote | `#E1755C` = Achiote con L 0.68 y C 0.14 en OKLCH |
| `destructive-soft` | `#F5E7E4` = blanco + 12 % Achiote | `#3D221C` = tarjeta + 24 % Achiote |
| `destructive-soft-foreground` | `#792E1C` = Achiote + 35 % Tinta | `#F1DFDB` = blanco + 16 % Achiote |

\* Verde de la hoja del logotipo sobre fondos oscuros, medido en el manual (valor aproximado). Si el SVG oficial «Color · fondo oscuro» trae otro hex para la hoja, usa ese en `--success` y `--success-dot` del tema oscuro.
