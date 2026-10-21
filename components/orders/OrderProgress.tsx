import { Check } from 'lucide-react';

import { PanelSubCard } from '@/components/shared/DetailPanel';
import { nextStep, orderSteps, type OrderRow, type StepState } from '@/lib/orders/model';
import { cn } from '@/lib/utils';

const BAR: Record<StepState, string> = {
  done: 'bg-foreground',
  current: 'bg-muted-foreground/40',
  problem: 'bg-muted-foreground/40',
  todo: 'bg-border',
};

/**
 * Avance del pedido en la ficha: Cotizado → Confirmado → Entregado → Cobrado,
 * en tinta (sin azul: no es una acción), con lo que toca hacer. Los problemas
 * (vencida, entrega atrasada, cobro atrasado) van como texto en coral.
 * `next` reemplaza «Siguiente» (el portal se lo dice al vendedor, no a la oficina).
 */
export function OrderProgress({
  order,
  today,
  next: nextOverride,
}: {
  order: OrderRow;
  today: string;
  next?: string | null;
}) {
  const steps = orderSteps(order, today);
  if (!steps) return null;
  const next = nextOverride === undefined ? nextStep(order, today) : nextOverride;

  return (
    <PanelSubCard title="Avance del pedido">
      <ol className="mt-1 grid grid-cols-4 gap-2" aria-label="Avance del pedido">
        {steps.map((step) => (
          <li
            key={step.key}
            className="min-w-0"
            aria-current={step.state === 'current' ? 'step' : undefined}
          >
            <div className={cn('h-1 rounded-full', BAR[step.state])} />
            <p className="mt-2 flex items-center gap-1 text-xs font-semibold">
              {step.state === 'done' && (
                <Check aria-hidden className="text-foreground size-3 shrink-0" strokeWidth={2} />
              )}
              <span
                className={cn(
                  'truncate',
                  step.state === 'todo' ? 'text-muted-foreground' : 'text-foreground',
                )}
              >
                {step.label}
              </span>
            </p>
            {step.caption && (
              <p
                className={cn(
                  'mt-0.5 truncate text-xs tabular-nums',
                  step.state === 'problem' ? 'text-destructive' : 'text-muted-foreground',
                )}
                title={step.caption}
              >
                {step.caption}
              </p>
            )}
            <span className="sr-only">
              {step.state === 'done'
                ? 'hecho'
                : step.state === 'current'
                  ? 'en curso'
                  : step.state === 'problem'
                    ? 'con problema'
                    : 'pendiente'}
            </span>
          </li>
        ))}
      </ol>
      {order.stage === 'cerrado' && (
        <p className="text-soft-foreground mt-3 text-sm">
          <span className="text-foreground font-semibold">Pedido cerrado: </span>
          entregado y cobrado.
        </p>
      )}
      {next && (
        <p className="text-soft-foreground mt-3 text-sm">
          <span className="text-foreground font-semibold">Siguiente: </span>
          {next}
        </p>
      )}
    </PanelSubCard>
  );
}
