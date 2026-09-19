'use client';

/**
 * M3 · Ficha de cliente en panel con tabs Datos · Precios · Historial ·
 * Adeudos (las tres últimas vacías hasta las fases de precios y ventas).
 * Primaria «Editar | ⌄» solo con `clientes.editar`; Desactivar / Reactivar
 * detrás del chevron solo con `clientes.desactivar`.
 */

import * as React from 'react';
import { ExternalLink, Pencil, UserRoundCheck, UserRoundX } from 'lucide-react';

import { EmptyState } from '@/components/patterns/EmptyState';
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

type PanelTab = 'datos' | 'precios' | 'historial' | 'adeudos';

export function CustomerDetailPanel({
  customer,
  canEdit,
  canDeactivate,
  busy,
  onClose,
  onEdit,
  onDeactivate,
  onReactivate,
}: {
  customer: CustomerRow;
  canEdit: boolean;
  canDeactivate: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
}) {
  const headingId = React.useId();
  const [tab, setTab] = React.useState<PanelTab>('datos');

  const menu: React.ReactNode[] = [];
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
              <TabsTrigger value="precios">Precios</TabsTrigger>
              <TabsTrigger value="historial">Historial</TabsTrigger>
              <TabsTrigger value="adeudos">Adeudos</TabsTrigger>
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
            <EmptyState
              className="min-h-[240px]"
              title="Sin precios especiales"
              description="Aquí verás los precios especiales de este cliente, con su vigencia, cuando se registren."
            />
          </TabsContent>
          <TabsContent value="historial">
            <EmptyState
              className="min-h-[240px]"
              title="Sin movimientos todavía"
              description="Las ventas, cotizaciones y pagos de este cliente aparecerán aquí."
            />
          </TabsContent>
          <TabsContent value="adeudos">
            <EmptyState
              className="min-h-[240px]"
              title="Sin adeudos"
              description="Las ventas a crédito pendientes de este cliente aparecerán aquí."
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
