'use client';

/**
 * M6 · «Ver existencias» desde la nota: qué hay hoy en la bodega de origen y
 * qué se puede ofrecer, sin salir de la captura.
 *
 * Un renglón por producto: la foto y el total en unidad base encabezan (esa es
 * la bolsa real) y debajo va una pastilla por presentación con lo que todavía
 * alcanza y el precio de ESTE cliente. Tocar la pastilla agrega el renglón a
 * la nota (o le suma 1 si ya lo lleva), así el panel deja de ser un callejón
 * sin salida. Lo que la nota ya aparta se descuenta en vivo y, cuando la
 * bodega de origen no alcanza, se dice en qué otra bodega sí hay.
 *
 * Buscador con atajo F (sin acentos) y vistas Con existencia · Bajo mínimo ·
 * Sin existencia · Todos, con sus conteos.
 */

import * as React from 'react';
import { Egg, Plus, Search, X } from 'lucide-react';

import { ImageCircle } from '@/components/shared/DetailCard';
import { useSearchShortcut } from '@/components/shared/useSearchShortcut';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { normalizeText } from '@/lib/locations/model';
import type { PresentationOption } from '@/lib/pricing/model';
import { unitLabel } from '@/lib/products/model';
import { presentationCount, type CatalogPrice } from '@/components/quotes/NoteProducts';
import { cn } from '@/lib/utils';

type StockView = 'hay' | 'bajo' | 'todos';

type ProductRow = {
  id: string;
  name: string;
  baseUnit: string;
  items: PresentationOption[];
  /** En la bodega de origen, unidad base. */
  available: number;
  /** Lo que ya aparta la nota, unidad base. */
  needed: number;
  /** Lo que queda libre (puede ser negativo). */
  left: number;
  isLow: boolean;
  /** Lo que la nota ya lleva, por presentación (también lo que salió del catálogo). */
  taken: { presentation: PresentationOption; qty: number }[];
  /** Otras bodegas con existencia: «Centro 40». */
  elsewhere: { name: string; qty: number }[];
};

