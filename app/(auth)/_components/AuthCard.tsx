/**
 * Tarjeta de las pantallas de acceso: título, una línea de contexto y el
 * formulario. Misma medida en las tres (`max-w-sm`) para que al pasar de una a
 * otra no salte nada.
 */

import { CircleCheck } from 'lucide-react';

import { DETAIL_CARD_CLASS } from '@/components/shared/detailCardClass';
import { cn } from '@/lib/utils';

export function AuthCard({
  titleId,
  title,
  description,
  children,
  footer,
}: {
  titleId: string;
  title: string;
  description: React.ReactNode;
  children: React.ReactNode;
  /** Línea de abajo, fuera del formulario (volver al login, pedir otro correo). */
  footer?: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        DETAIL_CARD_CLASS,
        'animate-in fade-in-0 slide-in-from-bottom-1 w-full max-w-sm p-6 duration-300 motion-reduce:animate-none',
      )}
    >
      <h1 id={titleId} className="text-text-primary text-lg font-semibold">
        {title}
      </h1>
      <p className="text-text-secondary mt-1 text-sm">{description}</p>
      {children}
      {footer && <div className="mt-6 text-center text-sm">{footer}</div>}
    </section>
  );
}

/**
 * Aviso del formulario. El error va en el bloque `destructive-soft`, el único
 * relleno que el kit permite para avisos (§4.2); la confirmación va como punto
 * + texto en Pastoreo, porque Pastoreo y Achiote solo se usan así.
 */
export function AuthNotice({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'success';
  children: React.ReactNode;
}) {
  if (tone === 'success') {
    return (
      <p role="status" className="text-success flex items-start gap-2 text-sm">
        <CircleCheck className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden />
        <span>{children}</span>
      </p>
    );
  }
  return (
    <p
      role="alert"
      className="bg-destructive-soft text-destructive-soft-foreground rounded-md px-3 py-2 text-sm"
    >
      {children}
    </p>
  );
}
