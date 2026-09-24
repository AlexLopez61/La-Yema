'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Button } from '@/components/ui/button';
import { ConvertQuoteModal } from '@/components/quotes/ConvertQuoteModal';
import { pendingCustomerQuotesAction } from '@/lib/quotes/pendingActions';
import { formatCurrency, formatDate, formatNumber } from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import type { QuoteRow } from '@/lib/quotes/model';

/** Remount for each customer so old results can never belong to the new selection. */
export function PendingCustomerQuotes({
  customerId,
  warehouses,
  defaultWarehouseId,
  canConvert,
  canEdit,
}: {
  customerId: string;
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  canConvert: boolean;
  canEdit: boolean;
}) {
  const [result, setResult] = React.useState<{ quotes: QuoteRow[]; hasMore: boolean } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [retry, setRetry] = React.useState(0);
  const [selected, setSelected] = React.useState<QuoteRow | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    pendingCustomerQuotesAction(customerId)
      .then((response) => {
        if (cancelled) return;
        if (response.ok) {
          setResult(response.data);
          setError(null);
        } else setError(response.error);
      })
      .catch(() => {
        if (!cancelled) setError('No pudimos consultar las cotizaciones pendientes.');
      });
    return () => {
      cancelled = true;
    };
  }, [customerId, retry]);

  if (error)
    return (
      <div role="status" className="text-warning-text text-sm">
        {error}{' '}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setError(null);
            setRetry((n) => n + 1);
          }}
        >
          Reintentar
        </Button>
      </div>
    );
  if (!result)
    return (
      <p role="status" className="text-text-tertiary text-xs">
        Consultando cotizaciones del cliente…
      </p>
    );
  if (!result.quotes.length) return null;

  return (
    <section
      className="border-border-subtle bg-bg-overlay space-y-3 rounded-xl border p-4"
      aria-label="Cotizaciones pendientes del cliente"
    >
      <div>
        <h3 className="text-sm font-medium">Este cliente tiene cotizaciones pendientes</h3>
        <p className="text-text-secondary mt-1 text-xs">
          Revisa si alguna corresponde a esta compra. Puedes confirmar esa misma nota o continuar
          con una nueva.
        </p>
        {result.hasMore && (
          <p className="text-text-tertiary mt-1 text-xs">Se muestran las 20 más recientes.</p>
        )}
      </div>
      <div className="max-h-80 space-y-2 overflow-y-auto">
        {result.quotes.map((quote) => (
          <details key={quote.id} className="bg-bg-surface rounded-lg p-3">
            <summary className="cursor-pointer text-sm">
              <span className="font-mono">{quote.folio}</span> · {formatDate(quote.date)} ·{' '}
              {formatCurrency(quote.total)}
              {quote.status === 'vencida' && <span className="text-warning-text"> · Vencida</span>}
            </summary>
            <ul className="text-text-secondary my-3 space-y-1 text-xs">
              {quote.lines.map((line) => (
                <li key={line.id}>
                  {formatNumber(line.qty)} × {line.product.name} · {line.presentation.name} —{' '}
                  {formatCurrency(line.subtotal)}
                </li>
              ))}
            </ul>
            <p className="text-text-tertiary mb-3 text-xs">
              Vigencia: {formatDate(quote.validUntil)}
              {quote.globalDiscount > 0 && ` · Descuento: ${formatCurrency(quote.globalDiscount)}`}
            </p>
            {quote.notes && (
              <p className="text-text-secondary mb-3 whitespace-pre-wrap text-xs">{quote.notes}</p>
            )}
            {canConvert && quote.status !== 'vencida' && (
              <Button
                type="button"
                size="sm"
                disabled={!warehouses.length}
                onClick={() => setSelected(quote)}
              >
                Usar esta cotización
              </Button>
            )}
            {quote.status === 'vencida' && (
              <p className="text-text-secondary text-xs">
                Renueva su vigencia antes de confirmarla.
                {canEdit && (
                  <>
                    {' '}
                    <Link className="underline" href={`/cotizaciones/${quote.id}/editar` as Route}>
                      Editar cotización
                    </Link>
                  </>
                )}
              </p>
            )}
            {canConvert && !warehouses.length && (
              <p className="text-warning-text mt-2 text-xs">
                Necesitas un almacén activo para confirmar la venta.
              </p>
            )}
          </details>
        ))}
      </div>
      {selected && (
        <ConvertQuoteModal
          quote={selected}
          warehouses={warehouses}
          defaultWarehouseId={defaultWarehouseId}
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        />
      )}
    </section>
  );
}
