import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

import type { Database } from '@/types/database';

import { readSupabaseEnv } from './env';

/**
 * Rutas sin sesión. `/design-system` es la referencia viva del kit; `/c` es la
 * página pública de cotización (por token) y `/api/quotes` su PDF, que valida
 * por sí mismo sesión o token. `/recuperar` pide el correo de recuperación y
 * `/auth/callback` canja el enlace: las dos ocurren justamente sin sesión.
 * `/nueva-contrasena` NO va aquí: llega con la sesión que dejó el enlace.
 */
const PUBLIC_PREFIXES = [
  '/login',
  '/recuperar',
  '/auth',
  '/design-system',
  '/api/health',
  '/c',
  '/api/quotes',
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Refresca la sesión de Supabase en cada petición, reescribe las cookies en
 * la respuesta y aplica el guard de autenticación: sin sesión → /login (con
 * `next`); con sesión en /login → /. El perfil activo y los permisos se
 * validan en el layout del dashboard y en cada action.
 *
 * Sin variables de entorno la app sigue sirviendo (sin sesión): así un
 * despliegue sin configurar no cae en 500 y `/api/health` puede avisar.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const env = readSupabaseEnv();
  if (!env) return response;

  const supabase = createServerClient<Database>(env.url, env.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Verifica la firma del token y lo renueva si expiró. No usar getSession()
  // aquí: no valida la firma. No poner lógica entre createServerClient y esta
  // llamada, o los cierres de sesión se vuelven impredecibles.
  const { data } = await supabase.auth.getClaims();
  const isAuthenticated = Boolean(data?.claims?.sub);

  const { pathname, search } = request.nextUrl;

  // Una redirección crea otra respuesta: hay que copiarle las cookies que el
  // refresco de sesión haya escrito, o el navegador se queda con el token viejo.
  const redirectTo = (url: URL) => {
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  };

  if (!isAuthenticated && !isPublicPath(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    if (pathname !== '/') url.searchParams.set('next', pathname + search);
    return redirectTo(url);
  }

  if (isAuthenticated && pathname === '/login') {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return redirectTo(url);
  }

  return response;
}
