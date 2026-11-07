'use client';

/**
 * M3 · Ficha de cliente en panel. Responde «¿cómo va este cliente?» desde que
 * abre:
 *   · Primaria «Nuevo pedido ⌄» con `ventas.crear` (sin ese permiso, «Editar»);
 *     en el menú Nueva cotización, Editar, Abrir en Google Maps y Desactivar /
 *     Reactivar (`clientes.desactivar`).
 *   · Encabezado con el negocio, el tipo y la zona como texto, el encargado y
 *     Llamar · WhatsApp · Cómo llegar a un toque; «Inactivo» solo si lo está.
 *   · Resumen: Debe, Crédito disponible y Última compra; lo que debe venta por
 *     venta con «Abonar» (`cobranza.registrar_abono`) y el recordatorio por
 *     WhatsApp de lo vencido; los últimos pedidos; los datos que sí tiene, lo
 *     que falta y el mapa; observaciones.
 *   · Historial (ventas, cotizaciones y pagos en una lista), Direcciones y
 *     Precios (`precios.ver`).
 * El historial se pide al abrir la ficha (`useCustomerHistory`); mientras
 * llega, las cifras salen de lo que ya trae la lista (`metrics`).
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import {
  ExternalLink,
  FilePlus2,
  MessageCircle,
  Navigation,
  Pencil,
  Phone,
  Receipt,
  UserRoundCheck,
  UserRoundX,
  type LucideIcon,
} from 'lucide-react';

import { CustomerAddressesTab } from '@/components/customers/CustomerAddressesTab';
import {
  CustomerDebts,
  CustomerHistoryTab,
  RecentSales,
  useCustomerHistory,
} from '@/components/customers/CustomerHistoryTabs';
import { TaxSummary } from '@/components/invoices/TaxSummary';
import { GoogleMapEmbed } from '@/components/map/GoogleMapEmbed';
import { EmptyState } from '@/components/patterns/EmptyState';
import { PaymentSheet } from '@/components/receivables/PaymentSheet';
import { ActiveStatusDot } from '@/components/shared/ActiveStatusDot';
import { DENSE_ROW_CLASS } from '@/components/shared/DetailCard';
import {
  DetailPanelFrame,
  PanelHero,
  PanelSubCard,
  PanelTile,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
  TABLE_HEAD_CLASS,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { Avatar } from '@/components/ui/avatar';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { agoLabel, type CustomerMetrics } from '@/lib/customers/model';
import { formatPhone, whatsappUrl } from '@/lib/customers/phone';
import type { CustomerRow } from '@/lib/customers/queries';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { googleMapsSearchUrl, mapsPlace, parseMapCoordinates } from '@/lib/locations/model';
import { profitOf, type CustomerPrice, type PresentationOption } from '@/lib/pricing/model';
import type { ReceivableRow } from '@/lib/sales/model';
import { cn } from '@/lib/utils';

type PanelTab = 'resumen' | 'historial' | 'direcciones' | 'precios';

/**
 * Columnas de la tabla «Precio de cliente». El panel mide 380–420 px, así que
 * solo los dos montos tienen columna propia y la ganancia va bajo el nombre.
 */
const PRICES_GRID = 'grid-cols-[minmax(0,1fr)_86px_86px] gap-x-3';