export function StockSheet({
  open,
  onOpenChange,
  originId,
  originName,
  presentations,
  stock,
  warehouses,
  minStock,
  catalogPrices,
  inNote,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Bodega de la que sale la nota. */
  originId: string;
  originName: string;
  presentations: PresentationOption[];
  /** productId → almacénId → existencia en unidad base. */
  stock: Record<string, Record<string, number>>;
  /** Bodegas (sin camionetas): para decir dónde más hay. */
  warehouses: { id: string; name: string }[];
  /** productId → mínimo capturado. */
  minStock: Record<string, number>;
  /** presentationId → precio para este cliente. */
  catalogPrices: Record<string, CatalogPrice>;
  /** presentationId → cantidad que ya lleva la nota. */
  inNote: Record<string, number>;
  /** Agrega esa presentación a la nota (o le suma 1). */
  onAdd: (presentationId: string) => void;
}) {
  const [query, setQuery] = React.useState('');
  const [view, setView] = React.useState<StockView>('hay');
  const searchRef = React.useRef<HTMLInputElement>(null);
  useSearchShortcut(searchRef, open);

  const rows = React.useMemo<ProductRow[]>(() => {
    const byId = new Map<string, PresentationOption[]>();
    for (const p of presentations) byId.set(p.productId, [...(byId.get(p.productId) ?? []), p]);
    return [...byId.entries()]
      .map(([id, items]) => {
        const sorted = [...items].sort((a, b) => b.factor - a.factor);
        const byWarehouse = stock[id] ?? {};
        const available = byWarehouse[originId] ?? 0;
        // Lo que salió del catálogo aparta existencia, pero no se ofrece.
        const needed = sorted.reduce((sum, p) => sum + (inNote[p.id] ?? 0) * p.factor, 0);
        const offered = sorted.filter((p) => !p.retired);
        const min = minStock[id] ?? 0;
        return {
          id,
          name: sorted[0]!.productName,
          baseUnit: sorted[0]!.baseUnit,
          items: offered,
          available,
          needed,
          left: available - needed,
          isLow: min > 0 && available <= min,
          taken: sorted
            .filter((p) => (inNote[p.id] ?? 0) > 0)
            .map((p) => ({ presentation: p, qty: inNote[p.id]! })),
          elsewhere: warehouses
            .filter((w) => w.id !== originId && (byWarehouse[w.id] ?? 0) > 0)
            .map((w) => ({ name: w.name, qty: byWarehouse[w.id]! })),
        };
      })
      .filter((r) => r.items.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [presentations, stock, originId, inNote, minStock, warehouses]);

  const counts = {
    hay: rows.filter((r) => r.available > 0).length,
    bajo: rows.filter((r) => r.isLow).length,
    cero: rows.filter((r) => r.available <= 0).length,
    todos: rows.length,
  };
  // El mínimo es opcional: sin ninguno capturado, esa vista no existe. Tres
  // vistas como tope: la pastilla de vidrio deforma la etiqueta que no le cabe
  // y el riel reparte el ancho en columnas iguales.
  const hasMinimums = rows.some((r) => (minStock[r.id] ?? 0) > 0);
  const views: { value: StockView; label: string }[] = [
    { value: 'hay', label: `Con existencia · ${counts.hay}` },
    ...(hasMinimums ? [{ value: 'bajo' as const, label: `Bajo mínimo · ${counts.bajo}` }] : []),
    { value: 'todos', label: `Todos · ${counts.todos}` },
  ];

  const needle = normalizeText(query.trim());
  const matches = (r: ProductRow) =>
    !needle ||
    normalizeText(`${r.name} ${r.items.map((i) => i.presentationName).join(' ')}`).includes(needle);
  const shown = rows
    .filter((r) => {
      if (view === 'hay' && r.available <= 0) return false;
      if (view === 'bajo' && !r.isLow) return false;
      return matches(r);
    })
    // En «Todos», lo agotado va al final, como en el buscador del renglón.
    .sort((a, b) => Number(a.available <= 0) - Number(b.available <= 0));
  // Lo agotado que la vista esconde (y la búsqueda sí encontró): se ofrece al
  // final en vez de callarlo, que es lo que hacía una cuarta pestaña.
  const hidden = view === 'hay' ? rows.filter((r) => matches(r) && r.available <= 0).length : 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-lg">
        <SheetHeader className="border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">Existencias en {originName}</SheetTitle>
          <SheetDescription>
            Toca una presentación para agregarla a la nota; lo que ya lleva se descuenta.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-3 border-b px-6 py-3">
          <div role="search" className="relative">
            <Search
              aria-hidden
              className="text-subtle-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              strokeWidth={1.5}
            />
            <Input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  if (query) setQuery('');
                  else e.currentTarget.blur();
                }
              }}
              placeholder="Buscar producto o presentación…"
              aria-label="Buscar existencias"
              className="bg-recessed h-9 rounded-lg border-transparent pr-10 pl-9 shadow-none"
            />
            {query ? (
              <button
                type="button"
                aria-label="Borrar búsqueda"
                onClick={() => setQuery('')}
                className="text-muted-foreground hover:text-foreground focus-visible:shadow-focus absolute top-1/2 right-1 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-md outline-none transition-colors duration-150"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            ) : (
              <Kbd className="bg-card absolute top-1/2 right-2 -translate-y-1/2">F</Kbd>
            )}
          </div>
          <SegmentedControl
            options={views}
            value={view}
            onChange={setView}
            variant="glass"
            aria-label="Filtrar existencias"
          />
        </div>

        <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
          {shown.length === 0 && (
            <li className="text-muted-foreground px-6 py-10 text-center text-sm">
              {needle ? 'Ningún producto con ese nombre.' : 'Nada que mostrar en esta vista.'}
            </li>
          )}
          {shown.map((row) => (
            <StockRow key={row.id} row={row} catalogPrices={catalogPrices} onAdd={onAdd} />
          ))}
          {hidden > 0 && (
            <li className="px-6 py-3 text-center">
              <button
                type="button"
                onClick={() => setView('todos')}
                className="text-link focus-visible:shadow-focus cursor-pointer rounded-sm text-xs underline underline-offset-2 outline-none hover:decoration-2"
              >
                {hidden === 1
                  ? 'Hay 1 más sin existencia · verlo'
                  : `Hay ${formatNumber(hidden)} más sin existencia · verlos`}
              </button>
            </li>
          )}
        </ul>

        <SheetFooter className="text-muted-foreground border-t px-6 py-3 text-xs">
          <p className="tabular-nums">
            {shown.length === rows.length
              ? `${formatNumber(rows.length)} ${rows.length === 1 ? 'producto' : 'productos'}`
              : `${formatNumber(shown.length)} de ${formatNumber(rows.length)} productos`}
            {counts.cero > 0 && ` · ${formatNumber(counts.cero)} sin existencia`}
            {counts.bajo > 0 && ` · ${formatNumber(counts.bajo)} bajo mínimo`}
          </p>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** Un producto: la bolsa arriba, las presentaciones como pastillas que agregan. */
