'use client';

/**
 * Cotizaciones · M2 lista + ficha en panel (`?ver=`). Toolbar M1: buscador con
 * F (folio o cliente), estado (Abiertas · Confirmadas · Vencidas · Todas; abre
 * en las abiertas, porque cada venta nace de una cotización) y primaria
 * «Nueva nota» (M7) con `cotizaciones.crear` o `ventas.crear`. Compartir usa
 * Web Share API con el link público y cae a copiar el link.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText, Plus, Search, SearchX } from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { ConvertQuoteModal } from '@/components/quotes/ConvertQuoteModal';
import { QuoteDetailPanel } from '@/components/quotes/QuoteDetailPanel';
import { IconCircle } from '@/components/shared/DetailCard';
import {
  HybridSplit,
  TABLE_HEAD_CLASS,
  TableFooter,
  tableRowClass,
} from '@/components/shared/DetailPanel';
import { SelectedStripe } from '@/components/shared/SelectedStripe';
import { useSearchShortcut } from '@/components/shared/useSearchShortcut';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import type { WarehouseRow } from '@/lib/inventory/model';
import { markQuoteSentAction } from '@/lib/quotes/actions';
import {
  QUOTE_STATUS_LABEL,
  QUOTE_STATUS_TONE,
  QUOTES_LIMIT,
  type QuoteRow,
  type QuoteStatus,
} from '@/lib/quotes/model';
import type { NoteCustomerCredit } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

type Vista = 'abiertas' | 'convertida' | 'vencida' | 'todas';

const VISTA_LABEL: Record<Vista, string> = {
  abiertas: 'Abiertas',
  convertida: 'Confirmadas',
  vencida: 'Vencidas',
  todas: 'Todas',
};

function inVista(quote: QuoteRow, vista: Vista): boolean {
  if (vista === 'todas') return true;
  if (vista === 'abiertas') return quote.status === 'borrador' || quote.status === 'enviada';
  return quote.status === vista;
}

function parseVista(value: string | null): Vista {
  return value === 'todas' || value === 'convertida' || value === 'vencida' ? value : 'abiertas';
}

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_116px] md:grid-cols-[minmax(0,1.6fr)_104px_112px_116px] xl:grid-cols-[minmax(0,1.6fr)_104px_104px_112px_116px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_116px]';

const DOT_CLASS: Record<'neutral' | 'info' | 'success' | 'warning', [string, string]> = {
  neutral: ['bg-text-tertiary', 'text-text-secondary'],
  info: ['bg-info', 'text-info-text'],
  success: ['bg-success-dot', 'text-success-text'],
  warning: ['bg-warning', 'text-warning-text'],
};

function StatusDot({ status }: { status: QuoteStatus }) {
  const [dot, text] = DOT_CLASS[QUOTE_STATUS_TONE[status]];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', text)}>
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dot)} />
      {QUOTE_STATUS_LABEL[status]}
    </span>
  );
}

const NEW_QUOTE: Route = '/cotizaciones/nueva';

export function QuotesView({
  quotes,
  outsideQuote = null,
  warehouses,
  defaultWarehouseId,
  credit,
  zones,
}: {
  quotes: QuoteRow[];
  outsideQuote?: QuoteRow | null;
  /** Almacenes activos, para confirmar una cotización como venta. */
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  /** customerId → crédito (con `ventas.crear`). */
  credit: Record<string, NoteCustomerCredit>;
  /** Zonas activas, para una dirección nueva al confirmar. */
  zones: { id: string; name: string }[];
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const canCreate = permissions.has('cotizaciones.crear');
  const canNewNote = canCreate || permissions.has('ventas.crear');
  const canEdit = permissions.has('cotizaciones.editar');
  const canSell = permissions.has('ventas.crear') && warehouses.length > 0;
  const canSeeSales = permissions.has('ventas.ver');
  const [convertTarget, setConvertTarget] = React.useState<QuoteRow | null>(null);

  const [ver, setVer] = useShallowSearchParam('ver');
  const [estadoParam, setEstadoParam] = useShallowSearchParam('estado');
  const [q, setQ] = useShallowSearchParam('q');
  const vista = parseVista(estadoParam);
  const query = q ?? '';
  const searchRef = React.useRef<HTMLInputElement>(null);
  useSearchShortcut(searchRef);

  const needle = query.trim().toLowerCase();
  const base = quotes.filter(
    (c) =>
      !needle ||
      `${c.folio} ${c.customer.name} ${c.customer.businessName ?? ''}`
        .toLowerCase()
        .includes(needle),
  );
  const filtered = base.filter((c) => inVista(c, vista));
  const selected = ver
    ? (quotes.find((c) => c.id === ver) ?? (outsideQuote?.id === ver ? outsideQuote : undefined))
    : undefined;
  const open = selected !== undefined;
  const hasFilters = Boolean(needle || vista !== 'abiertas');

  const vistaOptions: SegmentedOption<Vista>[] = (
    ['abiertas', 'convertida', 'vencida', 'todas'] as const
  ).map((v) => ({
    value: v,
    label: `${VISTA_LABEL[v]} · ${base.filter((c) => inVista(c, v)).length}`,
  }));

  function clearFilters() {
    setQ(null, { replace: true, clear: ['estado'] });
  }

  function publicUrl(quote: QuoteRow): string {
    return `${window.location.origin}/c/${quote.publicToken}`;
  }

  async function markSent(quote: QuoteRow) {
    if (quote.status !== 'borrador') return;
    const res = await markQuoteSentAction(quote.id);
    if (res.ok) router.refresh();
  }

  async function copyLink(quote: QuoteRow) {
    try {
      await navigator.clipboard.writeText(publicUrl(quote));
      toast.success('Link de la cotización copiado');
      void markSent(quote);
    } catch {
      toast.error('No se pudo copiar el link');
    }
  }

  async function share(quote: QuoteRow) {
    if (typeof navigator.share !== 'function') {
      await copyLink(quote);
      return;
    }
    try {
      await navigator.share({
        title: `Cotización ${quote.folio}`,
        text: `Cotización ${quote.folio} de LA YEMA por ${formatCurrency(quote.total)}, válida hasta el ${formatDate(quote.validUntil)}.`,
        url: publicUrl(quote),
      });
      void markSent(quote);
    } catch (error) {
      // El usuario cerró la hoja de compartir: no es un error.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await copyLink(quote);
    }
  }

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const secondaryMd = open ? 'hidden' : 'hidden md:block';
  const secondaryXl = open ? 'hidden' : 'hidden xl:block';

  const newQuoteButton = (variant: 'default' | 'outline') => (
    <Button size="sm" variant={variant} asChild>
      <Link href={NEW_QUOTE}>
        <Plus className="size-3.5" strokeWidth={1.5} />
        Nueva nota
      </Link>
    </Button>
  );

  return (
    <PageContainer>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search
            aria-hidden
            className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            strokeWidth={1.5}
          />
          <Input
            ref={searchRef}
            value={query}
            onChange={(e) => setQ(e.target.value, { replace: true })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.blur();
            }}
            placeholder="Buscar por folio o cliente…"
            aria-label="Buscar cotizaciones"
            className="bg-bg-surface h-8 pr-9 pl-8"
          />
          <Kbd className="absolute top-1/2 right-2 -translate-y-1/2">F</Kbd>
        </div>
        <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <SegmentedControl
            variant="switch"
            className="w-max"
            aria-label="Estado"
            options={vistaOptions}
            value={vista}
            onChange={(v) => setEstadoParam(v === 'abiertas' ? null : v)}
          />
        </div>
        {canNewNote && <div className="ml-auto">{newQuoteButton('default')}</div>}
      </div>

      <HybridSplit
        open={open}
        panelKey={selected?.id ?? null}
        list={
          <>
            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Cotización</span>
              <span className={cn('h-5 leading-5', secondaryMd)}>Fecha</span>
              <span className={cn('h-5 leading-5', secondaryXl)}>Vigencia</span>
              <span className={cn('h-5 leading-5', secondaryMd)}>Estado</span>
              <span className="h-5 text-right leading-5">Total</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <FileText size={24} strokeWidth={1.5} />
                  )
                }
                title={
                  hasFilters
                    ? 'Sin cotizaciones con esos filtros'
                    : quotes.length > 0
                      ? 'No hay cotizaciones abiertas'
                      : 'Todavía no hay cotizaciones'
                }
                description={
                  hasFilters
                    ? 'Prueba con otra búsqueda o limpia los filtros.'
                    : quotes.length > 0
                      ? 'Las que ya se confirmaron como venta están en «Confirmadas».'
                      : 'Cotiza con los precios del cliente, compártela por link o PDF y confírmala como venta cuando diga que sí.'
                }
                action={
                  hasFilters ? (
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Limpiar filtros
                    </Button>
                  ) : canNewNote ? (
                    newQuoteButton('outline')
                  ) : undefined
                }
              />
            ) : (
              filtered.map((c, i) => {
                const isSelected = c.id === selected?.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setVer(c.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn('w-full', tableRowClass(isSelected, i % 2 === 1), grid)}
                  >
                    {isSelected && <SelectedStripe />}
                    <span className="flex h-10 min-w-0 items-center gap-3">
                      <IconCircle icon={FileText} tone={QUOTE_STATUS_TONE[c.status]} />
                      <span className="min-w-0">
                        <span className="text-text-primary block truncate text-sm font-medium">
                          {c.customer.name}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs">
                          <span className="font-mono">{c.folio}</span> · {c.lines.length}{' '}
                          {c.lines.length === 1 ? 'línea' : 'líneas'}
                          <span className={open ? '' : 'md:hidden'}>
                            {' '}
                            · {QUOTE_STATUS_LABEL[c.status].toLowerCase()}
                          </span>
                        </span>
                      </span>
                    </span>
                    <span className={cn('text-text-secondary text-sm tabular-nums', secondaryMd)}>
                      {formatDate(c.date)}
                    </span>
                    <span
                      className={cn(
                        'text-sm tabular-nums',
                        c.status === 'vencida' ? 'text-warning-text' : 'text-text-secondary',
                        secondaryXl,
                      )}
                    >
                      {formatDate(c.validUntil)}
                    </span>
                    <span className={secondaryMd}>
                      <StatusDot status={c.status} />
                    </span>
                    <span className="text-text-primary text-right text-sm font-medium tabular-nums">
                      {formatCurrency(c.total)}
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'cotización' : 'cotizaciones'}
                {quotes.length >= QUOTES_LIMIT &&
                  ` · se muestran las ${QUOTES_LIMIT} más recientes`}
              </span>
              <span className="tabular-nums">
                {formatCurrency(filtered.reduce((sum, c) => sum + c.total, 0))}
              </span>
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <QuoteDetailPanel
              quote={selected}
              canEdit={canEdit}
              canCreate={canCreate}
              canSell={canSell}
              canSeeSales={canSeeSales}
              onConvert={() => setConvertTarget(selected)}
              onClose={() => setVer(null)}
              onShare={() => void share(selected)}
              onCopyLink={() => void copyLink(selected)}
            />
          ) : null
        }
      />

      <ConvertQuoteModal
        quote={convertTarget}
        warehouses={warehouses}
        defaultWarehouseId={defaultWarehouseId}
        credit={convertTarget ? credit[convertTarget.customer.id] : undefined}
        canExceedCredit={permissions.has('ventas.exceder_credito')}
        zones={zones}
        onOpenChange={(o) => {
          if (!o) setConvertTarget(null);
        }}
      />
    </PageContainer>
  );
}
