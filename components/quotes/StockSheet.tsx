'use client';

/**
 * M6 · «Ver existencias» desde la nota: todo lo que hay en la bodega de
 * origen, por producto (en unidad base) y cuántas presentaciones completas
 * alcanza cada una. Con buscador. Solo lectura; lo que ya lleva la nota se
 * resta en «quedan».
 */

import * as React from 'react';
import { Search } from 'lucide-react';

import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatNumber } from '@/lib/i18n/formatters';
import type { PresentationOption } from '@/lib/pricing/model';
import { unitLabel } from '@/lib/products/model';
import { presentationCount, type OriginStock } from '@/components/quotes/NoteProducts';
import { cn } from '@/lib/utils';

export function StockSheet({
  open,
  onOpenChange,
  stock,
  presentations,
  neededByProduct,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stock: OriginStock;
  presentations: PresentationOption[];
  /** Lo que ya lleva la nota, por producto, en unidad base. */
  neededByProduct: Record<string, number>;
}) {
  const [query, setQuery] = React.useState('');
  const needle = query.trim().toLowerCase();

  const products = React.useMemo(() => {
    const byId = new Map<
      string,
      { id: string; name: string; baseUnit: string; items: PresentationOption[] }
    >();
    for (const p of presentations) {
      const g = byId.get(p.productId) ?? {
        id: p.productId,
        name: p.productName,
        baseUnit: p.baseUnit,
        items: [],
      };
      g.items.push(p);
      byId.set(p.productId, g);
    }
    return [...byId.values()]
      .map((g) => ({ ...g, items: [...g.items].sort((a, b) => b.factor - a.factor) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [presentations]);

  const shown = products.filter(
    (g) =>
      !needle ||
      `${g.name} ${g.items.map((i) => i.presentationName).join(' ')}`
        .toLowerCase()
        .includes(needle),
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-md">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            Existencias en {stock.originName}
          </SheetTitle>
          <SheetDescription>
            Lo que hay hoy y cuántas presentaciones completas alcanzan.
          </SheetDescription>
        </SheetHeader>
        <div className="border-border-subtle border-b px-6 py-3">
          <div className="relative">
            <Search
              aria-hidden
              className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
              strokeWidth={1.5}
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar producto…"
              aria-label="Buscar existencias"
              className="h-8 pl-8"
            />
          </div>
        </div>
        <ul className="divide-border-subtle min-h-0 flex-1 divide-y overflow-y-auto">
          {shown.length === 0 && (
            <li className="text-text-tertiary px-6 py-8 text-center text-sm">
              Sin productos con ese nombre.
            </li>
          )}
          {shown.map((g) => {
            const available = stock.byProduct[g.id] ?? 0;
            const needed = neededByProduct[g.id] ?? 0;
            const left = available - needed;
            return (
              <li key={g.id} className="px-6 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-text-primary text-sm font-medium">{g.name}</span>
                  <span
                    className={cn(
                      'text-sm tabular-nums',
                      available <= 0 ? 'text-text-disabled' : 'text-text-primary',
                    )}
                  >
                    {formatNumber(available)} {unitLabel(g.baseUnit, available)}
                  </span>
                </div>
                {needed > 0 && (
                  <p
                    className={cn(
                      'text-right text-xs tabular-nums',
                      left < 0 ? 'text-destructive' : 'text-text-tertiary',
                    )}
                  >
                    {left < 0
                      ? `La nota pide ${formatNumber(needed)}: faltan ${formatNumber(-left)}`
                      : `Con esta nota quedan ${formatNumber(left)}`}
                  </p>
                )}
                <ul className="mt-1.5 space-y-1">
                  {g.items.map((p) => (
                    <li
                      key={p.id}
                      className="text-text-secondary flex items-center justify-between gap-3 text-xs tabular-nums"
                    >
                      <span>
                        {p.presentationName} · {formatNumber(p.factor)}{' '}
                        {unitLabel(p.baseUnit, p.factor)}
                      </span>
                      <span>
                        {presentationCount(p, Math.floor(Math.max(available, 0) / p.factor))}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
