'use client';

/**
 * Mapa de Google Maps embebido (`<iframe>` con `output=embed`, sin llave de
 * API): el punto del link si lo hay, o la dirección escrita con su código
 * postal. Solo se mira; el punto se fija pegando el link o desde Ubicaciones.
 *
 * `settleMs` espera a que el lugar deje de cambiar antes de recargar el iframe
 * (en un formulario, a que se termine de escribir). Sin lugar muestra `empty`.
 * En oscuro se invierte con el token `--map-filter`, como las teselas de
 * `MapCanvas`, sin clases `dark:`.
 */

import * as React from 'react';
import { MapPin } from 'lucide-react';

import { googleMapsEmbedUrl, type MapsPlace } from '@/lib/locations/model';
import { cn } from '@/lib/utils';

export function GoogleMapEmbed({
  place,
  title,
  settleMs = 0,
  empty,
  className,
}: {
  place: MapsPlace | null;
  /** Nombre accesible del iframe («Mapa de Abarrotes Doña Mary»). */
  title: string;
  settleMs?: number;
  /** Texto en el lugar del mapa mientras no hay qué enseñar. */
  empty?: string;
  className?: string;
}) {
  const src = place ? googleMapsEmbedUrl(place) : null;
  const settled = useSettled(src, settleMs);
  const shown = settleMs > 0 ? settled : src;

  return (
    <div className={cn('bg-muted relative h-48 overflow-hidden rounded-xl', className)}>
      {shown ? (
        <iframe
          src={shown}
          title={title}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
          className="absolute inset-0 size-full border-0 [filter:var(--map-filter)]"
        />
      ) : (
        <div className="text-muted-foreground flex size-full flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <MapPin className="size-5" strokeWidth={1.5} aria-hidden />
          {empty}
        </div>
      )}
    </div>
  );
}

/** El valor cuando lleva `ms` sin cambiar. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = React.useState(value);
  React.useEffect(() => {
    if (ms <= 0) return;
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
