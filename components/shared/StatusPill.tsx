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
 * Fondo y texto de la pastilla teñida: el color del punto al 15 % y el texto en
 * su tono, arriba de 4.5:1 también sobre la fila seleccionada (`bg-muted`).
 */
const TINT: Record<Tone, string> = {
  success: 'bg-success-dot/15 text-success',
  info: 'bg-info-dot/15 text-info-foreground',
  warning: 'bg-destructive-dot/15 text-destructive-soft-foreground',
  danger: 'bg-destructive-dot/15 text-destructive-soft-foreground',
  neutral: 'bg-muted text-soft-foreground',
};

/**
 * Estado en una columna de tabla: punto + texto dentro de una pill. La forma
 * de pill es pedido de Alex para las tablas de pedidos (25/09/2026); con la
 * marca Doña Huevos (16/10/2026) el fondo es el neutro del `Badge` y el color
 * queda solo en el punto: Pastoreo y Achiote van como texto o puntos, y el
 * único relleno Yema de la vista es el botón primario.
 *
 * `tinted`: la pastilla toma el color de su estado (fondo y texto). Solo las
 * tablas de Cotizaciones y Pedidos, pedido de Alex del 28/10/2026
 * (`docs/01-sistema.md` §3.6); las demás siguen neutras.
 */
export function StatusPill({
  tone,
  tinted = false,
  children,
  className,
}: {
  tone: Tone;
  tinted?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Badge tone="neutral" className={cn('gap-1.5 font-semibold', tinted && TINT[tone], className)}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[tone])} />
      {children}
    </Badge>
  );
}
