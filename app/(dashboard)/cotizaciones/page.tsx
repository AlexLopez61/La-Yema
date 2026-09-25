import type { Route } from 'next';
import { redirect } from 'next/navigation';

/**
 * Cotizaciones vive en Pedidos (la cotización es la primera etapa del
 * pedido). Los enlaces viejos llegan a la misma ficha (`?ver=`) o a «Por
 * confirmar»; las confirmadas y vencidas, a «Todos».
 */
export default async function CotizacionesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const next = new URLSearchParams();
  if (params.ver) next.set('ver', params.ver);
  if (params.q) next.set('q', params.q);
  if (!params.ver) {
    next.set(
      'vista',
      params.estado === 'convertida' || params.estado === 'vencida' || params.estado === 'todas'
        ? 'todos'
        : 'confirmar',
    );
  }
  redirect(`/pedidos?${next.toString()}` as Route);
}
