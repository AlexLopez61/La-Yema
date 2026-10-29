/**
 * Reportes · colores de serie de las gráficas (M5 › Gráficas). No es un molde:
 * es el único punto donde se decide qué token pinta cada serie.
 *
 * Las series se nombran por su papel (`--series-income`, `--series-expense`) y
 * se resuelven a los tokens `--chart-*` de la marca. La serie única
 * (ventas por día y el relleno de `RankedBars`) usa `--series-income`; en la
 * gráfica de dos series, ingresos = `--series-income` y egresos =
 * `--series-expense`. Cada token ya cambia de valor con el tema: sin `dark:`.
 *
 * Par validado el 28/10/2026 con el verificador de paletas (skill dataviz,
 * superficies `card` #FFFFFF y #1B1B1B), con la paleta neutra de Doña Huevos:
 *   ingresos = --chart-1 (Yema #F0A01C en los dos temas, la «serie actual» de
 *   la especificación), egresos = --chart-3 (gris neutro #8C8C8C / #8A8A8A).
 *   Daltonismo ΔE 17.0 claro · 17.3 oscuro y visión normal ΔE 20.3 · 20.7:
 *   pasan las dos compuertas. Croma y banda de luminosidad fallan por diseño
 *   (un acento + un gris); la Yema queda a 2.15:1 sobre blanco, así que la
 *   leyenda y la tabla «Detalle por día» son obligatorias. No cambiarlo sin
 *   volver a correrlo.
 *
 * Uso: `cn(SERIES_VARS, …)` en el contenedor raíz de cada panel; los hijos leen
 * `var(--series-income)` / `var(--series-expense)` por herencia.
 */

export const SERIES_VARS = '[--series-income:var(--chart-1)] [--series-expense:var(--chart-3)]';

export const SERIES_INCOME = 'var(--series-income)';
export const SERIES_EXPENSE = 'var(--series-expense)';
