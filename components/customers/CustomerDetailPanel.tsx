'use client';

/**
 * M3 · Ficha de cliente en panel con tabs Datos · Precios · Historial ·
 * Adeudos. Historial (ventas, cotizaciones, pagos) y Adeudos (cuentas por
 * cobrar con saldo) se cargan al abrir la tab. Precios solo con
 * `precios.ver`: tabla «Precio de cliente» con columnas Presentación ·
 * Precio de lista · Precio cliente, la ganancia bajo el nombre (coral si queda
 * debajo del costo) y lo que no aparece se paga a lista; «Editar precios»
 * abre el drawer con `precios.editar`. Primaria «Editar | ⌄» solo con
 * `clientes.editar`; «Nueva nota» con `ventas.crear` o `cotizaciones.crear`;
 * Desactivar / Reactivar detrás del chevron solo con `clientes.desactivar`.
 * Datos cierra con el mapa de Google Maps: el punto del link o, sin él, la
 * dirección con su código postal (aproximada).
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ExternalLink, Pencil, Receipt, UserRoundCheck, UserRoundX } from 'lucide-react';

import { CustomerAddressesTab } from '@/components/customers/CustomerAddressesTab';
import { GoogleMapEmbed } from '@/components/map/GoogleMapEmbed';
import {
  CustomerDebtsTab,
  CustomerHistoryTab,
  useCustomerHistory,
} from '@/components/customers/CustomerHistoryTabs';
import { EmptyState } from '@/components/patterns/EmptyState';
import { DENSE_ROW_CLASS } from '@/components/shared/DetailCard';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
  PanelSubCard,
  PanelTile,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
  TABLE_HEAD_CLASS,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { CustomerRow } from '@/lib/customers/queries';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { googleMapsSearchUrl, mapsPlace, parseMapCoordinates } from '@/lib/locations/model';
import { profitOf, type CustomerPrice, type PresentationOption } from '@/lib/pricing/model';
import { cn } from '@/lib/utils';

type PanelTab = 'datos' | 'direcciones' | 'precios' | 'historial' | 'adeudos';

/**
 * Columnas de la tabla «Precio de cliente». El panel mide 380–420 px, así que
 * solo los dos montos tienen columna propia y la ganancia va bajo el nombre.
 */
const PRICES_GRID = 'grid-cols-[minmax(0,1fr)_86px_86px] gap-x-3';

