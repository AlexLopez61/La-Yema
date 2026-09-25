import type { Route } from 'next';
import { redirect } from 'next/navigation';

/**
 * Ventas vive en Pedidos (la venta es una etapa del pedido). Los enlaces
 * viejos (`?ver=`, periodo, cliente, zona) llegan a la misma ficha o filtro:
 * sin ficha abren «Todos» del periodo, y un estado de pago con saldo abre
 * «Por cobrar».
 */
export default async function VentasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const next = new URLSearchParams();
  for (const key of ['ver', 'desde', 'hasta', 'preset', 'cliente', 'zona', 'q']) {
    const value = params[key];
    if (value) next.set(key, value);
  }
  if (!params.ver) {
    next.set(
      'vista',
      params.estado === 'pendiente' || params.estado === 'parcial' ? 'cobrar' : 'todos',
    );
  }
  redirect(`/pedidos?${next.toString()}` as Route);
}
