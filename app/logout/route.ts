import { NextResponse, type NextRequest } from 'next/server';

import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Cierra la sesión y vuelve a /login. Lo usa el layout del dashboard cuando
 * la cookie de sesión ya no vale para el servidor (usuario borrado o
 * desactivado, sesión caducada): un Server Component no puede escribir
 * cookies, así que delega aquí. `?reason=` se propaga para explicar el motivo.
 *
 * Borra las cookies `sb-*` SIEMPRE, aunque `signOut` falle: el middleware
 * verifica el JWT localmente (firma ES256) y daría por válida una sesión que
 * el servidor rechaza, y sin este borrado /login ↔ / entrarían en bucle.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Sin variables de entorno o sin sesión válida: igual limpiamos abajo.
  }

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  const reason = request.nextUrl.searchParams.get('reason');
  if (reason) url.searchParams.set('reason', reason);

  const response = NextResponse.redirect(url);
  response.headers.set('Cache-Control', 'no-store');
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith('sb-')) {
      response.cookies.delete({ name: cookie.name, path: '/' });
    }
  }
  return response;
}
