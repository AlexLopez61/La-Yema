import { renderToBuffer } from '@react-pdf/renderer';

import { getCurrentProfile, hasPermission } from '@/lib/auth/session';
import { toPrintable, type PrintableQuote } from '@/lib/quotes/model';
import { QuotePdf } from '@/lib/quotes/QuotePdf';
import { getPublicQuote, getQuote } from '@/lib/quotes/queries';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * PDF de una cotización. Dos formas de acceso:
 *   - con sesión y `cotizaciones.ver`;
 *   - sin sesión, con `?token=` (el `public_token` de esa misma cotización),
 *     para el botón «Descargar PDF» de la página pública.
 * `?descargar=1` fuerza la descarga en vez de abrirlo en el navegador.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new Response('No encontrada', { status: 404 });

  const url = new URL(request.url);
  const token = url.searchParams.get('token');

  let quote: PrintableQuote | null = null;
  if (token) {
    const publicQuote = await getPublicQuote(token);
    quote = publicQuote && publicQuote.id === id ? publicQuote : null;
  } else {
    const profile = await getCurrentProfile();
    if (!profile) return new Response('Inicia sesión para ver esta cotización', { status: 401 });
    if (!hasPermission(profile, 'cotizaciones.ver')) {
      return new Response('No tienes permiso para ver cotizaciones', { status: 403 });
    }
    const row = await getQuote(id);
    quote = row ? toPrintable(row) : null;
  }
  if (!quote) return new Response('No encontrada', { status: 404 });

  const buffer = await renderToBuffer(<QuotePdf quote={quote} />);
  const disposition = url.searchParams.get('descargar') === '1' ? 'attachment' : 'inline';
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${disposition}; filename="${quote.folio}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
