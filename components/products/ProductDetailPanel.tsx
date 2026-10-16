'use client';

/**
 * M3 · Ficha de producto en panel: hero con folio y unidad base, tile del
 * precio de lista de la presentación por defecto (con costo y ganancia),
 * lista densa de presentaciones (`DenseList`) con menú por fila, y
 * observaciones. Primaria «Editar | ⌄» con `productos.editar` (Nueva
 * presentación detrás del chevron); «Ajustar precios» con `precios.editar`,
 * que además avisa cuando el costo cambió y los precios no se han movido;
 * «Ver movimientos» con `inventario.ver` (lleva al tab de Movimientos filtrado
 * por el producto); Desactivar / Reactivar con `productos.desactivar`.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Egg,
  MoreHorizontal,
  PackageCheck,
  PackageX,
  Pencil,
  Plus,
  Scale,
  Star,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';

import { DenseList, DenseRow, ImageCircle, RowPill } from '@/components/shared/DetailCard';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
  PanelLinkAction,
  PanelSubCard,
  PanelTile,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatCurrency, formatDate, formatNumber } from '@/lib/i18n/formatters';
import { COST_SOURCE_LABEL, profitOf, type PendingCostChange } from '@/lib/pricing/model';
import { savePresentationAction, setPresentationActiveAction } from '@/lib/products/actions';
import {
  defaultPresentation,
  presentationImage,
  unitLabel,
  type PresentationRow,
  type ProductRow,
} from '@/lib/products/model';
import { cn } from '@/lib/utils';

export function ProductDetailPanel({
  product,
  canEdit,
  canDeactivate,
  canAdjustPrices,
  canSeeMovements,
  pendingCosts,
  busy,
  onClose,
  onEdit,
  onAddPresentation,
  onEditPresentation,
  onDeactivate,
  onReactivate,
  onChanged,
}: {
  product: ProductRow;
  canEdit: boolean;
  canDeactivate: boolean;
  /** `precios.editar`: «Ajustar precios» y el aviso de costo por trasladar. */
  canAdjustPrices: boolean;
  /** `inventario.ver`: «Ver movimientos» de este producto. */
  canSeeMovements: boolean;
  /** Cambios de costo de este producto que no se han trasladado a los precios. */
  pendingCosts: PendingCostChange[];
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onAddPresentation: () => void;
  onEditPresentation: (presentation: PresentationRow) => void;
  onDeactivate: () => void;
  onReactivate: () => void;
  onChanged: () => void;
}) {
  const headingId = React.useId();
  const [rowBusy, setRowBusy] = React.useState<string | null>(null);
  const def = defaultPresentation(product);
  const adjustHref = `/precios/ajustar?producto=${product.id}` as Route;
  const movementsHref = `/inventario?tab=movimientos&producto=${product.id}` as Route;

  const menu: React.ReactNode[] = [];
  if (canEdit) {
    menu.push(
      <DropdownMenuItem key="add" onSelect={onAddPresentation}>
        <Plus />
        Nueva presentación
      </DropdownMenuItem>,
    );
  }
  if (canAdjustPrices && product.isActive) {
    menu.push(
      <DropdownMenuItem key="adjust" asChild>
        <Link href={adjustHref}>
          <Scale />
          Ajustar precios
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (canSeeMovements) {
    menu.push(
      <DropdownMenuItem key="movements" asChild>
        <Link href={movementsHref}>
          <ArrowLeftRight />
          Ver movimientos
        </Link>
      </DropdownMenuItem>,
    );
  }
  if (canDeactivate) {
    if (menu.length > 0) menu.push(<DropdownMenuSeparator key="sep" />);
    menu.push(
      product.isActive ? (
        <DropdownMenuItem key="deactivate" variant="destructive" onSelect={onDeactivate}>
          <PackageX />
          Desactivar
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem key="reactivate" onSelect={onReactivate} disabled={busy}>
          <PackageCheck />
          Reactivar
        </DropdownMenuItem>
      ),
    );
  }

  async function makeDefault(p: PresentationRow) {
    setRowBusy(p.id);
    // Sin campos de imagen: la RPC deja la foto como está.
    const formData = new FormData();
    formData.set('productId', product.id);
    formData.set('id', p.id);
    formData.set('name', p.name);
    formData.set('factor', String(p.factor));
    formData.set('purchasePrice', String(p.purchasePrice));
    formData.set('generalPrice', String(p.generalPrice));
    formData.set('isDefault', 'true');
    const res = await savePresentationAction(formData);
    setRowBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${p.name} es ahora la presentación predeterminada`);
    onChanged();
  }

  async function setPresentationActive(p: PresentationRow, active: boolean) {
    setRowBusy(p.id);
    const res = await setPresentationActiveAction(p.id, active);
    setRowBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(active ? `${p.name} reactivada` : `${p.name} desactivada`);
    onChanged();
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
          lead={
            <ImageCircle
              src={product.imageUrl}
              alt={`Foto de ${product.name}`}
              icon={Egg}
              tone={product.isActive ? 'warning' : 'neutral'}
              className="size-10"
            />
          }
          title={product.name}
          subtitle={
            <>
              <span className="tabular-nums">{product.folio}</span> · unidad base:{' '}
              {product.baseUnit}
            </>
          }
          badges={
            <>
              <Badge tone="neutral">
                Stock mínimo {formatNumber(product.minStock)}{' '}
                {unitLabel(product.baseUnit, product.minStock)}
              </Badge>
              <Badge tone={product.isActive ? 'success' : 'danger'}>
                {product.isActive ? 'Activo' : 'Inactivo'}
              </Badge>
            </>
          }
        />
        <div className="grid gap-4 p-4 @2xl/detail:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div className="space-y-3">
            {product.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.imageUrl}
                alt={`Foto de ${product.name}`}
                className="bg-bg-elevated h-32 w-full rounded-xl object-cover"
              />
            )}
            <PanelTile
              label={def ? `Precio de lista · ${def.name}` : 'Precio de lista'}
              value={def ? formatCurrency(def.generalPrice) : '—'}
              sub={
                def
                  ? costLine(def.generalPrice, def.purchasePrice)
                  : 'Sin presentación predeterminada'
              }
            />
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl/detail:grid-cols-3">
            <PanelField label="Presentaciones">
              <span className="tabular-nums">
                {product.presentations.filter((p) => p.isActive).length}{' '}
                {product.presentations.filter((p) => p.isActive).length === 1
                  ? 'activa'
                  : 'activas'}
              </span>
            </PanelField>
            <PanelField label="Predeterminada">
              {def ? (
                <>
                  {def.name}
                  <span className="text-text-tertiary ml-1 text-xs tabular-nums">
                    = {formatNumber(def.factor)} {unitLabel(product.baseUnit, def.factor)}
                  </span>
                </>
              ) : (
                <span className="text-text-tertiary">—</span>
              )}
            </PanelField>
            <PanelField label="Existencia">
              <span className="text-text-tertiary">Se muestra en Existencias</span>
            </PanelField>
          </dl>
        </div>
        {canAdjustPrices && pendingCosts.length > 0 && (
          <div className="px-4 pb-4">
            <div
              role="status"
              className="border-warning/40 bg-warning-subtle text-warning-text flex flex-wrap items-start gap-x-3 gap-y-2 rounded-md border px-3 py-2.5 text-sm"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
              <div className="min-w-0 flex-1 space-y-0.5">
                {pendingCosts.map((c) => (
                  <p key={c.presentationId} className="tabular-nums">
                    El costo de {c.presentationName} {c.toCost > c.fromCost ? 'subió' : 'bajó'} de{' '}
                    {formatCurrency(c.fromCost)} a {formatCurrency(c.toCost)} por{' '}
                    {COST_SOURCE_LABEL[c.source]}.
                  </p>
                ))}
                <p className="text-xs">Tus precios todavía no se mueven.</p>
              </div>
              <Button variant="outline" size="sm" asChild className="shrink-0">
                <Link href={adjustHref}>Ajustar precios</Link>
              </Button>
            </div>
          </div>
        )}
        <PanelFoot>
          <span>Alta el</span>
          <span className="text-text-secondary tabular-nums">{formatDate(product.createdAt)}</span>
          <span>· última edición {formatDate(product.updatedAt)}</span>
        </PanelFoot>
      </PanelHero>

      <PanelSubCard
        title="Presentaciones"
        action={
          canEdit ? (
            <PanelLinkAction onClick={onAddPresentation} icon={Plus}>
              Agregar
            </PanelLinkAction>
          ) : undefined
        }
      >
        <DenseList className="mt-0 -mx-4 border-t-0">
          {product.presentations.map((p) => (
            <DenseRow
              key={p.id}
              className={cn('px-4', !p.isActive && 'opacity-60')}
              lead={
                <ImageCircle
                  src={presentationImage(product, p)}
                  alt={`Foto de ${p.name}`}
                  icon={p.isDefault ? Star : Egg}
                  tone={p.isDefault ? 'warning' : 'neutral'}
                />
              }
              title={
                <>
                  {p.name}
                  {p.isDefault && (
                    <span className="text-text-tertiary ml-1.5 text-xs font-normal">
                      predeterminada
                    </span>
                  )}
                  {!p.isActive && (
                    <span className="text-text-tertiary ml-1.5 text-xs font-normal">inactiva</span>
                  )}
                </>
              }
              sub={
                <>
                  = {formatNumber(p.factor)} {unitLabel(product.baseUnit, p.factor)} ·{' '}
                  {costLine(p.generalPrice, p.purchasePrice)}
                </>
              }
              right={
                <>
                  <RowPill className="text-text-primary">{formatCurrency(p.generalPrice)}</RowPill>
                  {canEdit && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Acciones de ${p.name}`}
                          disabled={rowBusy === p.id}
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem onSelect={() => onEditPresentation(p)}>
                          <Pencil />
                          Editar
                        </DropdownMenuItem>
                        {!p.isDefault && (
                          <DropdownMenuItem onSelect={() => void makeDefault(p)}>
                            <Star />
                            Hacer predeterminada
                          </DropdownMenuItem>
                        )}
                        {!p.isDefault && (
                          <>
                            <DropdownMenuSeparator />
                            {p.isActive ? (
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() => void setPresentationActive(p, false)}
                              >
                                <PackageX />
                                Desactivar
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                onSelect={() => void setPresentationActive(p, true)}
                              >
                                <PackageCheck />
                                Reactivar
                              </DropdownMenuItem>
                            )}
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </>
              }
            />
          ))}
        </DenseList>
      </PanelSubCard>

      <PanelSubCard title="Observaciones">
        <p className="text-text-secondary text-sm whitespace-pre-line">
          {product.notes || 'Sin observaciones.'}
        </p>
      </PanelSubCard>
    </DetailPanelFrame>
  );
}

/** «costo $700 · gana $150»; sin costo capturado lo dice. */
function costLine(price: number, cost: number): string {
  const profit = profitOf(price, cost);
  if (profit === null) return 'sin costo capturado';
  return `costo ${formatCurrency(cost)} · ${profit < 0 ? 'pierde' : 'gana'} ${formatCurrency(Math.abs(profit))}`;
}
