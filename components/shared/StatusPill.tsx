import { Badge, type BadgeTone } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/** Color del punto por tono; el fondo de la pill es neutro y el texto lleva el tono. */
const DOT: Record<Exclude<BadgeTone, 'brand'>, string> = {
  success: 'bg-success-dot',
  info: 'bg-info',
  warning: 'bg-warning',
  danger: 'bg-danger',
  neutral: 'bg-text-tertiary',
};

/**
 * Estado en una columna de tabla: punto + texto dentro de la pill del kit
 * (`Badge`), la misma que usa la ficha. Ventas y Cotizaciones.
 */
export function StatusPill({
  tone,
  children,
  className,
}: {
  tone: Exclude<BadgeTone, 'brand'>;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Badge tone={tone} className={cn('gap-1.5', className)}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[tone])} />
      {children}
    </Badge>
  );
}
