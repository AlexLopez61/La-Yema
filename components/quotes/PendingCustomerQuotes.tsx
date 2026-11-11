'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { DisclosureRow } from '@/components/patterns/DisclosureRow';
import { Button } from '@/components/ui/button';
import { ConvertQuoteModal } from '@/components/quotes/ConvertQuoteModal';
import { pendingCustomerQuotesAction } from '@/lib/quotes/pendingActions';
import { formatCurrency, formatDate, formatNumber } from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import { acceptedInTime, type QuoteRow } from '@/lib/quotes/model';
import type { NoteCustomerCredit } from '@/lib/sales/model';

/** Vencida sin que el cliente la aceptara a tiempo: ya no se confirma, se renueva. */
function expiredOf(quote: QuoteRow): boolean {
  return quote.status === 'vencida' && !acceptedInTime(quote);
}

/** Remount for each customer so old results can never belong to the new selection. */
export function PendingCustomerQuotes({
  customerId,
  warehouses,
  defaultWarehouseId,
  canSell,
  canEdit,
  credit,
  canExceedCredit,
  zones,
}: {
  customerId: string;
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  /** Confirmar una cotización es vender (`ventas.crear`). */
  canSell: boolean;
  canEdit: boolean;
  credit: NoteCustomerCredit | undefined;
  canExceedCredit: boolean;
  zones: { id: string; name: string }[];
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
        <h3 className="text-sm font-semibold">Este cliente tiene cotizaciones pendientes</h3>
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
          <DisclosureRow
            key={quote.id}
            title={quote.folio}
            // El importe va aparte y a la derecha: en celular la fecha cede y el
            // monto nunca sale cortado («$800.0…»).
            summary={
              <>
                <span className="text-text-secondary min-w-0 truncate font-normal tabular-nums">
                  {formatDate(quote.date)}
                  {expiredOf(quote) && <span className="text-warning-text"> · vencida</span>}
                </span>
                <span className="text-text-secondary ml-auto shrink-0 font-normal tabular-nums">
                  {formatCurrency(quote.total)}
                </span>
              </>
            }
            persistentBadge
            className="bg-bg-surface rounded-lg"
            triggerClassName="px-3 py-2.5 font-semibold"
          >
            <div className="px-3 pb-3">
              <ul className="text-text-secondary mb-3 space-y-1 text-xs">
                {quote.lines.map((line) => (
                  <li key={line.id}>
                    {formatNumber(line.qty)} × {line.product.name} · {line.presentation.name} —{' '}
                    {formatCurrency(line.subtotal)}
                  </li>
                ))}
              </ul>
              <p className="text-text-tertiary mb-3 text-xs">
                Vigencia: {formatDate(quote.validUntil)}
                {quote.globalDiscount > 0 &&
                  ` · Descuento: ${formatCurrency(quote.globalDiscount)}`}
              </p>
              {quote.notes && (
                <p className="text-text-secondary mb-3 text-xs whitespace-pre-wrap">
                  {quote.notes}
                </p>
              )}
              {canSell && !expiredOf(quote) && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!warehouses.length}
                  onClick={() => setSelected(quote)}
                >
                  Confirmar esta cotización
                </Button>
              )}
              {expiredOf(quote) && (
                <p className="text-text-secondary text-xs">
                  Ya venció: renuévala con los precios de hoy para confirmarla.
                  {canEdit && (
                    <>
                      {' '}
                      <Link
                        className="text-link underline underline-offset-2 hover:decoration-2"
                        href={`/cotizaciones/${quote.id}/editar` as Route}
                      >
                        Renovar
                      </Link>
                    </>
                  )}
                </p>
              )}
              {canSell && !warehouses.length && (
                <p className="text-warning-text mt-2 text-xs">
                  Necesitas un almacén activo para confirmar la venta.
                </p>
              )}
            </div>
          </DisclosureRow>
        ))}
      </div>
      {selected && (
        <ConvertQuoteModal
          quote={selected}
          warehouses={warehouses}
          defaultWarehouseId={defaultWarehouseId}
          credit={credit}
          canExceedCredit={canExceedCredit}
          zones={zones}
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        />
      )}
    </section>
  );
}
