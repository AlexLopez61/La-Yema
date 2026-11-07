import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getCurrentProfile, hasPermission } from '@/lib/auth/session';
import { INVOICE_BUCKET, invoiceLabel } from '@/lib/invoices/model';
import { createClient } from '@/lib/supabase/server';

/**
 * Archivo de una factura registrada (0035): `/api/invoices/<id>/pdf` abre el
 * PDF y `/api/invoices/<id>/xml` descarga el XML. Pide sesión con permiso de
 * ver facturas o ventas; la ruta del archivo se lee con la RLS y se redirige a
 * una URL firmada de un minuto (el bucket es privado).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; kind: string }> },
) {
  const { id, kind } = await params;
  if (!z.uuid().safeParse(id).success || (kind !== 'pdf' && kind !== 'xml')) {
    return NextResponse.json({ error: 'Ese archivo no existe.' }, { status: 404 });
  }

  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: 'Tu sesión no es válida.' }, { status: 401 });
  }
  if (!hasPermission(profile, ['facturas.ver', 'ventas.ver', 'cobranza.ver'])) {
    return NextResponse.json({ error: 'No tienes permiso para ver facturas.' }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: invoice } = await supabase
    .from('invoices')
    .select('fiscal_uuid, series, number, pdf_path, xml_path')
    .eq('id', id)
    .maybeSingle();
  const path = kind === 'pdf' ? invoice?.pdf_path : invoice?.xml_path;
  if (!invoice || !path) {
    return NextResponse.json({ error: 'Esta factura no tiene ese archivo.' }, { status: 404 });
  }

  const name = `Factura ${invoiceLabel({
    series: invoice.series,
    number: invoice.number,
    fiscalUuid: invoice.fiscal_uuid,
  })}.${kind}`;
  const { data, error } = await supabase.storage
    .from(INVOICE_BUCKET)
    .createSignedUrl(path, 60, kind === 'xml' ? { download: name } : undefined);
  if (error || !data?.signedUrl) {
    console.error(`storage: signed url ${INVOICE_BUCKET}/${path}`, error?.message);
    return NextResponse.json({ error: 'No se pudo abrir el archivo.' }, { status: 502 });
  }
  return NextResponse.redirect(data.signedUrl, { headers: { 'Cache-Control': 'no-store' } });
}
