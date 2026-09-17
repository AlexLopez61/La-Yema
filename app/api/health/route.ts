import { NextResponse } from 'next/server';
import { readSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

type Health = {
  ok: boolean;
  app: string;
  supabase: 'ok' | 'sin-configurar' | 'error';
  detail?: string;
  checkedAt: string;
};

const APP = 'la-yema-app';

/**
 * GET /api/health · comprobación del despliegue: la app responde y puede
 * hablar con Supabase con las variables configuradas. No expone datos: la
 * consulta es un conteo `head` sobre una tabla con RLS y sin políticas.
 */
export async function GET() {
  const checkedAt = new Date().toISOString();

  if (!readSupabaseEnv()) {
    return NextResponse.json<Health>(
      {
        ok: false,
        app: APP,
        supabase: 'sin-configurar',
        detail: 'Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.',
        checkedAt,
      },
      { status: 503 },
    );
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from('folio_counters')
      .select('prefix', { count: 'exact', head: true });

    if (error) {
      return NextResponse.json<Health>(
        { ok: false, app: APP, supabase: 'error', detail: error.message, checkedAt },
        { status: 503 },
      );
    }
    return NextResponse.json<Health>({ ok: true, app: APP, supabase: 'ok', checkedAt });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return NextResponse.json<Health>(
      { ok: false, app: APP, supabase: 'error', detail, checkedAt },
      { status: 503 },
    );
  }
}