export function CustomerDetailPanel({
  customer,
  prices,
  presentations,
  canSeePrices,
  canEditPrices,
  canQuote,
  canSell,
  canSeeSales,
  canSeeQuotes,
  canSeeReceivables,
  canEdit,
  canDeactivate,
  busy,
  onClose,
  onEdit,
  onDeactivate,
  onReactivate,
  onEditPrices,
  zones,
  onAddressesChanged,
}: {
  customer: CustomerRow;
  /** Zonas activas para las direcciones. */
  zones: { id: string; name: string }[];
  /** La dirección principal cambió: se vuelve a leer el cliente. */
  onAddressesChanged: () => void;
  /** Precios propios de este cliente. */
  prices: CustomerPrice[];
  /** Presentaciones activas (lista y costo de cada una). */
  presentations: PresentationOption[];
  canSeePrices: boolean;
  canEditPrices: boolean;
  canQuote: boolean;
  canSell: boolean;
  canSeeSales: boolean;
  canSeeQuotes: boolean;
  canSeeReceivables: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
  onEditPrices: () => void;
}) {
  const headingId = React.useId();
  const [tab, setTab] = React.useState<PanelTab>('datos');
  const canSeeHistory = canSeeSales || canSeeQuotes || canSeeReceivables;
  const canSeeDebts = canSeeSales || canSeeReceivables;
  const history = useCustomerHistory(customer.id, tab === 'historial' || tab === 'adeudos');

  const menu: React.ReactNode[] = [];
  if ((canSell || canQuote) && customer.isActive) {
    menu.push(
      <DropdownMenuItem key="note" asChild>
        <Link href={`/ventas/nueva?cliente=${customer.id}` as Route}>
          <Receipt />
          Nueva nota
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (customer.mapsUrl) {
    menu.push(
      <DropdownMenuItem key="maps" asChild>
        <a href={customer.mapsUrl} target="_blank" rel="noreferrer">
          <ExternalLink />
          Abrir en Google Maps
        </a>
      </DropdownMenuItem>,
    );
  }
  if (canDeactivate) {
    if (menu.length > 0) menu.push(<DropdownMenuSeparator key="sep" />);
    menu.push(
      customer.isActive ? (
        <DropdownMenuItem key="deactivate" variant="destructive" onSelect={onDeactivate}>
          <UserRoundX />
          Desactivar
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem key="reactivate" onSelect={onReactivate} disabled={busy}>
          <UserRoundCheck />
          Reactivar
        </DropdownMenuItem>
      ),
    );
  }

  const hasCredit = customer.creditLimit > 0 || customer.creditDays > 0;
  const place = mapsPlace({
    point: parseMapCoordinates(customer.mapsUrl),
    address: customer.address,
    postalCode: customer.postalCode,
  });
  const byPresentation = new Map(presentations.map((p) => [p.id, p]));
  const own = prices
    .flatMap((price) => {
      const presentation = byPresentation.get(price.presentationId);
      return presentation ? [{ price: price.price, presentation }] : [];
    })
    .sort((a, b) => a.presentation.label.localeCompare(b.presentation.label, 'es'));

  return (
    <DetailPanelFrame
      headingId={headingId}
      onClose={onClose}
      actions={
        <SplitActionButton
          primary={
            canEdit ? (
              <button type="button" className={SPLIT_ACTION_CLASS} onClick={onEdit}>
                <Pencil className="size-3.5" strokeWidth={1.5} />
                Editar
              </button>
            ) : null
          }
          menu={menu}
        />
      }
    >
      <PanelHero>
        <PanelHeroHead
          headingId={headingId}
          lead={
            <Avatar name={customer.name} src={customer.imageUrl ?? undefined} size={40} square />
          }
          title={customer.name}
          subtitle={
            <>
              <span className="tabular-nums">{customer.folio}</span>
              {customer.contactName && ` · Encargado: ${customer.contactName}`}
            </>
          }
          badges={
            <>
              <Badge tone="neutral">{customer.customerTypeName}</Badge>
              {customer.zoneName && <Badge tone="info">{customer.zoneName}</Badge>}
              <Badge tone={customer.isActive ? 'success' : 'danger'}>
                {customer.isActive ? 'Activo' : 'Inactivo'}
              </Badge>
            </>
          }
        />
        <Tabs value={tab} onValueChange={(v) => setTab(v as PanelTab)}>
          {/* En anchos angostos los tabs se desplazan en horizontal (sin cortar el subrayado). */}
          <div className="overflow-x-auto pb-px [scrollbar-width:none]">
            <TabsList variant="line" className="w-max min-w-full px-4">
              <TabsTrigger value="datos">Datos</TabsTrigger>
              <TabsTrigger value="direcciones">Direcciones</TabsTrigger>
              {canSeePrices && <TabsTrigger value="precios">Precios</TabsTrigger>}
              {canSeeHistory && <TabsTrigger value="historial">Historial</TabsTrigger>}
              {canSeeDebts && <TabsTrigger value="adeudos">Adeudos</TabsTrigger>}
            </TabsList>
          </div>

          <TabsContent value="datos">
            <div className="grid gap-4 p-4 @2xl/detail:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
              <div className="space-y-3">
                {customer.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={customer.imageUrl}
                    alt={`Foto de ${customer.name}`}
                    className="bg-bg-elevated h-32 w-full rounded-xl object-cover"
                  />
                )}
                <PanelTile
                  label="Límite de crédito"
                  value={hasCredit ? formatCurrency(customer.creditLimit) : 'Sin crédito'}
                  valueClassName={hasCredit ? undefined : 'text-text-tertiary text-2xl'}
                  sub={
                    hasCredit
                      ? `${customer.creditDays} ${customer.creditDays === 1 ? 'día' : 'días'} de crédito`
                      : 'Vende de contado'
                  }
                />
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl/detail:grid-cols-3">
                <PanelField label="Teléfono">
                  {customer.phone ? (
                    <a href={`tel:${customer.phone}`} className="tabular-nums hover:underline">
                      {customer.phone}
                    </a>
                  ) : (
                    <span className="text-text-tertiary">—</span>
                  )}
                </PanelField>
                <PanelField label="Correo">
                  {customer.email ? (
                    <a href={`mailto:${customer.email}`} className="break-all hover:underline">
                      {customer.email}
                    </a>
                  ) : (
                    <span className="text-text-tertiary">—</span>
                  )}
                </PanelField>
                <PanelField label="RFC">
                  {customer.rfc ? (
                    <span className="tabular-nums text-xs">{customer.rfc}</span>
                  ) : (
                    <span className="text-text-tertiary">—</span>
                  )}
                </PanelField>
                <PanelField label="Zona">
                  {customer.zoneName ?? <span className="text-text-tertiary">Sin zona</span>}
                </PanelField>
                <PanelField label="Sucursal">
                  {customer.branch ?? <span className="text-text-tertiary">—</span>}
                </PanelField>
                <PanelField label="Código postal">
                  {customer.postalCode ? (
                    <span className="tabular-nums">{customer.postalCode}</span>
                  ) : (
                    <span className="text-text-tertiary">—</span>
                  )}
                </PanelField>
                <PanelField label="Dirección" className="col-span-2 @3xl/detail:col-span-3">
                  {customer.address ?? <span className="text-text-tertiary">—</span>}
                </PanelField>
              </dl>
            </div>
            {place && (
              <div className="space-y-2 px-4 pb-4">
                <GoogleMapEmbed
                  key={customer.id}
                  place={place}
                  title={`Mapa de ${customer.name}`}
                  className="h-56"
                />
                <p className="text-text-tertiary flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                  <span>
                    {place.exact ? 'Punto del link de Maps' : 'Aproximado por la dirección'}
                  </span>
                  <a
                    href={customer.mapsUrl ?? googleMapsSearchUrl(place)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-link focus-visible:shadow-focus inline-flex items-center gap-1 rounded-sm outline-none hover:underline"
                  >
                    <ExternalLink className="size-3.5" strokeWidth={1.5} />
                    Abrir en Google Maps
                  </a>
                </p>
              </div>
            )}
            <PanelFoot>
              <span>Alta el</span>
              <span className="text-text-secondary tabular-nums">
                {formatDate(customer.createdAt)}
              </span>
            </PanelFoot>
          </TabsContent>

          <TabsContent value="precios">
            <div className="flex items-start justify-between gap-3 px-4 pt-4">
              <div className="min-w-0">
                <h3 className="text-text-primary text-sm font-semibold">Precio de cliente</h3>
                <p className="text-text-tertiary mt-0.5 text-xs">
                  {own.length === 0
                    ? 'Paga precio de lista en todo'
                    : `${own.length} ${own.length === 1 ? 'precio propio' : 'precios propios'} · lo demás a precio de lista`}
                </p>
              </div>
              {canEditPrices && (
                <button
                  type="button"
                  onClick={onEditPrices}
                  className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm text-xs transition-colors outline-none"
                >
                  <Pencil className="size-3.5" strokeWidth={1.5} />
                  Editar precios
                </button>
              )}
            </div>
            {own.length === 0 ? (
              <EmptyState
                className="min-h-[220px]"
                title="Sin precios propios"
                description="Ponle su precio en «Editar precios» o desde la nota al venderle."
              />
            ) : (
              <div className="mt-3">
                <div className={cn(TABLE_HEAD_CLASS, PRICES_GRID)}>
                  <span>Presentación</span>
                  <span className="text-right whitespace-nowrap">Precio de lista</span>
                  <span className="text-right whitespace-nowrap">Precio cliente</span>
                </div>
                <ul className="divide-border-subtle divide-y">
                  {own.map(({ price, presentation: p }) => {
                    const profit = profitOf(price, p.purchasePrice);
                    const below = profit !== null && profit < 0;
                    const cells = (
                      <>
                        <span className="min-w-0">
                          <span className="text-text-primary block truncate text-sm font-semibold">
                            {p.label}
                          </span>
                          {profit !== null && (
                            <span
                              className={cn(
                                'block truncate text-xs tabular-nums',
                                below ? 'text-destructive' : 'text-text-tertiary',
                              )}
                            >
                              {below ? 'Debajo de tu costo' : `Gana ${formatCurrency(profit)}`}
                            </span>
                          )}
                        </span>
                        <span className="text-text-secondary text-right text-sm tabular-nums">
                          {formatCurrency(p.generalPrice)}
                        </span>
                        <span className="text-text-primary text-right text-sm font-semibold tabular-nums">
                          {formatCurrency(price)}
                        </span>
                      </>
                    );
                    return (
                      <li key={p.id}>
                        {canEditPrices ? (
                          <button
                            type="button"
                            onClick={onEditPrices}
                            aria-label={`Editar los precios de ${customer.name}`}
                            className={cn(
                              DENSE_ROW_CLASS,
                              PRICES_GRID,
                              'min-h-12 cursor-pointer px-4',
                            )}
                          >
                            {cells}
                          </button>
                        ) : (
                          <div
                            className={cn(
                              DENSE_ROW_CLASS,
                              PRICES_GRID,
                              'min-h-12 px-4 hover:bg-transparent',
                            )}
                          >
                            {cells}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </TabsContent>
          <TabsContent value="direcciones">
            <CustomerAddressesTab
              key={customer.id}
              customerId={customer.id}
              zones={zones}
              canEdit={canEdit && customer.isActive}
              onChanged={onAddressesChanged}
            />
          </TabsContent>
          <TabsContent value="historial">
            <CustomerHistoryTab
              state={history}
              canSeeSales={canSeeSales}
              canSeeQuotes={canSeeQuotes}
            />
          </TabsContent>
          <TabsContent value="adeudos">
            <CustomerDebtsTab
              state={history}
              creditLimit={customer.creditLimit}
              canSeeReceivables={canSeeReceivables}
            />
          </TabsContent>
        </Tabs>
      </PanelHero>

      {tab === 'datos' && (
        <PanelSubCard title="Observaciones">
          <p className="text-text-secondary text-sm whitespace-pre-line">
            {customer.notes || 'Sin observaciones.'}
          </p>
        </PanelSubCard>
      )}
    </DetailPanelFrame>
  );
}
