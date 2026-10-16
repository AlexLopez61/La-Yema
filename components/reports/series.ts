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
 * Par validado el 16/10/2026 con el verificador de paletas (skill dataviz,
 * superficies `card` #FFFFFF y #2D261F), con la paleta de Doña Huevos:
 *   ingresos = --chart-1 (Yema #F0A01C en los dos temas, la «serie actual» de
 *   la especificación), egresos = --chart-3 (café neutro #9F897A / #867F78).
 *   Daltonismo ΔE 15.1 claro · 18.5 oscuro y visión normal ΔE 17.4 · 22.0:
 *   pasan las dos compuertas. El par anterior (--chart-5 + --chart-3) ya no
 *   pasa visión normal en claro (ΔE 14.1 con la Yema profunda #935F04).
 *   Croma y banda de luminosidad fallan por diseño (un acento + neutros); la
 *   Yema queda a 2.15:1 sobre blanco, así que la leyenda y la tabla «Detalle
 *   por día» son obligatorias. No cambiarlo sin volver a correrlo.
 *
 * Uso: `cn(SERIES_VARS, …)` en el contenedor raíz de cada panel; los hijos leen
 * `var(--series-income)` / `var(--series-expense)` por herencia.
 */

export const SERIES_VARS = '[--series-income:var(--chart-1)] [--series-expense:var(--chart-3)]';

export const SERIES_INCOME = 'var(--series-income)';
export const SERIES_EXPENSE = 'var(--series-expense)';
