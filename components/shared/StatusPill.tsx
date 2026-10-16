import { Badge, type BadgeTone } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type Tone = Exclude<BadgeTone, 'brand'>;

/** Color del punto por tono. */
const DOT: Record<Tone, string> = {
  success: 'bg-success-dot',
  info: 'bg-info-dot',
  warning: 'bg-destructive-dot',
  danger: 'bg-destructive-dot',
  neutral: 'bg-text-tertiary',
};

/**
 * Estado en una columna de tabla: punto + texto dentro de una pill. La forma
 * de pill es pedido de Alex para las tablas de pedidos (25/09/2026); con la
 * marca Doña Huevos (16/10/2026) el fondo es el neutro del `Badge` y el color
 * queda solo en el punto: Pastoreo y Achiote van como texto o puntos, y el
 * único relleno Yema de la vista es el botón primario.
 */
export function StatusPill({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Badge tone="neutral" className={cn('gap-1.5 font-semibold', className)}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[tone])} />
      {children}
    </Badge>
  );
}
