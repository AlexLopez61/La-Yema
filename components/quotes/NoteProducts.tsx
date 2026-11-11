'use client';

/**
 * Productos de la nota y de la cotización (M7 · captura con resumen). Un
 * buscador arriba agrega cada producto como renglón, así nunca queda un renglón
 * vacío esperando producto, y deja lista su cantidad para teclear; elegir uno
 * que ya va lo enfoca. Cada renglón: foto, producto con lo que trae, de dónde
 * sale el precio y la existencia; cantidad con − y +, precio por unidad,
 * importe y «⋯» (descuento en este renglón, cambiar precio y quitar).
 *
 * Precio: con `ventas.cambiar_precio` se escribe en su lugar y queda «manual»,
 * con «volver a» el automático y, con `precios.editar`, «Guardar para este
 * cliente»; sin ese permiso es texto. Bajo el producto: «precio de lista»
 * cuando el cliente no tiene el suyo y «Debajo de tu costo» si no lo cubre. El
 * descuento por renglón solo se ve en el renglón que lo lleva.
 *
 * Existencia: en una venta (`stockBlocks`) lo agotado no se elige y lo que no
 * alcanza se marca, porque la venta descuenta la bodega; en una cotización es
 * un dato («hay 2»), sin rojo y sin bloquear, porque no mueve inventario. Lo
 * que salió del catálogo (`retired`) se queda en el renglón que ya lo traía, con
 * «Ya no está en el catálogo», y el buscador no lo ofrece.
 */

import * as React from 'react';
import { Check, Ellipsis, Minus, Plus, RotateCcw, Search, X } from 'lucide-react';

import { PickerPopover } from '@/components/shared/PickerPopover';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { lineTotal, type PriceSource } from '@/lib/finance/pricing';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import type { PresentationOption } from '@/lib/pricing/model';
import { unitLabel } from '@/lib/products/model';
import type { QuoteLineValues } from '@/lib/quotes/formValues';
import { cn } from '@/lib/utils';

type LineErrors = Partial<Record<keyof QuoteLineValues, { message?: string }>>;

export type CatalogPrice = { price: number; source: PriceSource };
export type OriginStock = { byProduct: Record<string, number>; originName: string };

/** «20 cajas» en la unidad de la presentación. */
export function presentationCount(p: PresentationOption, n: number): string {
  return `${formatNumber(n)} ${unitLabel(p.presentationName, n).toLowerCase()}`;
}

