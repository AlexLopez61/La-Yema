/**
 * Reportes · colores de serie de las gráficas (M5 › Gráficas). No es un molde:
 * es el único punto donde se decide qué token pinta cada serie.
 *
 * Las series se nombran por su papel (`--series-income`, `--series-expense`) y
 * se resuelven a los tokens `--chart-*` del tema de La Yema. La serie única
 * (ventas por día y el relleno de `RankedBars`) usa `--series-income`; en la
 * gráfica de dos series, ingresos = `--series-income` y egresos =
 * `--series-expense`. Cada token ya cambia de valor con el tema: sin `dark:`.
 *
 * Par validado el 24/09/2026 con el verificador de paletas (skill dataviz,
 * superficies `card` #FFFFFF y #1C1916):
 *   ingresos = --chart-5 (azul #31688A / #A8D3ED), egresos = --chart-3 (tinta
 *   #A09892 / #807973). Daltonismo ΔE 17.7 claro · 26.6 oscuro y visión normal
 *   ΔE 21.1 · 27.4: pasan las dos compuertas. El par de la especificación
 *   (--chart-1 + --chart-3) no pasa visión normal en claro (ΔE 9.3).
 *   Croma y banda de luminosidad fallan por diseño (paleta de un acento +
 *   neutros); el egreso queda a 2.84:1 sobre blanco, así que la leyenda y la
 *   tabla «Detalle por día» son obligatorias. No cambiarlo sin volver a correrlo.
 *
 * Uso: `cn(SERIES_VARS, …)` en el contenedor raíz de cada panel; los hijos leen
 * `var(--series-income)` / `var(--series-expense)` por herencia.
 */

export const SERIES_VARS = '[--series-income:var(--chart-5)] [--series-expense:var(--chart-3)]';

export const SERIES_INCOME = 'var(--series-income)';
export const SERIES_EXPENSE = 'var(--series-expense)';
