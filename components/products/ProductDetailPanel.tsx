'use client';

/**
 * M3 · Ficha de producto en panel: hero con folio y unidad base, tile del
 * precio general de la presentación por defecto, lista densa de
 * presentaciones (`DenseList`) con menú por fila, y observaciones.
 * Primaria «Editar | ⌄» con `productos.editar` (Nueva presentación detrás
 * del chevron); Desactivar / Reactivar con `productos.desactivar`.
 */

import * as React from 'react';
import { Egg, MoreHorizontal, PackageCheck, PackageX, Pencil, Plus, Star } from 'lucide-react';
import { toast } from 'sonner';

import { DenseList, DenseRow, IconCircle, RowPill } from '@/components/shared/DetailCard';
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
import { savePresentationAction, setPresentationActiveAction } from '@/lib/products/actions';
import {
  defaultPresentation,
  unitLabel,
  type PresentationRow,
  type ProductRow,
} from '@/lib/products/model';
import { cn } from '@/lib/utils';

export function ProductDetailPanel({
  product,
  canEdit,
  canDeactivate,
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

  const menu: React.ReactNode[] = [];
  if (canEdit) {
    menu.push(
      <DropdownMenuItem key="add" onSelect={onAddPresentation}>
        <Plus />
        Nueva presentación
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
    const res = await savePresentationAction({
      productId: product.id,
      id: p.id,
      name: p.name,
      factor: p.factor,
      purchasePrice: p.purchasePrice,
      generalPrice: p.generalPrice,
      wholesalePrice: p.wholesalePrice,
      wholesaleMinQty: p.wholesaleMinQty ?? undefined,
      isDefault: true,
    });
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
          lead={<IconCircle icon={Egg} tone={product.isActive ? 'warning' : 'neutral'} />}
          title={product.name}
          subtitle={
            <>
              <span className="font-mono">{product.folio}</span> · unidad base: {product.baseUnit}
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
          <PanelTile
            label={def ? `Precio general · ${def.name}` : 'Precio general'}
            value={def ? formatCurrency(def.generalPrice) : '—'}
            sub={
              def
                ? `Mayoreo ${formatCurrency(def.wholesalePrice)}${def.wholesaleMinQty ? ` desde ${formatNumber(def.wholesaleMinQty)}` : ''} · compra ${formatCurrency(def.purchasePrice)}`
                : 'Sin presentación predeterminada'
            }
          />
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
                <IconCircle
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
                  = {formatNumber(p.factor)} {unitLabel(product.baseUnit, p.factor)} · compra{' '}
                  {formatCurrency(p.purchasePrice)} · mayoreo {formatCurrency(p.wholesalePrice)}
                  {p.wholesaleMinQty ? ` desde ${formatNumber(p.wholesaleMinQty)}` : ''}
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
