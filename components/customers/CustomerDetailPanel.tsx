'use client';

/**
 * M3 · Ficha de cliente en panel con tabs Datos · Precios · Historial ·
 * Adeudos. Historial (ventas, cotizaciones, pagos) y Adeudos (cuentas por
 * cobrar con saldo) se cargan al abrir la tab. Precios solo con
 * `precios.ver`: precios especiales por estado, alta y edición en drawer con
 * `precios.editar`. Primaria «Editar | ⌄» solo con `clientes.editar`;
 * «Nueva venta» con `ventas.crear` y «Nueva cotización» con
 * `cotizaciones.crear`; Desactivar / Reactivar detrás
 * del chevron solo con `clientes.desactivar`.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import {
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Receipt,
  Tag,
  UserRoundCheck,
  UserRoundX,
} from 'lucide-react';

import { CustomerAddressesTab } from '@/components/customers/CustomerAddressesTab';
import {
  CustomerDebtsTab,
  CustomerHistoryTab,
  useCustomerHistory,
} from '@/components/customers/CustomerHistoryTabs';
import { EmptyState } from '@/components/patterns/EmptyState';
import { DenseList, DenseRow, IconCircle } from '@/components/shared/DetailCard';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
  PanelSubCard,
  PanelTile,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PRICE_TIER_LABEL } from '@/lib/catalogs/catalogs';
import type { CustomerRow } from '@/lib/customers/queries';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { CUSTOMER_PRICE_STATUS_LABEL, type CustomerPriceRow } from '@/lib/pricing/model';

type PanelTab = 'datos' | 'direcciones' | 'precios' | 'historial' | 'adeudos';

const PRICE_TONE = {
  vigente: 'success',
  programado: 'info',
  vencido: 'neutral',
  inactivo: 'neutral',
} as const;

function validity(price: CustomerPriceRow): string {
  if (price.startsAt && price.endsAt) {
    return `del ${formatDate(price.startsAt)} al ${formatDate(price.endsAt)}`;
  }
  if (price.startsAt) return `desde el ${formatDate(price.startsAt)}`;
  if (price.endsAt) return `hasta el ${formatDate(price.endsAt)}`;
  return 'sin vencimiento';
}

export function CustomerDetailPanel({
  customer,
  prices,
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
  onEditPrice,
  zones,
  onAddressesChanged,
}: {
  customer: CustomerRow;
  /** Zonas activas para las direcciones. */
  zones: { id: string; name: string }[];
  /** La dirección principal cambió: se vuelve a leer el cliente. */
  onAddressesChanged: () => void;
  /** Precios especiales de este cliente, vigentes primero. */
  prices: CustomerPriceRow[];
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
  /** null = alta de precio especial. */
  onEditPrice: (price: CustomerPriceRow | null) => void;
}) {
  const headingId = React.useId();
  const [tab, setTab] = React.useState<PanelTab>('datos');
  const canSeeHistory = canSeeSales || canSeeQuotes || canSeeReceivables;
  const canSeeDebts = canSeeSales || canSeeReceivables;
  const history = useCustomerHistory(customer.id, tab === 'historial' || tab === 'adeudos');

  const menu: React.ReactNode[] = [];
  if (canSell && customer.isActive) {
    menu.push(
      <DropdownMenuItem key="sale" asChild>
        <Link href={`/ventas/nueva?cliente=${customer.id}` as Route}>
          <Receipt />
          Nueva venta
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (canQuote && customer.isActive) {
    menu.push(
      <DropdownMenuItem key="quote" asChild>
        <Link href={`/cotizaciones/nueva?cliente=${customer.id}` as Route}>
          <FileText />
          Nueva cotización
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
          lead={<Avatar name={customer.name} size={32} square={Boolean(customer.businessName)} />}
          title={customer.name}
          subtitle={
            <>
              <span className="font-mono">{customer.folio}</span>
              {customer.businessName && ` · ${customer.businessName}`}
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
              <PanelTile
                label="Límite de crédito"
                value={hasCredit ? formatCurrency(customer.creditLimit) : 'Sin crédito'}
                valueClassName={hasCredit ? undefined : 'text-text-tertiary text-2xl'}
                sub={
                  hasCredit
                    ? `${customer.creditDays} ${customer.creditDays === 1 ? 'día' : 'días'} de crédito · tarifa ${PRICE_TIER_LABEL[customer.priceTier].toLowerCase()}`
                    : `Vende de contado · tarifa ${PRICE_TIER_LABEL[customer.priceTier].toLowerCase()}`
                }
              />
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
                    <span className="font-mono text-xs">{customer.rfc}</span>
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
                <PanelField label="Dirección" className="col-span-2 @3xl/detail:col-span-3">
                  {customer.address ?? <span className="text-text-tertiary">—</span>}
                </PanelField>
              </dl>
            </div>
            <PanelFoot>
              <span>Alta el</span>
              <span className="text-text-secondary tabular-nums">
                {formatDate(customer.createdAt)}
              </span>
            </PanelFoot>
          </TabsContent>

          <TabsContent value="precios">
            <div className="flex items-center justify-between gap-3 px-4 pt-4">
              <p className="text-text-secondary text-sm">
                Tarifa por defecto:{' '}
                <span className="text-text-primary font-medium">
                  {PRICE_TIER_LABEL[customer.priceTier]}
                </span>
              </p>
              {canEditPrices && (
                <button
                  type="button"
                  onClick={() => onEditPrice(null)}
                  className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-sm text-xs transition-colors outline-none"
                >
                  <Plus className="size-3.5" strokeWidth={1.5} />
                  Agregar precio especial
                </button>
              )}
            </div>
            {prices.length === 0 ? (
              <EmptyState
                className="min-h-[220px]"
                title="Sin precios especiales"
                description="Este cliente paga su tarifa por defecto; el mayoreo también aplica por cantidad."
              />
            ) : (
              <DenseList className="mt-3">
                {prices.map((p) => (
                  <DenseRow
                    key={p.id}
                    lead={<IconCircle icon={Tag} tone={PRICE_TONE[p.status]} />}
                    title={`${p.productName} · ${p.presentationName}`}
                    sub={
                      <span className="tabular-nums">
                        {CUSTOMER_PRICE_STATUS_LABEL[p.status]} · {validity(p)} · normal{' '}
                        {formatCurrency(p.generalPrice)}
                      </span>
                    }
                    right={
                      <span
                        className={
                          p.status === 'vigente'
                            ? 'text-text-primary text-sm font-medium tabular-nums'
                            : 'text-text-tertiary text-sm tabular-nums'
                        }
                      >
                        {formatCurrency(p.price)}
                      </span>
                    }
                    onClick={canEditPrices ? () => onEditPrice(p) : undefined}
                    ariaLabel={`Editar el precio especial de ${p.productName} · ${p.presentationName}`}
                    className="px-4"
                  />
                ))}
              </DenseList>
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