/** «correo, RFC y código postal». */
function joinList(items: string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

export function CustomerDetailPanel({
  customer,
  metrics,
  today,
  prices,
  presentations,
  canSeePrices,
  canEditPrices,
  canQuote,
  canSell,
  canSeeSales,
  canSeeQuotes,
  canSeeReceivables,
  canRegisterPayment,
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
  onMoneyChanged,
}: {
  customer: CustomerRow;
  /** Lo que ya trae la lista (con `ventas.ver`): cifras al instante. */
  metrics: CustomerMetrics | null;
  /** Hoy en México (YYYY-MM-DD). */
  today: string;
  /** Zonas activas para las direcciones. */
  zones: { id: string; name: string }[];
  /** La dirección principal cambió: se vuelve a leer el cliente. */
  onAddressesChanged: () => void;
  /** Se registró un abono: la lista vuelve a leer los saldos. */
  onMoneyChanged: () => void;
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
  canRegisterPayment: boolean;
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
  const [tab, setTab] = React.useState<PanelTab>('resumen');
  const [payTarget, setPayTarget] = React.useState<ReceivableRow | null>(null);
  const canSeeHistory = canSeeSales || canSeeQuotes || canSeeReceivables;
  const canSeeDebts = canSeeSales || canSeeReceivables;
  const { state: history, reload } = useCustomerHistory(customer.id, canSeeHistory);

  const sells = canSell && customer.isActive;
  const menu: React.ReactNode[] = [];
  if (canQuote && customer.isActive) {
    menu.push(
      <DropdownMenuItem key="quote" asChild>
        <Link href={`/cotizaciones/nueva?cliente=${customer.id}` as Route}>
          <FilePlus2 />
          Nueva cotización
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (sells && canEdit) {
    menu.push(
      <DropdownMenuItem key="edit" onSelect={onEdit}>
        <Pencil />
        Editar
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

  const place = mapsPlace({
    point: parseMapCoordinates(customer.mapsUrl),
    address: customer.address,
    postalCode: customer.postalCode,
  });
  const phone = customer.phone ? formatPhone(customer.phone) : null;
  const whatsapp = whatsappUrl(customer.phone, 'Hola, le escribimos de Doña Huevos.');
  const directions = customer.mapsUrl ?? (place ? googleMapsSearchUrl(place) : null);
  const contacts: {
    key: string;
    href: string;
    icon: LucideIcon;
    label: string;
    /** Etiqueta corta cuando la ficha es angosta (celular). */
    short?: string;
    external: boolean;
  }[] = [];
  if (customer.phone && phone) {
    contacts.push({
      key: 'tel',
      href: `tel:${customer.phone}`,
      icon: Phone,
      label: phone,
      short: 'Llamar',
      external: false,
    });
  }
  if (whatsapp) {
    contacts.push({
      key: 'wa',
      href: whatsapp,
      icon: MessageCircle,
      label: 'WhatsApp',
      external: true,
    });
  }
  if (directions) {
    contacts.push({
      key: 'nav',
      href: directions,
      icon: Navigation,
      label: 'Cómo llegar',
      external: true,
    });
  }

  // Cifras: las del historial cuando llega; mientras, las de la lista.
  const ready = history.status === 'ready' ? history.data : null;
  const balance = ready?.balance ?? metrics?.balance ?? null;
  const overdue = ready?.overdueBalance ?? metrics?.overdue ?? 0;
  const activeSales = ready?.sales.filter((s) => s.status !== 'cancelada') ?? null;
  const lastDate = metrics?.lastDate ?? activeSales?.[0]?.date ?? null;
  const monthStart = `${today.slice(0, 8)}01`;
  const monthAmount =
    metrics?.amount ??
    activeSales?.filter((s) => s.date >= monthStart).reduce((sum, s) => sum + s.total, 0) ??
    0;
  const hasCredit = customer.creditLimit > 0;

  const tiles: React.ReactNode[] = [];
  if (canSeeDebts) {
    tiles.push(
      <PanelTile
        key="debe"
        label="Debe"
        value={balance === null ? <Skeleton className="h-8 w-28" /> : formatCurrency(balance)}
        valueClassName={cn('text-2xl', overdue > 0 && 'text-danger-text')}
        sub={
          balance === null
            ? undefined
            : overdue > 0
              ? `${formatCurrency(overdue)} vencido`
              : balance > 0
                ? 'Al corriente'
                : 'Sin adeudos'
        }
      />,
    );
  }
  tiles.push(
    hasCredit ? (
      <PanelTile
        key="credito"
        label={canSeeDebts ? 'Crédito disponible' : 'Límite de crédito'}
        value={formatCurrency(
          canSeeDebts ? Math.max(customer.creditLimit - (balance ?? 0), 0) : customer.creditLimit,
        )}
        valueClassName="text-2xl"
        sub={`${canSeeDebts ? `de ${formatCurrency(customer.creditLimit)} · ` : ''}${customer.creditDays} ${customer.creditDays === 1 ? 'día' : 'días'} de crédito`}
      />
    ) : (
      <PanelTile
        key="credito"
        label="Crédito"
        value="De contado"
        valueClassName="text-text-tertiary text-2xl"
        sub="Sin crédito autorizado"
      />
    ),
  );
  if (canSeeSales) {
    tiles.push(
      <PanelTile
        key="ultima"
        label="Última compra"
        value={lastDate ? formatDate(lastDate).slice(0, 5) : 'Sin compras'}
        valueClassName={cn('text-2xl', !lastDate && 'text-text-tertiary')}
        sub={
          lastDate
            ? `${agoLabel(lastDate, today)}${monthAmount > 0 ? ` · ${formatCurrency(monthAmount)} este mes` : ''}`
            : undefined
        }
        className={tiles.length === 2 ? 'col-span-2 @xl/detail:col-span-1' : undefined}
      />,
    );
  }

  const fields: { key: string; label: string; value: React.ReactNode; wide?: boolean }[] = [];
  if (customer.phone) {
    fields.push({
      key: 'tel',
      label: 'Teléfono',
      value: (
        <a href={`tel:${customer.phone}`} className="tabular-nums hover:underline">
          {phone}
        </a>
      ),
    });
  }
  if (customer.email) {
    fields.push({
      key: 'mail',
      label: 'Correo',
      value: (
        <a href={`mailto:${customer.email}`} className="break-all hover:underline">
          {customer.email}
        </a>
      ),
    });
  }
  if (customer.zoneName) fields.push({ key: 'zona', label: 'Zona', value: customer.zoneName });
  if (customer.branch) fields.push({ key: 'suc', label: 'Sucursal', value: customer.branch });
  if (customer.address || customer.postalCode) {
    fields.push({
      key: 'dir',
      label: 'Dirección',
      value: [customer.address, customer.postalCode && `CP ${customer.postalCode}`]
        .filter(Boolean)
        .join(' · '),
      wide: true,
    });
  }
  fields.push({
    key: 'alta',
    label: 'Cliente desde',
    value: <span className="tabular-nums">{formatDate(customer.createdAt)}</span>,
  });
  const missing = [
    !customer.phone && 'teléfono',
    !customer.email && 'correo',
    !customer.address && 'dirección',
    customer.address && !customer.postalCode && 'código postal',
  ].filter(Boolean) as string[];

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
            sells ? (
              <Link
                href={`/ventas/nueva?cliente=${customer.id}` as Route}
                className={SPLIT_ACTION_CLASS}
              >
                <Receipt className="size-3.5" strokeWidth={1.5} />
                Nuevo pedido
              </Link>
            ) : canEdit ? (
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
      <Tabs value={tab} onValueChange={(v) => setTab(v as PanelTab)} className="gap-4">
        <PanelHero>
          <div className="flex items-center gap-3 p-4 pb-3">
            {customer.imageUrl ? (
              <a
                href={customer.imageUrl}
                target="_blank"
                rel="noreferrer"
                className="focus-visible:shadow-focus shrink-0 rounded-xl outline-none"
                aria-label={`Ver la foto de ${customer.name}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={customer.imageUrl}
                  alt=""
                  className="bg-bg-elevated size-14 rounded-xl object-cover"
                />
              </a>
            ) : (
              <Avatar name={customer.name} size={48} square />
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2">
                <h2
                  id={headingId}
                  tabIndex={-1}
                  className="text-text-primary text-base font-semibold break-words outline-none"
                >
                  {customer.name}
                </h2>
                {!customer.isActive && <ActiveStatusDot active={false} />}
              </div>
              <p className="text-text-tertiary text-xs tabular-nums">
                {customer.folio} · {customer.customerTypeName} ·{' '}
                {customer.zoneName ? `Zona ${customer.zoneName}` : 'Sin zona'}
              </p>
              {customer.contactName && (
                <p className="text-text-tertiary text-xs">Encargado: {customer.contactName}</p>
              )}
            </div>
          </div>
          {contacts.length > 0 && (
            <div
              className={cn(
                'grid gap-2 px-4 pb-4',
                contacts.length === 3
                  ? 'grid-cols-3'
                  : contacts.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-1',
              )}
            >
              {contacts.map((c) => (
                <a
                  key={c.key}
                  href={c.href}
                  {...(c.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                  className="border-border-subtle text-text-primary hover:bg-row-hover focus-visible:shadow-focus flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition-colors duration-150 outline-none"
                >
                  <c.icon className="size-3.5 shrink-0" strokeWidth={1.5} />
                  {c.short ? (
                    <>
                      <span className="truncate tabular-nums @md/detail:hidden">{c.short}</span>
                      <span className="hidden truncate tabular-nums @md/detail:inline">
                        {c.label}
                      </span>
                    </>
                  ) : (
                    <span className="truncate tabular-nums">{c.label}</span>
                  )}
                </a>
              ))}
            </div>
          )}
          {/* En anchos angostos los tabs se desplazan en horizontal (sin cortar el subrayado). */}
          <div className="border-border-subtle overflow-x-auto border-t pb-px [scrollbar-width:none]">
            <TabsList variant="line" className="w-max min-w-full px-4">
              <TabsTrigger value="resumen">Resumen</TabsTrigger>
              {canSeeHistory && <TabsTrigger value="historial">Historial</TabsTrigger>}
              <TabsTrigger value="direcciones">Direcciones</TabsTrigger>
              {canSeePrices && <TabsTrigger value="precios">Precios</TabsTrigger>}
            </TabsList>
          </div>
        </PanelHero>

        <TabsContent value="resumen" className="space-y-4">
          <div
            className={cn(
              'grid gap-3',
              tiles.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
              tiles.length === 3 && '@xl/detail:grid-cols-3',
            )}
          >
            {tiles}
          </div>

          {canSeeDebts && (
            <CustomerDebts
              state={history}
              customer={customer}
              canSeeReceivables={canSeeReceivables}
              canRegisterPayment={canRegisterPayment}
              onPay={setPayTarget}
            />
          )}

          {canSeeSales && (
            <RecentSales
              state={history}
              canSeeSales={canSeeSales}
              onSeeAll={() => setTab('historial')}
            />
          )}

          <PanelSubCard
            title="Datos"
            action={
              canEdit ? (
                <button
                  type="button"
                  onClick={onEdit}
                  className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm text-xs transition-colors duration-150 outline-none"
                >
                  <Pencil className="size-3.5" strokeWidth={1.5} />
                  Editar
                </button>
              ) : undefined
            }
          >
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl/detail:grid-cols-3">
              {fields.map((f) => (
                <PanelField
                  key={f.key}
                  label={f.label}
                  className={f.wide ? 'col-span-2 @3xl/detail:col-span-3' : undefined}
                >
                  {f.value}
                </PanelField>
              ))}
            </dl>
            {missing.length > 0 && (
              <p className="text-text-tertiary mt-3 text-xs">
                Falta: {joinList(missing)}
                {canEdit && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={onEdit}
                      className="text-text-primary focus-visible:shadow-focus cursor-pointer rounded-sm underline underline-offset-2 outline-none"
                    >
                      Completar
                    </button>
                  </>
                )}
              </p>
            )}
            {place && (
              <div className="mt-3 space-y-2">
                <GoogleMapEmbed
                  key={customer.id}
                  place={place}
                  title={`Mapa de ${customer.name}`}
                  className="h-40"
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
          </PanelSubCard>

          <PanelSubCard
            title="Datos fiscales"
            action={
              canEdit ? (
                <button
                  type="button"
                  onClick={onEdit}
                  className="text-soft-foreground hover:text-foreground focus-visible:shadow-focus inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm text-xs transition-colors duration-150 outline-none"
                >
                  <Pencil className="size-3.5" strokeWidth={1.5} />
                  Editar
                </button>
              ) : undefined
            }
          >
            <TaxSummary tax={customer.tax} onComplete={canEdit ? onEdit : undefined} />
            <p className="text-muted-foreground mt-2 text-xs">
              {customer.tax.alwaysInvoice
                ? 'Siempre pide factura: sus cotizaciones y pedidos nuevos llegan con «Requiere factura».'
                : 'Pide factura solo cuando se marca en la cotización o el pedido.'}
            </p>
          </PanelSubCard>

          <PanelSubCard title="Observaciones">
            <p className="text-text-secondary text-sm whitespace-pre-line">
              {customer.notes || 'Sin observaciones.'}
            </p>
          </PanelSubCard>
        </TabsContent>

        <TabsContent value="historial">
          <div className="bg-bg-surface overflow-hidden rounded-2xl">
            <CustomerHistoryTab
              state={history}
              canSeeSales={canSeeSales}
              canSeeQuotes={canSeeQuotes}
            />
          </div>
        </TabsContent>

        <TabsContent value="direcciones">
          <div className="bg-bg-surface overflow-hidden rounded-2xl">
            <CustomerAddressesTab
              key={customer.id}
              customerId={customer.id}
              zones={zones}
              canEdit={canEdit && customer.isActive}
              onChanged={onAddressesChanged}
            />
          </div>
        </TabsContent>

        <TabsContent value="precios">
          <div className="bg-bg-surface overflow-hidden rounded-2xl pb-1">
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
          </div>
        </TabsContent>
      </Tabs>

      <PaymentSheet
        open={payTarget !== null}
        target={
          payTarget
            ? {
                saleId: payTarget.saleId,
                folio: payTarget.folio,
                customerName: customer.name,
                total: payTarget.total,
                paidAmount: payTarget.paidAmount,
                balance: payTarget.balance,
              }
            : null
        }
        onOpenChange={(o) => !o && setPayTarget(null)}
        onSaved={() => {
          reload();
          onMoneyChanged();
        }}
      />
    </DetailPanelFrame>
  );
}
