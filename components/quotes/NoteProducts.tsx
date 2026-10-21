'use client';

/**
 * Productos de la nota por renglones: Producto (buscador) · Cantidad ·
 * Existencia · Precio unitario · Desc. % · Importe.
 *
 * El buscador filtra por producto o presentación y cada opción trae cuántas
 * hay en la bodega y el precio para este cliente; lo que no tiene existencia
 * va al final y no se puede elegir. En una venta, la columna Existencia dice
 * cuántas hay de esa presentación y cuántas quedan después de la nota (sumando
 * los renglones del mismo producto) y se marca si no alcanza. Bajo el precio:
 * «Precio de lista» cuando el cliente no tiene precio propio de esa
 * presentación, «Debajo de tu costo» si el precio no lo cubre y, en un precio
 * manual, «Guardar para este cliente» (`precios.editar`). «Ver existencias»
 * abre todo lo de la bodega en un panel (`StockSheet`). Una presentación que
 * salió del catálogo (`retired`) se queda en el renglón que ya la traía, con
 * «Ya no está en el catálogo», y el buscador no la ofrece.
 */

import * as React from 'react';
import { Check, ChevronsUpDown, Plus, RotateCcw, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { lineTotal, type PriceSource } from '@/lib/finance/pricing';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import type { PresentationOption } from '@/lib/pricing/model';
import { unitLabel } from '@/lib/products/model';
import type { QuoteLineValues } from '@/lib/quotes/formValues';
import { cn } from '@/lib/utils';

type LineErrors = Partial<Record<keyof QuoteLineValues, { message?: string }>>;

export type CatalogPrice = { price: number; source: PriceSource };
export type OriginStock = { byProduct: Record<string, number>; originName: string };

const GRID_STOCK = 'sm:grid-cols-[minmax(0,1fr)_76px_128px_112px_64px_104px_32px]';
const GRID_PLAIN = 'sm:grid-cols-[minmax(0,1fr)_76px_112px_64px_104px_32px]';

/** «20 cajas» en la unidad de la presentación. */
export function presentationCount(p: PresentationOption, n: number): string {
  return `${formatNumber(n)} ${unitLabel(p.presentationName, n).toLowerCase()}`;
}

export function NoteProducts({
  presentations,
  lines,
  lineErrors,
  catalogPrices,
  canChangePrice,
  hasCustomer,
  canSavePrice,
  stock,
  onSelect,
  onAddRow,
  onQty,
  onRemove,
  onPriceInput,
  onResetPrice,
  onDiscount,
  onSavePrice,
}: {
  presentations: PresentationOption[];
  lines: QuoteLineValues[];
  lineErrors: (LineErrors | undefined)[];
  /** Precio por presentación para este cliente (cantidad 1). */
  catalogPrices: Record<string, CatalogPrice>;
  canChangePrice: boolean;
  /** Hay cliente elegido: sin precio propio se avisa «Precio de lista». */
  hasCustomer: boolean;
  /** `precios.editar`: un precio manual se puede guardar como precio del cliente. */
  canSavePrice: boolean;
  /** Solo en una venta con `inventario.ver`: existencia por producto en la bodega de origen. */
  stock: OriginStock | null;
  onSelect: (index: number, presentationId: string) => void;
  onAddRow: () => void;
  onQty: (index: number, qty: string) => void;
  onRemove: (index: number) => void;
  onPriceInput: (index: number, value: string) => void;
  onResetPrice: (index: number) => void;
  onDiscount: (index: number, value: string) => void;
  onSavePrice: (index: number, save: boolean) => void;
}) {
  const [openRow, setOpenRow] = React.useState<number | null>(null);
  const grid = stock ? GRID_STOCK : GRID_PLAIN;

  const byId = React.useMemo(() => new Map(presentations.map((p) => [p.id, p])), [presentations]);
  const neededBy = (productId: string) =>
    lines.reduce((sum, l) => {
      const p = byId.get(l.presentationId);
      const qty = Number(l.qty);
      return p && p.productId === productId && qty > 0 ? sum + qty * p.factor : sum;
    }, 0);
  const chosen = new Set(lines.map((l) => l.presentationId).filter(Boolean));
  const canAddMore = presentations.some((p) => !p.retired && !chosen.has(p.id));

  return (
    <div>
      <div
        className={cn('text-muted-foreground hidden gap-x-3 border-b pb-2 text-xs sm:grid', grid)}
      >
        <span>Producto</span>
        <span>Cantidad</span>
        {stock && <span>Existencia</span>}
        <span>Precio unitario</span>
        <span>Desc. %</span>
        <span className="text-right">Importe</span>
        <span className="sr-only">Quitar</span>
      </div>

      <ul className="divide-y">
        {lines.map((line, index) => {
          const p = byId.get(line.presentationId);
          const errors = lineErrors[index];
          const qty = Number(line.qty);
          const amount = lineTotal({
            qty,
            unitPrice: Number(line.unitPrice),
            lineDiscountPct: Number(line.lineDiscountPct),
          });
          const source: PriceSource | '' = line.manual ? 'manual' : line.autoSource;
          const available = p && stock ? (stock.byProduct[p.productId] ?? 0) : null;
          const needed = p ? neededBy(p.productId) : 0;
          const short = available !== null && needed > available;
          return (
            <li
              key={index}
              className={cn('grid grid-cols-2 gap-x-3 gap-y-2 py-3 sm:items-start', grid)}
            >
              <div className="col-span-2 min-w-0 space-y-1 sm:col-span-1">
                <PresentationPicker
                  index={index}
                  value={line.presentationId}
                  presentations={presentations}
                  chosen={chosen}
                  catalogPrices={catalogPrices}
                  stock={stock}
                  invalid={Boolean(errors?.presentationId)}
                  open={openRow === index}
                  onOpenChange={(o) => setOpenRow(o ? index : null)}
                  onSelect={(id) => {
                    onSelect(index, id);
                    setOpenRow(null);
                  }}
                />
                <Hint
                  error={errors?.presentationId?.message}
                  text={p?.retired ? 'Ya no está en el catálogo' : undefined}
                />
              </div>

              <div className="space-y-1">
                <span className="text-muted-foreground text-xs sm:hidden">Cantidad</span>
                <Input
                  value={line.qty}
                  onChange={(e) => onQty(index, e.target.value)}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  placeholder="0"
                  aria-label={`Cantidad del renglón ${index + 1}`}
                  aria-invalid={Boolean(errors?.qty) || short}
                  className="tabular-nums"
                />
                <Hint error={errors?.qty?.message} />
              </div>

              {stock && (
                <div className="flex min-h-9 flex-col justify-center text-xs tabular-nums">
                  <span className="text-muted-foreground sm:hidden">Existencia</span>
                  {!p || available === null ? (
                    <span className="text-text-tertiary">—</span>
                  ) : short ? (
                    <span className="text-destructive" role="alert">
                      No alcanza · hay{' '}
                      {presentationCount(p, Math.floor(Math.max(available, 0) / p.factor))}
                    </span>
                  ) : (
                    <>
                      <span className="text-text-primary text-sm">
                        {presentationCount(p, Math.floor(available / p.factor))}
                      </span>
                      {qty > 0 && (
                        <span className="text-text-tertiary">
                          quedan {formatNumber(Math.floor((available - needed) / p.factor))}
                        </span>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <span className="text-muted-foreground text-xs sm:hidden">Precio</span>
                {canChangePrice ? (
                  <Input
                    value={line.unitPrice}
                    onChange={(e) => onPriceInput(index, e.target.value)}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    placeholder="0.00"
                    aria-label={`Precio unitario del renglón ${index + 1}`}
                    aria-invalid={Boolean(errors?.unitPrice)}
                    className="tabular-nums"
                  />
                ) : (
                  <p className="text-foreground flex h-9 items-center text-sm font-semibold tabular-nums">
                    {line.unitPrice ? formatCurrency(Number(line.unitPrice)) : '—'}
                  </p>
                )}
                {errors?.unitPrice?.message ? (
                  <Hint error={errors.unitPrice.message} />
                ) : line.manual ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onResetPrice(index)}
                      className="text-muted-foreground hover:text-foreground focus-visible:shadow-focus inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs transition-colors duration-150 outline-none"
                    >
                      <RotateCcw className="size-3" strokeWidth={1.5} />
                      Manual · volver a {formatCurrency(Number(line.autoPrice))}
                    </button>
                    {canSavePrice && hasCustomer && Number(line.unitPrice) > 0 && (
                      <label className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-1.5 text-xs transition-colors duration-150">
                        <Checkbox
                          checked={Boolean(line.savePrice)}
                          onCheckedChange={(c) => onSavePrice(index, c === true)}
                          aria-label={`Guardar el precio del renglón ${index + 1} para este cliente`}
                        />
                        Guardar para este cliente
                      </label>
                    )}
                  </>
                ) : source === 'general' && hasCustomer ? (
                  <Hint text="Precio de lista" />
                ) : null}
                {p && belowCost(Number(line.unitPrice), p.purchasePrice) && (
                  <Hint error="Debajo de tu costo" />
                )}
              </div>

              <div className="space-y-1">
                <span className="text-muted-foreground text-xs sm:hidden">Desc. %</span>
                <Input
                  value={line.lineDiscountPct}
                  onChange={(e) => onDiscount(index, e.target.value)}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="0.01"
                  placeholder="0"
                  aria-label={`Descuento del renglón ${index + 1}`}
                  aria-invalid={Boolean(errors?.lineDiscountPct)}
                  className="tabular-nums"
                />
                <Hint error={errors?.lineDiscountPct?.message} />
              </div>

              <div className="flex h-9 items-center justify-between gap-2 sm:justify-end">
                <span className="text-muted-foreground text-xs sm:hidden">Importe</span>
                <span className="text-foreground text-sm font-semibold tabular-nums">
                  {formatCurrency(amount)}
                </span>
              </div>

              <div className="flex h-9 items-center justify-end">
                {lines.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Quitar el renglón ${index + 1}`}
                    onClick={() => onRemove(index)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Trash2 className="size-4" strokeWidth={1.5} />
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {canAddMore && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => {
            onAddRow();
            setOpenRow(lines.length);
          }}
        >
          <Plus className="size-3.5" strokeWidth={1.5} />
          Agregar producto
        </Button>
      )}
    </div>
  );
}

/** Miniatura del producto en el buscador de la nota (0019). */
function NoteThumb({ src, alt }: { src: string | null; alt: string }) {
  if (!src) {
    return <span aria-hidden className="bg-recessed size-7 shrink-0 rounded-md" />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className="bg-bg-elevated size-7 shrink-0 rounded-md object-cover" />
  );
}

function PresentationPicker({
  index,
  value,
  presentations,
  chosen,
  catalogPrices,
  stock,
  invalid,
  open,
  onOpenChange,
  onSelect,
}: {
  index: number;
  value: string;
  presentations: PresentationOption[];
  chosen: Set<string>;
  catalogPrices: Record<string, CatalogPrice>;
  stock: OriginStock | null;
  invalid: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (presentationId: string) => void;
}) {
  const selected = presentations.find((p) => p.id === value);
  const fitsOf = (p: PresentationOption) =>
    stock ? Math.floor(Math.max(stock.byProduct[p.productId] ?? 0, 0) / p.factor) : null;

  // Por producto; lo que no tiene existencia va en su propio grupo al final. Lo
  // que salió del catálogo solo aparece en el renglón que ya lo traía.
  const options = presentations.filter((p) => p.id === value || (!chosen.has(p.id) && !p.retired));
  const inStock = options.filter((p) => fitsOf(p) !== 0);
  const outOfStock = options.filter((p) => fitsOf(p) === 0);
  const groups = new Map<string, PresentationOption[]>();
  for (const p of inStock) groups.set(p.productName, [...(groups.get(p.productName) ?? []), p]);

  // La columna de fotos solo aparece cuando el catálogo ya tiene alguna.
  const showImages = presentations.some((p) => p.imageUrl);

  const item = (p: PresentationOption, disabled: boolean) => {
    const fits = fitsOf(p);
    const price = catalogPrices[p.id]?.price ?? p.generalPrice;
    return (
      <CommandItem
        key={p.id}
        value={`${p.label} ${p.productName} ${p.presentationName}`}
        disabled={disabled}
        onSelect={() => onSelect(p.id)}
        className="justify-between gap-3"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Check
            className={cn('size-4 shrink-0', p.id === value ? 'opacity-100' : 'opacity-0')}
            strokeWidth={1.5}
          />
          {showImages && <NoteThumb src={p.imageUrl} alt={`Foto de ${p.label}`} />}
          <span className="min-w-0 truncate">
            {p.label}
            <span className="text-muted-foreground text-xs tabular-nums">
              {' '}
              · {formatNumber(p.factor)} {unitLabel(p.baseUnit, p.factor)}
            </span>
          </span>
        </span>
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {fits === null ? '' : fits === 0 ? 'sin existencia · ' : `hay ${formatNumber(fits)} · `}
          {formatCurrency(price)}
        </span>
      </CommandItem>
    );
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={`Producto del renglón ${index + 1}`}
          aria-invalid={invalid}
          className="h-9 w-full justify-between px-3 font-normal"
        >
          <span
            className={cn('flex min-w-0 items-center gap-2', !selected && 'text-text-disabled')}
          >
            {selected?.imageUrl && (
              <NoteThumb src={selected.imageUrl} alt={`Foto de ${selected.label}`} />
            )}
            <span className="truncate">
              {selected ? (
                <>
                  {selected.label}
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {' '}
                    · {formatNumber(selected.factor)}{' '}
                    {unitLabel(selected.baseUnit, selected.factor)}
                  </span>
                </>
              ) : (
                'Busca un producto…'
              )}
            </span>
          </span>
          <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" strokeWidth={1.5} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-80 p-0">
        <Command>
          <CommandInput placeholder="Buscar producto o presentación…" />
          <CommandList className="max-h-80">
            <CommandEmpty>Sin productos con ese nombre.</CommandEmpty>
            {[...groups.entries()].map(([name, items]) => (
              <CommandGroup
                key={name}
                heading={
                  stock
                    ? `${name} · ${formatNumber(stock.byProduct[items[0]!.productId] ?? 0)} ${unitLabel(items[0]!.baseUnit, stock.byProduct[items[0]!.productId] ?? 0)}`
                    : name
                }
              >
                {items.map((p) => item(p, false))}
              </CommandGroup>
            ))}
            {outOfStock.length > 0 && stock && (
              <CommandGroup heading={`Sin existencia en ${stock.originName}`}>
                {outOfStock.map((p) => item(p, p.id !== value))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Precio capturado que no cubre el costo (sin costo capturado no se avisa). */
function belowCost(price: number, cost: number): boolean {
  return price > 0 && cost > 0 && price < cost;
}

function Hint({ error, text }: { error?: string; text?: string }) {
  if (error) {
    return (
      <p className="text-destructive text-xs" role="alert">
        {error}
      </p>
    );
  }
  if (text) return <p className="text-muted-foreground text-xs">{text}</p>;
  return null;
}
