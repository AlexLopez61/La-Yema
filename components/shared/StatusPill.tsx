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
 * Fondo teñido con el color del punto (el mismo token con transparencia, así
 * sirve en claro y oscuro) y texto en su tono. Neutro se queda como el
 * `Badge` del kit.
 */
const TINT: Record<Tone, string> = {
  success: 'bg-success-dot/15 text-success',
  info: 'bg-info-dot/15 text-info-text',
  warning: 'bg-destructive-dot/15 text-destructive',
  danger: 'bg-destructive-dot/15 text-destructive',
  neutral: '',
};

/**
 * Estado en una columna de tabla: punto + texto dentro de una pill teñida con
 * el color del estado. Pedido de Alex para las tablas de pedidos (se aparta de
 * §4.2: menta y coral solo como texto o puntos).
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
    <Badge tone={tone} className={cn('gap-1.5 font-medium', TINT[tone], className)}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT[tone])} />
      {children}
    </Badge>
  );
}
