import { FileText, HandCoins, Receipt, TriangleAlert, Truck, type LucideIcon } from 'lucide-react';

import { PanelSubCard } from '@/components/shared/DetailPanel';
import { formatDateTime } from '@/lib/i18n/formatters';
import {
  collapseTimeline,
  describeEvent,
  eventActor,
  type TimelineEvent,
  type TimelineKind,
} from '@/lib/orders/model';
import { cn } from '@/lib/utils';

const ICON: Record<TimelineKind, LucideIcon> = {
  quote: FileText,
  sale: Receipt,
  payment: HandCoins,
  delivery: Truck,
  problem: TriangleAlert,
};

/**
 * Historial del pedido (`order_timeline`): qué pasó, quién y cuándo, lo más
 * reciente arriba. Junta la cotización y todas sus ventas, incluidas las
 * canceladas.
 */
export function OrderTimeline({
  events,
  onDeliveryFolio = null,
}: {
  events: TimelineEvent[];
  /** Folio de la venta vigente si se cobra contra entrega. */
  onDeliveryFolio?: string | null;
}) {
  const shown = collapseTimeline(events);
  return (
    <PanelSubCard title="Historial">
      {shown.length === 0 ? (
        <p className="text-muted-foreground mt-1 text-sm">Sin movimientos registrados.</p>
      ) : (
        <ol className="relative mt-2 space-y-4">
          <span
            aria-hidden
            className="bg-border absolute top-3.5 bottom-3.5 left-3.5 w-px -translate-x-1/2"
          />
          {shown.map((event, index) => {
            const { title, detail, kind } = describeEvent(event, onDeliveryFolio);
            const Icon = ICON[kind];
            return (
              <li key={`${event.at}-${index}`} className="relative flex gap-3">
                <span
                  className={cn(
                    'bg-muted relative grid size-7 shrink-0 place-items-center rounded-full',
                    kind === 'problem' ? 'text-destructive' : 'text-soft-foreground',
                  )}
                >
                  <Icon aria-hidden className="size-3.5" strokeWidth={1.5} />
                </span>
                <div className="min-w-0 pt-0.5">
                  <p className="text-foreground text-sm font-semibold">{title}</p>
                  {detail && <p className="text-soft-foreground text-xs tabular-nums">{detail}</p>}
                  <p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
                    {eventActor(event)} · {formatDateTime(event.at)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </PanelSubCard>
  );
}
