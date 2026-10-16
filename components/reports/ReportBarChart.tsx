'use client';

/**
 * Reportes · gráfica de barras por día (M5 › Gráficas) sobre las primitivas
 * de `components/ui/chart`. Reglas fijas: sin animación ni trazo, extremo
 * redondeado de 4 px anclado a la base, barras delgadas (`maxBarSize` 28), UN
 * solo eje Y (nunca doble eje), rejilla solo horizontal y tenue, ejes sin
 * línea ni ticks, leyenda solo con dos o más series. El color sigue a la serie
 * (`colorVar`, ver `series.ts`); el texto de ejes, leyenda y tooltip usa
 * tokens de texto, nunca el color de la serie. Con menos de dos puntos no se
 * pinta la gráfica.
 */

import * as React from 'react';
import { format, parseISO } from 'date-fns';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { formatCurrency, formatCurrencyCompact, formatDate } from '@/lib/i18n/formatters';

export type ReportSeries = {
  /** Llave del dato en cada punto de `data`. */
  key: string;
  label: string;
  /** Variable CSS del color de la serie, p. ej. `var(--series-income)`. */
  colorVar: string;
};

type ChartPoint = Record<string, string | number>;

function dayTick(value: unknown): string {
  return typeof value === 'string' ? format(parseISO(value), 'dd/MM') : String(value ?? '');
}

export function ReportBarChart({
  data,
  xKey,
  series,
}: {
  data: ChartPoint[];
  /** Llave de la fecha (`YYYY-MM-DD`) en cada punto. */
  xKey: string;
  series: ReportSeries[];
}) {
  const config = React.useMemo(
    () =>
      Object.fromEntries(
        series.map((s) => [s.key, { label: s.label, color: s.colorVar }]),
      ) satisfies ChartConfig,
    [series],
  );

  if (data.length < 2) {
    return (
      <p className="text-text-tertiary text-sm">
        Todavía no hay suficientes días con movimiento para graficar.
      </p>
    );
  }

  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full">
      <BarChart
        accessibilityLayer
        data={data}
        barGap={2}
        barCategoryGap="20%"
        margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="var(--color-border-subtle)" />
        <XAxis
          dataKey={xKey}
          axisLine={false}
          tickLine={false}
          tickMargin={8}
          minTickGap={16}
          interval="preserveStartEnd"
          tickFormatter={dayTick}
        />
        <YAxis
          axisLine={false}
          tickLine={false}
          tickMargin={4}
          width={56}
          tickCount={5}
          tickFormatter={(value: number) => formatCurrencyCompact(value)}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(value) => (typeof value === 'string' ? formatDate(value) : value)}
              formatter={(value, name, item) => (
                <>
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-[2px]"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="flex flex-1 items-center justify-between gap-3">
                    <span className="text-muted-foreground">
                      {config[String(name)]?.label ?? String(name)}
                    </span>
                    <span className="text-foreground font-semibold tabular-nums">
                      {formatCurrency(Number(value))}
                    </span>
                  </span>
                </>
              )}
            />
          }
        />
        {series.length >= 2 && (
          <ChartLegend
            itemSorter={null}
            content={<ChartLegendContent className="text-text-secondary" />}
          />
        )}
        {series.map((s) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            fill={`var(--color-${s.key})`}
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}
