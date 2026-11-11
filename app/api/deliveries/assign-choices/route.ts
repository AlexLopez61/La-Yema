import { NextResponse } from 'next/server';

import { getCurrentProfile, hasPermission } from '@/lib/auth/session';
import { getAssignChoices } from '@/lib/deliveries/queries';

/**
 * Las camionetas para elegir quién entrega al generar un pedido (Alex
 * 10/11/2026): el paso de pedido las pide al elegir «A domicilio». Es una ruta
 * GET y no una Server Action porque Next atiende las acciones de una página
 * de una en una: esta lectura haría esperar a la carga de las direcciones y al
 * propio «Generar pedido». Pide `entregas.despachar`, el permiso con el que se
 * asigna en el buzón.
 */
export async function GET() {
  const profile = await getCurrentProfile();
  if (!profile) {
    return NextResponse.json({ error: 'Tu sesión no es válida.' }, { status: 401 });
  }
  if (!hasPermission(profile, 'entregas.despachar')) {
    return NextResponse.json(
      { error: 'No tienes permiso para asignar repartidor.' },
      { status: 403 },
    );
  }
  const choices = await getAssignChoices();
  if (!choices) {
    return NextResponse.json({ error: 'No se pudieron cargar las camionetas.' }, { status: 500 });
  }
  return NextResponse.json(choices, { headers: { 'Cache-Control': 'no-store' } });
}
