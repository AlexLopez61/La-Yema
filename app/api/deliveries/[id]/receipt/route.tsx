import { renderToBuffer } from '@react-pdf/renderer';

import { getCurrentProfile, hasPermission } from '@/lib/auth/session';
import { getDeliveryReceipt } from '@/lib/deliveries/queries';
import { DeliveryReceiptPdf } from '@/lib/deliveries/ReceiptPdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Comprobante de entrega de una venta en PDF. Solo con sesión (el middleware
 * no la deja pública) y con permiso de entregas o de ventas; la RPC
 * `delivery_receipt` además limita a un repartidor a lo que le toca.
 * `?descargar=1` fuerza la descarga en vez de abrirlo en el navegador.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new Response('No encontrado', { status: 404 });

  const profile = await getCurrentProfile();
  if (!profile) return new Response('Inicia sesión para ver este comprobante', { status: 401 });
  if (
    !hasPermission(profile, ['entregas.ver', 'entregas.despachar', 'entregas.marcar', 'ventas.ver'])
  ) {
    return new Response('No tienes permiso para ver comprobantes de entrega', { status: 403 });
  }

  const receipt = await getDeliveryReceipt(id);
  if (!receipt) return new Response('No encontrado', { status: 404 });

  const buffer = await renderToBuffer(<DeliveryReceiptPdf receipt={receipt} />);
  const url = new URL(request.url);
  const disposition = url.searchParams.get('descargar') === '1' ? 'attachment' : 'inline';
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${disposition}; filename="${receipt.folio}-entrega.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
