import { NextResponse, type NextRequest } from 'next/server';

import { getCurrentProfile, hasPermission } from '@/lib/auth/session';
import { buildReportSheet, toCsv } from '@/lib/reports/csv';
import {
  canSeeReport,
  EXPORT_PERMISSION,
  isReportExport,
  type ReportPermission,
} from '@/lib/reports/model';
import { resolveDateWindow } from '@/lib/utils/dateWindow';

/**
 * Exportación CSV de un reporte (`/api/reports/<reporte>/csv?desde&hasta&preset`):
 * exige sesión con `reportes.exportar` y el permiso que abre ese reporte en la
 * pantalla (`reportes.ver`, `reportes.ver_finanzas` o, el de compras,
 * `reportes.ver_compras`). Sale con BOM UTF-8 para que Excel respete los
 * acentos. Sin periodo en la URL usa el mes en curso, igual que la pantalla.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ report: string }> },
) {
  const { report } = await params;
  if (!isReportExport(report)) {
    return NextResponse.json({ error: 'Ese reporte no existe.' }, { status: 404 });
  }

  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: 'Tu sesión no es válida.' }, { status: 401 });
  }
  const allowed =
    hasPermission(profile, ['reportes.exportar']) &&
    canSeeReport(EXPORT_PERMISSION[report], (key: ReportPermission) =>
      hasPermission(profile, [key]),
    );
  if (!allowed) {
    return NextResponse.json(
      { error: 'No tienes permiso para exportar este reporte.' },
      { status: 403 },
    );
  }

  const search = request.nextUrl.searchParams;
  const range = {
    desde: search.get('desde') ?? undefined,
    hasta: search.get('hasta') ?? undefined,
    preset: search.get('preset') ?? undefined,
  };
  const isDefault = !range.desde && !range.hasta && !range.preset;
  const window = resolveDateWindow(isDefault ? { preset: 'this_month' } : range);

  try {
    const sheet = await buildReportSheet(report, { from: window.from, to: window.to });
    return new NextResponse(toCsv(sheet.rows), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${sheet.filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json({ error: 'No se pudo generar el reporte.' }, { status: 500 });
  }
}
