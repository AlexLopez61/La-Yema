/**
 * Reportes · armazón de un panel (M0 contenido de tab + M5 cards nivel 3):
 * `ReportPanel` es la raíz (`space-y-6`, igual que los paneles de
 * `ModuleTabs`) y declara las variables de color de serie (`SERIES_VARS`);
 * `ReportKpis` es la fila de `KpiTile`; `ReportCard` es la card nivel 3 con
 * `DetailCardHeader` y cuerpo `p-5` para gráficas y listas rankeadas. Todo
 * entra con `fade-in` + `slide-in-from-bottom-1` de 300 ms.
 */

import * as React from 'react';

import { EmptyState } from '@/components/patterns/EmptyState';
import { DetailCard, DetailCardHeader } from '@/components/shared/DetailCard';
import { SERIES_VARS } from '@/components/reports/series';
import { cn } from '@/lib/utils';

/** Entrada estándar del contenido de un panel (M0). */
export const REPORT_ENTER_CLASS =
  'animate-in fade-in-0 slide-in-from-bottom-1 duration-300 ease-out motion-reduce:animate-none';

export function ReportPanel({ children }: { children: React.ReactNode }) {
  return <div className={cn(SERIES_VARS, 'space-y-6')}>{children}</div>;
}

export function ReportKpis({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(REPORT_ENTER_CLASS, 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4', className)}>
      {children}
    </div>
  );
}

export function ReportCard({
  title,
  subtitle,
  children,
  className,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <DetailCard className={cn(REPORT_ENTER_CLASS, 'min-w-0', className)}>
      <DetailCardHeader title={title} subtitle={subtitle} />
      <div className="p-5">{children}</div>
    </DetailCard>
  );
}

/** Vacío del panel completo (M11): ocupa el cuerpo de una card nivel 3. */
export function ReportEmptyCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
}) {
  return (
    <DetailCard className={REPORT_ENTER_CLASS}>
      <EmptyState className="min-h-[320px]" icon={icon} title={title} description={description} />
    </DetailCard>
  );
}

/** Texto terciario para el cuerpo de una card sin datos que rankear. */
export function ReportCardEmpty({ children }: { children: React.ReactNode }) {
  return <p className="text-text-tertiary text-sm">{children}</p>;
}