/** «por reja»: la presentación en minúscula inicial, sin tocar el resto («1L»). */
function perUnit(p: PresentationOption): string {
  const name = p.presentationName.trim();
  return `por ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

/** Cuántas presentaciones salen de lo que hay (null sin dato de existencia). */
function fitsOf(p: PresentationOption, stock: OriginStock | null): number | null {
  return stock ? Math.floor(Math.max(stock.byProduct[p.productId] ?? 0, 0) / p.factor) : null;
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
  stockBlocks,
  onAdd,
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
  /** Hay cliente elegido: sin precio propio se avisa «precio de lista». */
  hasCustomer: boolean;
  /** `precios.editar`: un precio manual se puede guardar como precio del cliente. */
  canSavePrice: boolean;
  /** Existencia por producto (null sin `inventario.ver`). */
  stock: OriginStock | null;
  /** Venta: lo agotado no se elige y lo que no alcanza es error. Cotización: solo dato. */
  stockBlocks: boolean;
  /** Agrega la presentación como renglón nuevo (con cantidad 1). */
  onAdd: (presentationId: string) => void;
  onQty: (index: number, qty: string) => void;
  onRemove: (index: number) => void;
  onPriceInput: (index: number, value: string) => void;
  onResetPrice: (index: number) => void;
  onDiscount: (index: number, value: string) => void;
  onSavePrice: (index: number, save: boolean) => void;
}) {
  const byId = React.useMemo(() => new Map(presentations.map((p) => [p.id, p])), [presentations]);
  const chosen = new Map(lines.map((l, index) => [l.presentationId, index]));
  // El renglón que se acaba de agregar (o elegir otra vez) recibe el foco en su cantidad.
  const focusRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const id = focusRef.current;
    if (!id) return;
    const input = document.querySelector<HTMLInputElement>(`[data-line-qty="${id}"]`);
    if (!input) return;
    focusRef.current = null;
    input.focus();
    input.select();
  });

  const neededBy = (productId: string) =>
    lines.reduce((sum, l) => {
      const p = byId.get(l.presentationId);
      const qty = Number(l.qty);
      return p && p.productId === productId && qty > 0 ? sum + qty * p.factor : sum;
    }, 0);

  function pick(presentationId: string) {
    focusRef.current = presentationId;
    if (!chosen.has(presentationId)) onAdd(presentationId);
  }

  return (
    <div className="space-y-2">
      <ProductSearch
        presentations={presentations}
        chosen={chosen}
        catalogPrices={catalogPrices}
        stock={stock}
        stockBlocks={stockBlocks}
        onPick={pick}
      />

      {lines.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-6 text-center text-sm">
          Busca arriba el primer producto.
        </p>
      ) : (
        <ul className="divide-muted divide-y">
          {lines.map((line, index) => {
            const p = byId.get(line.presentationId);
            const available = p && stock ? (stock.byProduct[p.productId] ?? 0) : null;
            return (
              <LineRow
                key={line.presentationId || `renglon-${index}`}
                index={index}
                line={line}
                presentation={p}
                errors={lineErrors[index]}
                canChangePrice={canChangePrice}
                hasCustomer={hasCustomer}
                canSavePrice={canSavePrice}
                available={available}
                needed={p ? neededBy(p.productId) : 0}
                stockBlocks={stockBlocks}
                onQty={onQty}
                onRemove={onRemove}
                onPriceInput={onPriceInput}
                onResetPrice={onResetPrice}
                onDiscount={onDiscount}
                onSavePrice={onSavePrice}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}

function LineRow({
  index,
  line,
  presentation: p,
  errors,
  canChangePrice,
  hasCustomer,
  canSavePrice,
  available,
  needed,
  stockBlocks,
  onQty,
  onRemove,
  onPriceInput,
  onResetPrice,
  onDiscount,
  onSavePrice,
}: {
  index: number;
  line: QuoteLineValues;
  presentation: PresentationOption | undefined;
  errors: LineErrors | undefined;
  canChangePrice: boolean;
  hasCustomer: boolean;
  canSavePrice: boolean;
  /** Existencia del producto en unidad base (null sin dato). */
  available: number | null;
  /** Lo que piden todos los renglones del mismo producto, en unidad base. */
  needed: number;
  stockBlocks: boolean;
  onQty: (index: number, qty: string) => void;
  onRemove: (index: number) => void;
  onPriceInput: (index: number, value: string) => void;
  onResetPrice: (index: number) => void;
  onDiscount: (index: number, value: string) => void;
  onSavePrice: (index: number, save: boolean) => void;
}) {
  const n = index + 1;
  const qty = Number(line.qty);
  const price = Number(line.unitPrice);
  const pct = Number(line.lineDiscountPct);
  const amount = lineTotal({ qty, unitPrice: price, lineDiscountPct: pct });
  const gross = Number.isFinite(qty * price) ? qty * price : 0;
  const discountAmount = pct > 0 ? gross - amount : 0;
  const source: PriceSource | '' = line.manual ? 'manual' : line.autoSource;
  const [discountOpen, setDiscountOpen] = React.useState(pct > 0);
  const showDiscount = discountOpen || pct > 0;
  const priceRef = React.useRef<HTMLInputElement>(null);
  const discountRef = React.useRef<HTMLInputElement>(null);
  // Qué enfocar al cerrar el menú «⋯» (Radix devuelve el foco al disparador).
  const afterMenu = React.useRef<'price' | 'discount' | null>(null);

  const short = available !== null && needed > available;
  const fits = p && available !== null ? Math.floor(Math.max(available, 0) / p.factor) : null;
  const invalidQty = Boolean(errors?.qty) || (stockBlocks && short);

  const stockNote =
    !p || fits === null ? null : stockBlocks ? (
      short ? (
        <span className="text-destructive">No alcanza · hay {presentationCount(p, fits)}</span>
      ) : (
        `hay ${formatNumber(fits)}${qty > 0 ? ` · quedan ${formatNumber(Math.floor((available! - needed) / p.factor))}` : ''}`
      )
    ) : fits === 0 ? (
      'sin existencia hoy'
    ) : (
      `hay ${formatNumber(fits)}`
    );
  const priceNote =
    source === 'manual'
      ? 'precio manual'
      : source === 'general' && hasCustomer
        ? 'precio de lista'
        : source === 'especial'
          ? 'su precio'
          : null;
  const sub = [
    p ? `${formatNumber(p.factor)} ${unitLabel(p.baseUnit, p.factor)}` : null,
    priceNote,
    stockNote,
  ].filter(Boolean);

  const error =
    errors?.presentationId?.message ??
    errors?.qty?.message ??
    errors?.unitPrice?.message ??
    errors?.lineDiscountPct?.message;
  const belowCost = p ? price > 0 && p.purchasePrice > 0 && price < p.purchasePrice : false;
  const hasDetails = showDiscount || line.manual || belowCost || Boolean(error) || p?.retired;

  function closeDiscount() {
    onDiscount(index, '');
    setDiscountOpen(false);
  }

  return (
    <li className="grid grid-cols-[32px_minmax(0,1fr)_32px] items-start gap-x-3 gap-y-2 py-3 sm:grid-cols-[32px_minmax(0,1fr)_120px_96px_96px_32px] sm:items-center">
      <span className="col-start-1 row-start-1">
        <Thumb src={p?.imageUrl ?? null} alt={p ? `Foto de ${p.label}` : ''} />
      </span>

      <div className="col-start-2 row-start-1 min-w-0">
        <p className="text-foreground truncate text-sm font-semibold">{p ? p.label : 'Producto'}</p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {sub.map((part, i) => (
            <React.Fragment key={i}>
              {i > 0 && ' · '}
              {part}
            </React.Fragment>
          ))}
        </p>
      </div>

      <div className="col-span-2 col-start-2 row-start-2 flex items-center gap-2 sm:contents">
        <div
          className={cn(
            'border-input bg-card focus-within:border-ring/50 focus-within:shadow-focus flex h-9 w-28 shrink-0 items-stretch overflow-hidden rounded-md border shadow-xs transition-[color,box-shadow] sm:col-start-3 sm:row-start-1 sm:w-full',
            invalidQty && 'border-destructive',
          )}
        >
          <button
            type="button"
            aria-label={`Quitar uno al renglón ${n}`}
            disabled={!(qty > 1)}
            onClick={() => onQty(index, String(Math.max(1, Math.ceil(qty) - 1)))}
            className="text-muted-foreground hover:text-foreground grid w-8 shrink-0 cursor-pointer place-items-center transition-colors duration-150 outline-none disabled:cursor-default disabled:opacity-40"
          >
            <Minus className="size-3.5" strokeWidth={1.5} />
          </button>
          <input
            data-line-qty={line.presentationId}
            value={line.qty}
            onChange={(e) => onQty(index, e.target.value)}
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            placeholder="0"
            aria-label={`Cantidad del renglón ${n}`}
            aria-invalid={invalidQty}
            className="border-muted text-foreground placeholder:text-text-disabled w-full min-w-0 border-x bg-transparent text-center text-sm font-semibold tabular-nums outline-none"
          />
          <button
            type="button"
            aria-label={`Agregar uno al renglón ${n}`}
            onClick={() =>
              onQty(index, String(Number.isFinite(qty) && qty > 0 ? Math.floor(qty) + 1 : 1))
            }
            className="text-muted-foreground hover:text-foreground grid w-8 shrink-0 cursor-pointer place-items-center transition-colors duration-150 outline-none"
          >
            <Plus className="size-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="min-w-0 flex-1 text-right sm:col-start-4 sm:row-start-1">
          {canChangePrice ? (
            <Input
              ref={priceRef}
              value={line.unitPrice}
              onChange={(e) => onPriceInput(index, e.target.value)}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              placeholder="0.00"
              aria-label={`Precio unitario del renglón ${n}`}
              aria-invalid={Boolean(errors?.unitPrice)}
              className="hover:border-input ml-auto h-7 w-full max-w-24 border-transparent bg-transparent px-1.5 text-right text-sm tabular-nums shadow-none"
            />
          ) : (
            <p className="text-foreground text-sm tabular-nums">
              {line.unitPrice ? formatCurrency(price) : '—'}
            </p>
          )}
          {p && <p className="text-muted-foreground truncate text-xs">{perUnit(p)}</p>}
        </div>

        <span className="text-foreground shrink-0 text-right text-sm font-semibold tabular-nums sm:col-start-5 sm:row-start-1">
          {formatCurrency(amount)}
        </span>
      </div>

      <div className="col-start-3 row-start-1 sm:col-start-6">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Más acciones del renglón ${n}`}
              className="text-muted-foreground hover:text-foreground"
            >
              <Ellipsis className="size-4" strokeWidth={1.5} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(e) => {
              const target =
                afterMenu.current === 'price'
                  ? priceRef
                  : afterMenu.current === 'discount'
                    ? discountRef
                    : null;
              afterMenu.current = null;
              if (!target) return;
              e.preventDefault();
              requestAnimationFrame(() => {
                target.current?.focus();
                target.current?.select();
              });
            }}
          >
            {showDiscount ? (
              <DropdownMenuItem onSelect={closeDiscount}>Quitar el descuento</DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                onSelect={() => {
                  afterMenu.current = 'discount';
                  setDiscountOpen(true);
                }}
              >
                Descuento en este renglón
              </DropdownMenuItem>
            )}
            {canChangePrice && (
              <DropdownMenuItem onSelect={() => (afterMenu.current = 'price')}>
                Cambiar precio
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onRemove(index)}>Quitar</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {hasDetails && (
        <div className="col-span-2 col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:col-span-5 sm:col-start-2">
          {showDiscount && (
            <div className="flex items-center gap-2">
              <label htmlFor={`renglon-${n}-descuento`} className="text-muted-foreground">
                Descuento
              </label>
              <div className="relative w-20">
                <Input
                  ref={discountRef}
                  id={`renglon-${n}-descuento`}
                  value={line.lineDiscountPct}
                  onChange={(e) => onDiscount(index, e.target.value)}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={100}
                  step="0.01"
                  placeholder="0"
                  aria-label={`Descuento del renglón ${n}`}
                  aria-invalid={Boolean(errors?.lineDiscountPct)}
                  className="h-8 pr-6 text-right text-sm tabular-nums"
                />
                <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-2 -translate-y-1/2">
                  %
                </span>
              </div>
              {discountAmount > 0 && (
                <span className="text-muted-foreground tabular-nums">
                  −{formatCurrency(discountAmount)}
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Quitar el descuento del renglón ${n}`}
                onClick={closeDiscount}
                className="text-muted-foreground hover:text-foreground"
              >
                <X strokeWidth={1.5} />
              </Button>
            </div>
          )}
          {line.manual && (
            <button
              type="button"
              onClick={() => onResetPrice(index)}
              className="text-muted-foreground hover:text-foreground focus-visible:shadow-focus inline-flex cursor-pointer items-center gap-1 rounded-sm transition-colors duration-150 outline-none"
            >
              <RotateCcw className="size-3" strokeWidth={1.5} />
              Volver a {formatCurrency(Number(line.autoPrice))}
            </button>
          )}
          {line.manual && canSavePrice && hasCustomer && price > 0 && (
            <label className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-1.5 transition-colors duration-150">
              <Checkbox
                checked={Boolean(line.savePrice)}
                onCheckedChange={(c) => onSavePrice(index, c === true)}
                aria-label={`Guardar el precio del renglón ${n} para este cliente`}
              />
              Guardar para este cliente
            </label>
          )}
          {p?.retired && <span className="text-muted-foreground">Ya no está en el catálogo</span>}
          {belowCost && <span className="text-destructive">Debajo de tu costo</span>}
          {error && (
            <span className="text-destructive" role="alert">
              {error}
            </span>
          )}
        </div>
      )}
    </li>
  );
}

/** Miniatura del producto (0019); sin foto, el cuadro recesado de siempre. */
function Thumb({ src, alt }: { src: string | null; alt: string }) {
  if (!src) {
    return <span aria-hidden className="bg-recessed block size-8 shrink-0 rounded-md" />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className="bg-bg-elevated block size-8 shrink-0 rounded-md object-cover"
    />
  );
}

/**
 * El buscador de arriba: parece un campo y abre la lista al tocarlo o al empezar
 * a escribir. Agrupa por producto y cada opción trae lo que hay y el precio de
 * este cliente; lo que ya va en el documento sale marcado y elegirlo enfoca su
 * renglón. En una venta lo agotado va al final y no se elige; en una cotización
 * va al final pero se puede cotizar. En celular la lista es una hoja propia
 * (`PickerPopover`): un popover se volteaba encima del campo con el teclado.
 */
function ProductSearch({
  presentations,
  chosen,
  catalogPrices,
  stock,
  stockBlocks,
  onPick,
}: {
  presentations: PresentationOption[];
  /** presentationId → índice del renglón que ya la lleva. */
  chosen: Map<string, number>;
  catalogPrices: Record<string, CatalogPrice>;
  stock: OriginStock | null;
  stockBlocks: boolean;
  onPick: (presentationId: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  // Al elegir, el foco va a la cantidad del renglón: no se le regresa al buscador.
  const picked = React.useRef(false);
  const options = presentations.filter((p) => !p.retired);
  const inStock = options.filter((p) => fitsOf(p, stock) !== 0);
  const outOfStock = options.filter((p) => fitsOf(p, stock) === 0);
  const groups = new Map<string, PresentationOption[]>();
  for (const p of inStock) groups.set(p.productName, [...(groups.get(p.productName) ?? []), p]);
  // La columna de fotos solo aparece cuando el catálogo ya tiene alguna.
  const showImages = presentations.some((p) => p.imageUrl);

  function choose(id: string) {
    picked.current = true;
    onPick(id);
    setOpen(false);
    setQuery('');
  }

  const item = (p: PresentationOption, disabled: boolean) => {
    const fits = fitsOf(p, stock);
    const price = catalogPrices[p.id]?.price ?? p.generalPrice;
    const inNote = chosen.has(p.id);
    return (
      <CommandItem
        key={p.id}
        value={`${p.label} ${p.productName} ${p.presentationName}`}
        disabled={disabled && !inNote}
        onSelect={() => choose(p.id)}
        className="justify-between gap-3"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Check
            className={cn('size-4 shrink-0', inNote ? 'opacity-100' : 'opacity-0')}
            strokeWidth={1.5}
          />
          {showImages && <Thumb src={p.imageUrl} alt={`Foto de ${p.label}`} />}
          <span className="min-w-0 truncate">
            {p.label}
            <span className="text-muted-foreground text-xs tabular-nums">
              {' '}
              · {formatNumber(p.factor)} {unitLabel(p.baseUnit, p.factor)}
            </span>
          </span>
        </span>
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {inNote
            ? 'ya va · '
            : fits === null
              ? ''
              : fits === 0
                ? 'sin existencia · '
                : `hay ${formatNumber(fits)} · `}
          {formatCurrency(price)}
        </span>
      </CommandItem>
    );
  };

  return (
    <PickerPopover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery('');
      }}
      title="Agregar producto"
      description="Busca por nombre o presentación, o toca uno de la lista."
      className="w-(--radix-popover-trigger-width) min-w-80 p-0"
      onCloseAutoFocus={(e) => {
        if (!picked.current) return;
        picked.current = false;
        e.preventDefault();
      }}
      trigger={
        <button
          type="button"
          aria-label="Agregar producto"
          onKeyDown={(e) => {
            // Empezar a escribir abre la lista con esa letra; las que lleguen antes de
            // que el foco pase al campo de la lista se suman, no se pierden.
            if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
              e.preventDefault();
              setQuery((q) => (open ? q + e.key : e.key));
              setOpen(true);
            }
          }}
          className="border-input bg-recessed text-text-disabled hover:text-muted-foreground focus-visible:border-ring/50 focus-visible:shadow-focus flex h-10 w-full cursor-pointer items-center gap-2 rounded-lg border px-3 text-left text-sm transition-colors duration-150 outline-none"
        >
          <Search className="size-4 shrink-0" strokeWidth={1.5} />
          <span className="min-w-0 flex-1 truncate">
            Agregar producto: escribe el nombre o la presentación…
          </span>
        </button>
      }
    >
      <Command>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder="Buscar producto o presentación…"
        />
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
            <CommandGroup
              heading={
                stockBlocks
                  ? `Sin existencia en ${stock.originName}`
                  : `Sin existencia hoy en ${stock.originName}`
              }
            >
              {outOfStock.map((p) => item(p, stockBlocks))}
            </CommandGroup>
          )}
        </CommandList>
      </Command>
    </PickerPopover>
  );
}
