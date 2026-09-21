/**
 * Reportes · colores de serie de las gráficas (M5 › Gráficas). No es un molde:
 * es el único punto donde se decide qué token pinta cada serie.
 *
 * Las series se nombran por su papel (`--series-income`, `--series-expense`) y
 * se resuelven a los tokens `--chart-*` del kit. La serie única (ventas por día
 * y el relleno de `RankedBars`) usa `--series-income`; en la gráfica de dos
 * series, ingresos = `--series-income` y egresos = `--series-expense`.
 *
 * ÚNICA excepción permitida a la regla «sin `dark:*` extra»: el par del tema
 * claro (`--chart-2` / `--chart-1`) no pasa la banda de luminosidad sobre la
 * superficie oscura, así que en oscuro el par se reasigna a `--chart-1` /
 * `--chart-5`. Ambos pares se validaron con el verificador de paletas
 * (daltonismo y contraste) en los dos temas: no cambiarlos sin volver a correrlo.
 *
 * Uso: `cn(SERIES_VARS, …)` en el contenedor raíz de cada panel; los hijos leen
 * `var(--series-income)` / `var(--series-expense)` por herencia.
 */

export const SERIES_VARS =
  '[--series-income:var(--chart-2)] [--series-expense:var(--chart-1)] dark:[--series-income:var(--chart-1)] dark:[--series-expense:var(--chart-5)]';

export const SERIES_INCOME = 'var(--series-income)';
export const SERIES_EXPENSE = 'var(--series-expense)';
