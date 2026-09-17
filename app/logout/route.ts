import { NextResponse, type NextRequest } from 'next/server';

import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Cierra la sesión y vuelve a /login. Lo usa el layout del dashboard cuando
 * hay sesión de auth pero el perfil está desactivado (un Server Component no
 * puede escribir cookies, así que delega aquí). `?reason=` se propaga para
 * explicar el motivo en la pantalla de acceso.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  const reason = request.nextUrl.searchParams.get('reason');
  if (reason) url.searchParams.set('reason', reason);
  return NextResponse.redirect(url);
}
