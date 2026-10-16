'use client';

/**
 * «Último pedido» del cliente bajo el buscador de la nota: qué llevó la última
 * vez y un «Repetir» que llena los renglones (el precio se vuelve a resolver
 * con el de hoy). Solo lectura; sin ventas anteriores no se muestra.
 */

import * as React from 'react';
import { RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { formatDate, formatNumber } from '@/lib/i18n/formatters';
import { getLastOrderAction } from '@/lib/sales/actions';

type LastOrder = {
  folio: string;
  date: string;
  lines: { presentationId: string; qty: number; label: string }[];
};

export function LastOrderHint({
  customerId,
  availableIds,
  onRepeat,
}: {
  customerId: string;
  /** Presentaciones activas: lo que ya no se vende no se repite. */
  availableIds: Set<string>;
  onRepeat: (lines: { presentationId: string; qty: number }[]) => void;
}) {
  const [order, setOrder] = React.useState<LastOrder | null>(null);

  React.useEffect(() => {
    let alive = true;
    void getLastOrderAction(customerId).then((res) => {
      if (alive) setOrder(res.ok ? res.data : null);
    });
    return () => {
      alive = false;
    };
  }, [customerId]);

  if (!order || order.lines.length === 0) return null;
  const repeatable = order.lines.filter((l) => availableIds.has(l.presentationId));

  return (
    <div className="text-text-secondary animate-in fade-in-0 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm duration-300">
      <span className="min-w-0">
        <span className="text-text-primary font-semibold">Último pedido</span>
        <span className="tabular-nums">
          {' '}
          · {formatDate(order.date)} ·{' '}
          {order.lines.map((l) => `${formatNumber(l.qty)} × ${l.label}`).join(' · ')}
        </span>
      </span>
      {repeatable.length > 0 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            onRepeat(repeatable.map(({ presentationId, qty }) => ({ presentationId, qty })))
          }
        >
          <RotateCcw className="size-3.5" strokeWidth={1.5} />
          Repetir
        </Button>
      )}
    </div>
  );
}
