'use client';

/**
 * M3 · Ficha de proveedor en panel con tabs Datos · Compras · Precios (las
 * dos últimas solo con `compras.ver`). Primaria «Editar | ⌄» con
 * `proveedores.editar`; «Registrar compra» con `compras.registrar`;
 * Desactivar / Reactivar con `proveedores.desactivar`.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { Package, Pencil, ShoppingCart, Tag, Truck, TruckElectric } from 'lucide-react';

import { EmptyState } from '@/components/patterns/EmptyState';
import { DenseList, DenseRow, IconCircle } from '@/components/shared/DetailCard';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
  PanelLinkAction,
  PanelSubCard,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import type { SupplierPriceEntry, SupplierPurchaseSummary } from '@/lib/purchases/model';
import type { SupplierRow } from '@/lib/suppliers/queries';

type PanelTab = 'datos' | 'compras' | 'precios';

export function SupplierDetailPanel({
  supplier,
  purchases,
  prices,
  canSeePurchases,
  canRegisterPurchase,
  canEdit,
  canDeactivate,
  busy,
  onClose,
  onEdit,
  onEditProducts,
  onDeactivate,
  onReactivate,
}: {
  supplier: SupplierRow;
  /** Compras de este proveedor, más recientes primero. */
  purchases: SupplierPurchaseSummary[];
  /** Historial de precios de este proveedor, más reciente primero. */
  prices: SupplierPriceEntry[];
  canSeePurchases: boolean;
  canRegisterPurchase: boolean;
  canEdit: boolean;
  canDeactivate: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onEditProducts: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
}) {
  const headingId = React.useId();
  const [tab, setTab] = React.useState<PanelTab>('datos');

  // Un renglón por presentación: el primero es el último precio, el resto su historial.
  const priceGroups = React.useMemo(() => {
    const groups = new Map<string, SupplierPriceEntry[]>();
    for (const entry of prices) {
      const list = groups.get(entry.presentationId) ?? [];
      list.push(entry);
      groups.set(entry.presentationId, list);
    }
    return [...groups.values()].sort((a, b) =>
      `${a[0]!.productName} ${a[0]!.presentationName}`.localeCompare(
        `${b[0]!.productName} ${b[0]!.presentationName}`,
        'es',
      ),
    );
  }, [prices]);

  const menu: React.ReactNode[] = [];
  if (canRegisterPurchase && supplier.isActive) {
    menu.push(
      <DropdownMenuItem key="purchase" asChild>
        <Link href={`/compras/nueva?proveedor=${supplier.id}` as Route}>
          <ShoppingCart />
          Registrar compra
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (canEdit) {
    menu.push(
      <DropdownMenuItem key="products" onSelect={onEditProducts}>
        <Package />
        Productos que surte
      </DropdownMenuItem>,
    );
  }
  if (canDeactivate) {
    if (menu.length > 0) menu.push(<DropdownMenuSeparator key="sep" />);
    menu.push(
      supplier.isActive ? (
        <DropdownMenuItem key="deactivate" variant="destructive" onSelect={onDeactivate}>
          <Truck />
          Desactivar
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem key="reactivate" onSelect={onReactivate} disabled={busy}>
          <TruckElectric />
          Reactivar
        </DropdownMenuItem>
      ),
    );
  }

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
          lead={<Avatar name={supplier.company ?? supplier.name} size={32} square tone="neutral" />}
          title={supplier.name}
          subtitle={
            <>
              <span className="tabular-nums">{supplier.folio}</span>
              {supplier.company && ` · ${supplier.company}`}
            </>
          }
          badges={
            <>
              <Badge tone="neutral">
                {supplier.products.length}{' '}
                {supplier.products.length === 1 ? 'producto' : 'productos'}
              </Badge>
              <Badge tone={supplier.isActive ? 'success' : 'danger'}>
                {supplier.isActive ? 'Activo' : 'Inactivo'}
              </Badge>
            </>
          }
        />
        <Tabs value={tab} onValueChange={(v) => setTab(v as PanelTab)}>
          {/* En anchos angostos los tabs se desplazan en horizontal (sin cortar el subrayado). */}
          <div className="overflow-x-auto pb-px [scrollbar-width:none]">
            <TabsList variant="line" className="w-max min-w-full px-4">
              <TabsTrigger value="datos">Datos</TabsTrigger>
              {canSeePurchases && <TabsTrigger value="compras">Compras</TabsTrigger>}
              {canSeePurchases && <TabsTrigger value="precios">Precios</TabsTrigger>}
            </TabsList>
          </div>

          <TabsContent value="datos">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 @3xl/detail:grid-cols-3">
              <PanelField label="Teléfono">
                {supplier.phone ? (
                  <a href={`tel:${supplier.phone}`} className="tabular-nums hover:underline">
                    {supplier.phone}
                  </a>
                ) : (
                  <span className="text-text-tertiary">—</span>
                )}
              </PanelField>
              <PanelField label="Correo">
                {supplier.email ? (
                  <a href={`mailto:${supplier.email}`} className="break-all hover:underline">
                    {supplier.email}
                  </a>
                ) : (
                  <span className="text-text-tertiary">—</span>
                )}
              </PanelField>
              <PanelField label="Empresa">
                {supplier.company ?? <span className="text-text-tertiary">—</span>}
              </PanelField>
              <PanelField label="Dirección" className="col-span-2 @3xl/detail:col-span-3">
                {supplier.address ?? <span className="text-text-tertiary">—</span>}
              </PanelField>
            </dl>
            <PanelFoot>
              <span>Alta el</span>
              <span className="text-text-secondary tabular-nums">
                {formatDate(supplier.createdAt)}
              </span>
            </PanelFoot>
          </TabsContent>

          <TabsContent value="compras">
            {purchases.length === 0 ? (
              <EmptyState
                className="min-h-[240px]"
                title="Sin compras todavía"
                description="Las compras registradas a este proveedor aparecerán aquí con su total."
              />
            ) : (
              <>
                <DenseList className="mt-0 border-t-0">
                  {purchases.map((p) => (
                    <DenseRow
                      key={p.id}
                      lead={<IconCircle icon={ShoppingCart} tone="success" />}
                      title={<span className="tabular-nums">{formatDate(p.date)}</span>}
                      sub={
                        <>
                          <span className="tabular-nums">{p.folio}</span> · {p.lineCount}{' '}
                          {p.lineCount === 1 ? 'línea' : 'líneas'}
                        </>
                      }
                      right={
                        <span className="text-text-primary text-sm font-semibold tabular-nums">
                          {formatCurrency(p.total)}
                        </span>
                      }
                      href={`/compras?ver=${p.id}` as Route}
                      ariaLabel={`Ver la compra ${p.folio}`}
                      className="px-4"
                    />
                  ))}
                </DenseList>
                <PanelFoot>
                  <span>
                    {purchases.length} {purchases.length === 1 ? 'compra' : 'compras'} por
                  </span>
                  <span className="text-text-secondary tabular-nums">
                    {formatCurrency(purchases.reduce((sum, p) => sum + p.total, 0))}
                  </span>
                </PanelFoot>
              </>
            )}
          </TabsContent>
          <TabsContent value="precios">
            {priceGroups.length === 0 ? (
              <EmptyState
                className="min-h-[240px]"
                title="Sin precios de compra"
                description="El último precio y el historial por producto aparecerán con la primera compra."
              />
            ) : (
              <DenseList className="mt-0 border-t-0">
                {priceGroups.map((group) => {
                  const [last, ...previous] = group;
                  if (!last) return null;
                  return (
                    <DenseRow
                      key={last.presentationId}
                      lead={<IconCircle icon={Tag} />}
                      title={`${last.productName} · ${last.presentationName}`}
                      sub={
                        <>
                          <span className="tabular-nums">Último el {formatDate(last.date)}</span>
                          {previous.length > 0 && (
                            <span className="tabular-nums">
                              {' '}
                              · antes{' '}
                              {previous
                                .slice(0, 3)
                                .map((h) => formatCurrency(h.price))
                                .join(', ')}
                              {previous.length > 3 && ` y ${previous.length - 3} más`}
                            </span>
                          )}
                        </>
                      }
                      right={
                        <span className="text-text-primary text-sm font-semibold tabular-nums">
                          {formatCurrency(last.price)}
                        </span>
                      }
                      className="px-4"
                    />
                  );
                })}
              </DenseList>
            )}
          </TabsContent>
        </Tabs>
      </PanelHero>

      {tab === 'datos' && (
        <>
          <PanelSubCard
            title="Productos que surte"
            action={
              canEdit ? (
                <PanelLinkAction onClick={onEditProducts} icon={Pencil}>
                  Editar
                </PanelLinkAction>
              ) : undefined
            }
          >
            {supplier.products.length === 0 ? (
              <p className="text-text-tertiary text-sm">Todavía no tiene productos ligados.</p>
            ) : (
              <DenseList className="mt-0 -mx-4 border-t-0">
                {supplier.products.map((p) => (
                  <DenseRow
                    key={p.id}
                    lead={<IconCircle icon={Package} />}
                    title={p.name}
                    sub={
                      <>
                        <span className="tabular-nums">{p.folio}</span>
                        {!p.isActive && ' · producto inactivo'}
                      </>
                    }
                    className="px-4"
                  />
                ))}
              </DenseList>
            )}
          </PanelSubCard>

          <PanelSubCard title="Observaciones">
            <p className="text-text-secondary text-sm whitespace-pre-line">
              {supplier.notes || 'Sin observaciones.'}
            </p>
          </PanelSubCard>
        </>
      )}
    </DetailPanelFrame>
  );
}
