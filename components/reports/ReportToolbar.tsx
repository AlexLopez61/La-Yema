'use client';

/**
 * Reportes · toolbar M1 de cada panel (`flex flex-wrap items-center gap-2`):
 * a la izquierda el periodo cerrado (M12, `MonthPicker`, server-driven en
 * `?desde&hasta&preset` conservando `tab` y `vista`) o, en los reportes sin
 * periodo, el texto «Al día de hoy»; en medio los controles propios del panel
 * (`children`); a la derecha, solo con `reportes.exportar`, la única primaria
 * negra de la pantalla: «Exportar CSV» con el mismo periodo de la URL.
 */

import * as React from 'react';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Download } from 'lucide-react';

import { usePermissions } from '@/components/providers/PermissionsProvider';
import type { DateRangeValue } from '@/components/shared/DateRangePicker';
import { MonthPicker } from '@/components/shared/MonthPicker';
import { Button } from '@/components/ui/button';
import type { ReportExport } from '@/lib/reports/model';

const PERIOD_KEYS = ['desde', 'hasta', 'preset'] as const;

export function ReportToolbar({
  report,
  range,
  children,
}: {
  /** Reporte que descarga «Exportar CSV» (`/api/reports/<reporte>/csv`). */
  report: ReportExport;
  /** Sin `range` el reporte no lleva periodo: se lee «Al día de hoy». */
  range?: DateRangeValue;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const canExport = usePermissions().has('reportes.exportar');

  function setRange(next: DateRangeValue) {
    const params = new URLSearchParams(searchParams.toString());
    for (const key of PERIOD_KEYS) params.delete(key);
    if (next.preset === 'all_time') params.set('preset', 'all_time');
    else {
      params.set('desde', next.from);
      params.set('hasta', next.to);
    }
    const qs = params.toString();
    router.replace((qs ? `${pathname}?${qs}` : pathname) as Route);
  }

  // El CSV sale con el mismo periodo que se está viendo (el de la URL).
  const csvParams = new URLSearchParams();
  if (range) {
    for (const key of PERIOD_KEYS) {
      const value = searchParams.get(key);
      if (value) csvParams.set(key, value);
    }
  }
  const csvQuery = csvParams.toString();
  const csvHref = `/api/reports/${report}/csv${csvQuery ? `?${csvQuery}` : ''}`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {range ? (
        <MonthPicker value={range} onChange={setRange} />
      ) : (
        <span className="text-text-tertiary flex h-8 items-center text-sm">Al día de hoy</span>
      )}
      {children}
      {canExport && (
        <div className="ml-auto">
          <Button size="sm" asChild>
            <a href={csvHref} download>
              <Download className="size-3.5" strokeWidth={1.5} />
              Exportar CSV
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}
