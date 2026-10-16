'use client';

/**
 * M6 · Precios de un cliente en drawer (`Sheet sm:max-w-xl`): todas las
 * presentaciones activas por producto, con su lista y su costo a la vista, un
 * campo por precio y la ganancia en vivo (coral si queda debajo del costo).
 * Vacío = paga el precio de lista. «Copiar de…» llena los campos con los
 * precios de otro cliente (no guarda hasta «Guardar»). Solo manda lo que
 * cambió (`save_customer_prices`).
 */

import * as React from 'react';
import { Copy, Search } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatCurrency } from '@/lib/i18n/formatters';
import { saveCustomerPricesAction } from '@/lib/pricing/actions';
import { profitOf, type CustomerPrice, type PresentationOption } from '@/lib/pricing/model';

const FORM_ID = 'customer-prices-form';

type Values = Record<string, string>;

function toValues(prices: CustomerPrice[]): Values {
  return Object.fromEntries(prices.map((p) => [p.presentationId, String(p.price)]));
}

/** '' = sin precio propio; NaN = inválido. */
function parsePrice(value: string | undefined): number | null {
  const v = (value ?? '').trim();
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : Number.NaN;
}

export function CustomerPricesSheet({
  open,
  customer,
  presentations,
  prices,
  customers,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  customer: { id: string; name: string } | null;
  /** Presentaciones activas. */
  presentations: PresentationOption[];
  /** Precios propios de todos los clientes (los de este y los que se pueden copiar). */
  prices: CustomerPrice[];
  /** Nombres para «Copiar de…». */
  customers: { id: string; name: string }[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [changes, setChanges] = React.useState(0);

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!pending) onOpenChange(o);
      }}
    >
      <SheetContent className="gap-0 sm:max-w-xl">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {customer ? `Precios de ${customer.name}` : 'Precios del cliente'}
          </SheetTitle>
          <SheetDescription>
            Lo que dejes vacío lo paga a precio de lista. Al ajustar precios por costo, estos se
            mueven con él.
          </SheetDescription>
        </SheetHeader>

        {open && customer && (
          <PricesForm
            key={customer.id}
            customer={customer}
            presentations={presentations}
            prices={prices}
            customers={customers}
            onPending={setPending}
            onChanges={setChanges}
            onSaved={() => {
              onSaved();
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending || changes === 0}>
            {pending
              ? 'Guardando…'
              : changes === 0
                ? 'Guardar precios'
                : `Guardar ${changes} ${changes === 1 ? 'cambio' : 'cambios'}`}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function PricesForm({
  customer,
  presentations,
  prices,
  customers,
  onPending,
  onChanges,
  onSaved,
}: {
  customer: { id: string; name: string };
  presentations: PresentationOption[];
  prices: CustomerPrice[];
  customers: { id: string; name: string }[];
  onPending: (pending: boolean) => void;
  onChanges: (n: number) => void;
  onSaved: () => void;
}) {
  const initial = React.useMemo(
    () => toValues(prices.filter((p) => p.customerId === customer.id)),
    [prices, customer.id],
  );
  const [values, setValues] = React.useState<Values>(initial);
  const [query, setQuery] = React.useState('');
  const [touched, setTouched] = React.useState(false);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const activeIds = new Set(presentations.map((p) => p.id));
  const diff = presentations.flatMap((p) => {
    const before = parsePrice(initial[p.id]);
    const after = parsePrice(values[p.id]);
    return before === after ? [] : [{ presentationId: p.id, price: after }];
  });
  const invalid = diff.filter((d) => d.price !== null && !(d.price > 0));

  React.useEffect(() => onChanges(diff.length), [diff.length, onChanges]);

  // «Copiar de…»: los clientes con algún precio propio de lo que está activo.
  const sources = customers.filter(
    (c) =>
      c.id !== customer.id &&
      prices.some((p) => p.customerId === c.id && activeIds.has(p.presentationId)),
  );

  function copyFrom(sourceId: string) {
    const from = prices.filter((p) => p.customerId === sourceId && activeIds.has(p.presentationId));
    setValues((v) => ({ ...v, ...toValues(from) }));
    const name = customers.find((c) => c.id === sourceId)?.name ?? 'el cliente';
    toast.info(
      `Se copiaron ${from.length} ${from.length === 1 ? 'precio' : 'precios'} de ${name}. Revisa y guarda.`,
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (invalid.length > 0 || diff.length === 0) return;
    onPending(true);
    setAlert({ status: 'success' });
    const res = await saveCustomerPricesAction({ customerId: customer.id, prices: diff });
    onPending(false);
    if (!res.ok) {
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(
      res.data.changed === 1
        ? `Se actualizó 1 precio de ${customer.name}`
        : `Se actualizaron ${res.data.changed} precios de ${customer.name}`,
    );
    onSaved();
  }

  const needle = query.trim().toLowerCase();
  const visible = presentations.filter(
    (p) => !needle || `${p.productName} ${p.presentationName}`.toLowerCase().includes(needle),
  );
  const groups = new Map<string, PresentationOption[]>();
  for (const p of visible) groups.set(p.productName, [...(groups.get(p.productName) ?? []), p]);

  return (
    <form
      id={FORM_ID}
      onSubmit={submit}
      noValidate
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden
            className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            strokeWidth={1.5}
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar producto…"
            aria-label="Buscar producto"
            className="bg-bg-surface h-8 pl-8"
          />
        </div>
        {sources.length > 0 && (
          <Select value="" onValueChange={copyFrom}>
            <SelectTrigger size="sm" className="w-auto gap-1.5" aria-label="Copiar precios de">
              <Copy className="size-3.5" strokeWidth={1.5} />
              <SelectValue placeholder="Copiar de…" />
            </SelectTrigger>
            <SelectContent align="end">
              {sources.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {groups.size === 0 ? (
        <p className="text-text-tertiary py-8 text-center text-sm">
          {presentations.length === 0
            ? 'No hay productos activos.'
            : 'Sin productos con ese nombre.'}
        </p>
      ) : (
        [...groups.entries()].map(([productName, items]) => (
          <section key={productName}>
            <h4 className="text-text-secondary mb-1 text-xs font-semibold">{productName}</h4>
            <ul className="divide-border-subtle border-border-subtle divide-y border-y">
              {items.map((p) => {
                const raw = values[p.id] ?? '';
                const price = parsePrice(raw);
                const bad = price !== null && !(price > 0);
                const profit =
                  price !== null && price > 0 ? profitOf(price, p.purchasePrice) : null;
                return (
                  <li key={p.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-text-primary truncate text-sm font-semibold">
                        {p.presentationName}
                      </p>
                      <p className="text-text-tertiary truncate text-xs tabular-nums">
                        Lista {formatCurrency(p.generalPrice)}
                        {p.purchasePrice > 0 && ` · costo ${formatCurrency(p.purchasePrice)}`}
                      </p>
                    </div>
                    <div className="w-24 shrink-0 text-right text-xs tabular-nums sm:w-32">
                      {touched && bad ? (
                        <span className="text-destructive" role="alert">
                          Precio inválido
                        </span>
                      ) : price === null ? (
                        <span className="text-text-tertiary">Paga lista</span>
                      ) : profit === null ? null : profit < 0 ? (
                        <span className="text-destructive">Debajo del costo</span>
                      ) : (
                        <span className="text-text-secondary">Gana {formatCurrency(profit)}</span>
                      )}
                    </div>
                    <Input
                      value={raw}
                      onChange={(e) => setValues((v) => ({ ...v, [p.id]: e.target.value }))}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      placeholder={p.generalPrice.toFixed(2)}
                      aria-label={`Precio de ${p.productName} · ${p.presentationName}`}
                      aria-invalid={touched && bad}
                      className="h-9 w-28 shrink-0 text-right tabular-nums"
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      <ActionErrorAlert state={alert} />
    </form>
  );
}