function StockRow({
  row,
  catalogPrices,
  onAdd,
}: {
  row: ProductRow;
  catalogPrices: Record<string, CatalogPrice>;
  onAdd: (presentationId: string) => void;
}) {
  const short = row.left < 0;
  return (
    <li className="flex items-start gap-3 px-6 py-3">
      <ImageCircle
        src={row.items[0]!.productImageUrl}
        alt={`Foto de ${row.name}`}
        icon={Egg}
        tone={short ? 'danger' : row.isLow ? 'warning' : 'neutral'}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <span className="text-foreground truncate text-sm font-semibold">{row.name}</span>
            {row.isLow && row.available > 0 && <Badge tone="warning">Bajo mínimo</Badge>}
          </span>
          <span
            className={cn(
              'shrink-0 text-xs tabular-nums',
              row.available <= 0 ? 'text-subtle-foreground' : 'text-muted-foreground',
            )}
          >
            {row.available <= 0
              ? 'Sin existencia'
              : `${formatNumber(row.available)} ${unitLabel(row.baseUnit, row.available)}`}
          </span>
        </div>

        {/* Sin nada en la bodega no hay qué agregar: las presentaciones se
            quedan como referencia de precio, no como pastillas apagadas. */}
        {row.available <= 0 ? (
          <p className="text-subtle-foreground mt-1 text-xs tabular-nums">
            {row.items
              .map(
                (p) =>
                  `${p.presentationName} ${formatCurrency(catalogPrices[p.id]?.price ?? p.generalPrice)}`,
              )
              .join(' · ')}
          </p>
        ) : (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {row.items.map((p) => (
              <AddChip
                key={p.id}
                presentation={p}
                /* Lo que TODAVÍA alcanza: la nota ya apartó lo suyo. */
                fits={Math.floor(Math.max(row.left, 0) / p.factor)}
                price={catalogPrices[p.id]?.price ?? p.generalPrice}
                product={row.name}
                onAdd={onAdd}
              />
            ))}
          </div>
        )}

        {row.taken.length > 0 && (
          <p className="text-muted-foreground mt-1.5 text-xs tabular-nums">
            La nota lleva{' '}
            {row.taken.map((t) => presentationCount(t.presentation, t.qty)).join(' y ')}
          </p>
        )}
        {short && (
          <p className="text-destructive mt-1.5 text-xs tabular-nums" role="alert">
            Faltan {formatNumber(-row.left)} {unitLabel(row.baseUnit, -row.left)}
          </p>
        )}
        {(short || row.available <= 0) && row.elsewhere.length > 0 && (
          <p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
            Hay {row.elsewhere.map((w) => `${formatNumber(w.qty)} en ${w.name}`).join(' · ')}
          </p>
        )}
      </div>
    </li>
  );
}

function AddChip({
  presentation,
  fits,
  price,
  product,
  onAdd,
}: {
  presentation: PresentationOption;
  fits: number;
  price: number;
  product: string;
  onAdd: (presentationId: string) => void;
}) {
  const disabled = fits <= 0;
  const unit = unitLabel(presentation.presentationName, fits).toLowerCase();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onAdd(presentation.id)}
      aria-label={`Agregar ${presentation.presentationName} de ${product} a la nota`}
      className={cn(
        'focus-visible:border-ring/50 focus-visible:shadow-focus inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs tabular-nums outline-none transition-colors duration-150',
        disabled
          ? 'text-subtle-foreground border-transparent'
          : 'text-soft-foreground hover:text-foreground hover:bg-row-hover cursor-pointer',
      )}
    >
      {!disabled && <Plus aria-hidden className="size-3" strokeWidth={1.5} />}
      <span>
        {formatNumber(fits)} {unit}
      </span>
      <span className="text-muted-foreground">{formatCurrency(price)}</span>
    </button>
  );
}
