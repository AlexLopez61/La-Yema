import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';

import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Aterrizaje de los enlaces que Supabase manda por correo (hoy solo el de
 * recuperar contraseña). Canjea el enlace por una sesión y sigue a `next`.
 *
 * Acepta las dos formas, porque dependen de la plantilla del correo:
 *  - `?code=` — la de la plantilla por defecto con el flujo PKCE. Exige que el
 *    canje ocurra en el MISMO navegador que pidió el correo, porque el
 *    verificador vive en una cookie.
 *  - `?token_hash=&type=` — la que sirve entre dispositivos (pedir desde la
 *    computadora y abrir el correo en el teléfono). Requiere cambiar la
 *    plantilla en el dashboard a `{{ .SiteURL }}/auth/callback?token_hash={{
 *    .TokenHash }}&type=recovery&next=/nueva-contrasena`.
 *
 * Una cuenta desactivada no entra por aquí: se cierra la sesión recién creada
 * y se explica en el login, igual que hace `loginAction`.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const next = searchParams.get('next');

  const back = (reason: string) => {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('reason', reason);
    const response = NextResponse.redirect(url);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  };

  const supabase = await createClient();

  let failed = true;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failed = Boolean(error);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    failed = Boolean(error);
  }
  if (failed) return back('link');

  const { data: active } = await supabase.rpc('is_active_user');
  if (!active) {
    await supabase.auth.signOut();
    return back('inactive');
  }

  // `next` viene de la URL: solo rutas internas absolutas.
  const url = request.nextUrl.clone();
  url.pathname = next && next.startsWith('/') && !next.startsWith('//') ? next : '/nueva-contrasena';
  url.search = '';
  const response = NextResponse.redirect(url);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
