'use client';

/**
 * M3 · Ficha de producto en panel, como la ficha de una tienda (pedido de
 * Alex, 09/10/2026: «tipo market, con foto del producto y sus presentaciones,
 * todo claro»). Arriba, la foto del producto base junto al nombre, el precio
 * de lista grande de la presentación elegida con su costo y su ganancia, y
 * cuánto hay. Debajo, las presentaciones como tarjetas con SU foto para elegir
 * (como el tamaño en una tienda): nombre, contenido, precio, ganancia (en
 * pesos y en %, con el % fijado de la presentación cuando lo tiene, 0026) y
 * para cuántas alcanza; la elegida se marca en tinta y sus acciones quedan a
 * la vista (Editar · Agregar foto · Hacer predeterminada · Desactivar ·
 * Eliminar), sin menú escondido. Al final, Costo (por unidad, 0025, con el
 * aviso cuando los precios no lo han seguido), Datos y Observaciones.
 *
 * Cada foto es de quien es (Alex, 03/11/2026): el producto base tiene la suya
 * y cada presentación la suya. Elegir otra presentación no cambia la foto de
 * arriba, y una presentación sin foto se ve sin foto, nunca con la del
 * producto.
 *
 * Primaria «Editar | ⌄» con `productos.editar` (Nueva presentación detrás del
 * chevron); «Ajustar precios» con `precios.editar`; «Ver movimientos» y la
 * existencia con `inventario.ver`; Desactivar / Reactivar con
 * `productos.desactivar`. Eliminar una presentación avisa antes si se borra o
 * se archiva porque ya la llevan notas o compras (`delete_presentation`, 0024).
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import {
  ArrowLeftRight,
  ArrowRight,
  Boxes,
  Camera,
  Egg,
  PackageCheck,
  PackageX,
  Pencil,
  Plus,
  Scale,
  Star,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { toast } from 'sonner';

import { ConfirmDeleteModal } from '@/components/modals';
import { ActiveStatusDot } from '@/components/shared/ActiveStatusDot';
import {
  DetailPanelFrame,
  PanelHero,
  PanelSubCard,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { roundMoney } from '@/lib/finance/money';
import { formatCurrency, formatDate, formatNumber, formatUnitCost } from '@/lib/i18n/formatters';
import { materialsCost } from '@/lib/materials/model';
import {
  COST_SOURCE_LABEL,
  pendingUnitChange,
  profitOf,
  type PendingCostChange,
} from '@/lib/pricing/model';
import {
  deletePresentationAction,
  presentationUsageAction,
  savePresentationAction,
  setPresentationActiveAction,
} from '@/lib/products/actions';
import {
  defaultPresentation,
  markupOf,
  markupPrice,
  unitLabel,
  type PresentationRow,
  type PresentationUsage,
  type ProductRow,
} from '@/lib/products/model';
import { cn } from '@/lib/utils';

export function ProductDetailPanel({
  product,
  stockTotal,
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
  /** Existencia total en unidad base; null sin `inventario.ver`. */
  stockTotal: number | null;
  canEdit: boolean;
  canDeactivate: boolean;
  /** `precios.editar`: «Ajustar precios» y el aviso de costo por trasladar. */
  canAdjustPrices: boolean;
  /** `inventario.ver`: «Ver movimientos» y «Ver existencias» de este producto. */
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
  // La presentación elegida; la predeterminada al abrir (el panel se remonta por producto).
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  // El aviso conserva su contenido al cerrarse, para que no se vacíe al desvanecerse.
  const [toDelete, setToDelete] = React.useState<{
    presentation: PresentationRow;
    usage: PresentationUsage;
  } | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  // AlertDialogAction cierra en el mismo clic que dispara onConfirm; el ref
  // bloquea ese cierre mientras se elimina.
  const deletingRef = React.useRef(false);

  const def = defaultPresentation(product);
  // Si la elegida se eliminó, vuelve a la predeterminada.
  const sel = product.presentations.find((p) => p.id === selectedId) ?? def;
  const unit = unitLabel(product.baseUnit, 1);
  const unitChange = pendingUnitChange(
    product.presentations.filter((p) => p.isActive),
    pendingCosts,
    product.unitCost,
  );
  const adjustHref = `/precios/ajustar?producto=${product.id}` as Route;
  const movementsHref = `/inventario?tab=movimientos&producto=${product.id}` as Route;
  const stockHref = `/inventario?tab=existencias&ver=${product.id}` as Route;
  const lowStock = stockTotal !== null && product.minStock > 0 && stockTotal <= product.minStock;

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
    formData.set('generalPrice', String(p.generalPrice));
    // Conserva su % de ganancia: vacío lo quitaría.
    formData.set('markupPct', p.markupPct == null ? '' : String(p.markupPct));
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

  /** Primero averigua qué la lleva, para que el aviso diga lo que va a pasar. */
  async function askDelete(p: PresentationRow) {
    setRowBusy(p.id);
    const res = await presentationUsageAction(p.id);
    setRowBusy(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setToDelete({ presentation: p, usage: res.data });
    setDeleteOpen(true);
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const { presentation } = toDelete;
    deletingRef.current = true;
    setDeleting(true);
    const res = await deletePresentationAction(presentation.id);
    deletingRef.current = false;
    setDeleting(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setDeleteOpen(false);
    toast.success(
      res.data.mode === 'archivada'
        ? `${presentation.name} eliminada; las notas que la llevan no cambian`
        : `${presentation.name} eliminada`,
    );
    onChanged();
  }

  const selProfit = sel ? profitOf(sel.generalPrice, sel.purchasePrice) : null;
  const selPct = sel ? markupOf(sel.generalPrice, sel.purchasePrice) : null;
  // Con su % fijado, el precio que le tocaría con el costo de hoy (si ya no es el mismo).
  const selTarget =
    sel && sel.markupPct !== null && sel.purchasePrice > 0
      ? markupPrice(sel.purchasePrice, sel.markupPct)
      : null;
  // Unos centavos de redondeo (el % se guarda a dos decimales) no cuentan.
  const selDrift =
    selTarget !== null && sel !== undefined && Math.abs(selTarget - sel.generalPrice) > 0.05;
  const selPacks =
    sel && stockTotal !== null ? Math.floor(Math.max(stockTotal, 0) / sel.factor) : 0;
  // Lo que suman sus materiales (0031), al centavo: el resto del costo es el producto.
  const selMaterials =
    sel && sel.materials.length > 0 ? roundMoney(materialsCost(sel.materials)) : null;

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
      {/* --- Hero tipo tienda: foto del producto + nombre, precio y existencia - */}
      <PanelHero className="overflow-hidden">
        <div className="grid @xl/detail:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="bg-muted relative aspect-[4/3] @xl/detail:aspect-auto @xl/detail:min-h-64">
            {product.imageUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={product.imageUrl}
                  alt={`Foto de ${product.name}`}
                  className="absolute inset-0 size-full object-cover"
                />
                {/* Que no se confunda con la de la presentación elegida. */}
                <span className="bg-card text-soft-foreground absolute top-3 left-3 rounded-full px-2 py-0.5 text-[11px]">
                  Foto del producto
                </span>
              </>
            ) : (
              <div className="text-muted-foreground absolute inset-0 flex flex-col items-center justify-center gap-3">
                <Egg className="size-10" strokeWidth={1.25} aria-hidden />
                {canEdit && (
                  <Button variant="outline" size="sm" onClick={onEdit}>
                    <Camera className="size-3.5" strokeWidth={1.5} />
                    Agregar foto
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-4 p-4 @xl/detail:p-5">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-3">
                <h2
                  id={headingId}
                  tabIndex={-1}
                  className="text-foreground text-lg leading-snug font-semibold break-words outline-none"
                >
                  {product.name}
                </h2>
                <ActiveStatusDot active={product.isActive} className="mt-1.5 shrink-0" />
              </div>
              <p className="text-muted-foreground text-xs">
                <span className="tabular-nums">{product.folio}</span> · se cuenta en{' '}
                {unitLabel(product.baseUnit, 2)}
              </p>
            </div>

            {sel ? (
              <div className="space-y-1">
                <p className="text-muted-foreground text-xs">
                  Precio de lista · {sel.name} · {formatNumber(sel.factor)}{' '}
                  {unitLabel(product.baseUnit, sel.factor)}
                </p>
                <p className="text-foreground text-3xl font-semibold tracking-tight tabular-nums">
                  {formatCurrency(sel.generalPrice)}
                </p>
                <p className="text-sm tabular-nums">
                  {selProfit === null ? (
                    <span className="text-muted-foreground">Sin costo capturado</span>
                  ) : (
                    <>
                      <span className="text-muted-foreground">
                        Costo {formatCurrency(sel.purchasePrice)} ·{' '}
                      </span>
                      <span className={selProfit < 0 ? 'text-destructive' : 'text-foreground'}>
                        {selProfit < 0 ? 'pierdes' : 'ganas'} {formatCurrency(Math.abs(selProfit))}
                        {selPct !== null && ` (${formatNumber(Math.round(selPct * 10) / 10)} %)`}
                      </span>
                    </>
                  )}
                </p>
                {sel.materials.length > 0 && selMaterials !== null && (
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {product.name} {formatCurrency(sel.purchasePrice - selMaterials)} + materiales{' '}
                    {formatCurrency(selMaterials)}: {joinWithAnd(sel.materials.map((m) => m.name))}
                  </p>
                )}
                {sel.markupPct !== null && (
                  <p className="text-muted-foreground text-xs tabular-nums">
                    Ganancia fijada: {formatNumber(sel.markupPct)} % sobre el costo
                    {selDrift && selTarget !== null && (
                      <span className="text-destructive">
                        {' '}
                        · con el costo de hoy serían {formatCurrency(selTarget)}
                      </span>
                    )}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">Todavía no tiene presentaciones.</p>
            )}

            {stockTotal !== null && (
              <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t pt-3 text-sm tabular-nums">
                <p>
                  {stockTotal > 0 ? (
                    <>
                      <span className={lowStock ? 'text-destructive' : 'text-foreground'}>
                        Hay {formatNumber(stockTotal)} {unitLabel(product.baseUnit, stockTotal)}
                      </span>
                      {sel && (
                        <span className="text-muted-foreground">
                          {' '}
                          · {selPacks === 1 ? 'alcanza' : 'alcanzan'} para {formatNumber(selPacks)}{' '}
                          {unitLabel(sel.name, selPacks).toLowerCase()}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-destructive">Sin existencia</span>
                  )}
                  {lowStock && stockTotal > 0 && (
                    <span className="text-destructive"> · bajo el mínimo</span>
                  )}
                </p>
                <Link
                  href={stockHref}
                  className="text-link focus-visible:shadow-focus inline-flex items-center gap-1 rounded-sm text-xs outline-none hover:underline"
                >
                  Ver existencias
                  <ArrowRight className="size-3.5" strokeWidth={1.5} />
                </Link>
              </div>
            )}
          </div>
        </div>
      </PanelHero>

      {/* --- Presentaciones como tarjetas para elegir ----------------------- */}
      <PanelSubCard
        title="Presentaciones"
        action={
          <span className="text-muted-foreground text-xs tabular-nums">
            {product.presentations.filter((p) => p.isActive).length}{' '}
            {product.presentations.filter((p) => p.isActive).length === 1 ? 'activa' : 'activas'}
          </span>
        }
      >
        <div
          role="radiogroup"
          aria-label="Presentaciones"
          className="grid grid-cols-2 gap-2 @xl/detail:grid-cols-3"
        >
          {product.presentations.map((p) => (
            <PresentationCard
              key={p.id}
              product={product}
              presentation={p}
              selected={sel?.id === p.id}
              stockTotal={stockTotal}
              onSelect={() => setSelectedId(p.id)}
            />
          ))}
          {canEdit && (
            <button
              type="button"
              onClick={onAddPresentation}
              className="text-muted-foreground hover:text-foreground hover:bg-row-hover focus-visible:border-ring/50 focus-visible:shadow-focus flex min-h-40 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-sm transition-colors duration-150 outline-none"
            >
              <Plus className="size-4" strokeWidth={1.5} />
              Agregar presentación
            </button>
          )}
        </div>

        {canEdit && sel && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
            <span className="text-muted-foreground mr-1 text-xs">
              {sel.name}
              {sel.isDefault && ' · predeterminada'}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onEditPresentation(sel)}
              disabled={rowBusy === sel.id}
            >
              <Pencil className="size-3.5" strokeWidth={1.5} />
              Editar
            </Button>
            {!sel.imageUrl && (
              // El modal de la presentación abre con su foto hasta arriba.
              <Button
                variant="outline"
                size="sm"
                onClick={() => onEditPresentation(sel)}
                disabled={rowBusy === sel.id}
              >
                <Camera className="size-3.5" strokeWidth={1.5} />
                Agregar foto
              </Button>
            )}
            {!sel.isDefault && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void makeDefault(sel)}
                  disabled={rowBusy === sel.id}
                >
                  <Star className="size-3.5" strokeWidth={1.5} />
                  Hacer predeterminada
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void setPresentationActive(sel, !sel.isActive)}
                  disabled={rowBusy === sel.id}
                >
                  {sel.isActive ? (
                    <PackageX className="size-3.5" strokeWidth={1.5} />
                  ) : (
                    <PackageCheck className="size-3.5" strokeWidth={1.5} />
                  )}
                  {sel.isActive ? 'Desactivar' : 'Reactivar'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => void askDelete(sel)}
                  disabled={rowBusy === sel.id}
                >
                  <Trash2 className="size-3.5" strokeWidth={1.5} />
                  Eliminar
                </Button>
              </>
            )}
          </div>
        )}
      </PanelSubCard>

      {/* --- Costo por unidad (0025) ---------------------------------------- */}
      <PanelSubCard
        title="Costo"
        action={
          canAdjustPrices && product.isActive ? (
            <Link
              href={adjustHref}
              className="text-soft-foreground hover:text-foreground focus-visible:shadow-focus inline-flex shrink-0 items-center gap-1 rounded-sm text-xs transition-colors outline-none"
            >
              Ajustar precios
              <ArrowRight className="size-3.5" strokeWidth={1.5} />
            </Link>
          ) : undefined
        }
      >
        <p className="text-sm tabular-nums">
          {product.unitCost > 0 ? (
            <>
              <span className="text-foreground text-base font-semibold">
                {formatUnitCost(product.unitCost)}
              </span>
              <span className="text-muted-foreground"> por {unit}</span>
            </>
          ) : (
            <span className="text-muted-foreground">Sin costo por {unit} todavía</span>
          )}
        </p>
        <p className="text-muted-foreground mt-0.5 text-xs">
          Cada presentación lo multiplica por lo que trae y le suma sus materiales (botella,
          etiqueta, cartón…); las compras lo actualizan.
        </p>
        {canAdjustPrices && pendingCosts.length > 0 && (
          <div
            role="status"
            className="bg-muted text-soft-foreground mt-3 flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm tabular-nums"
          >
            <TriangleAlert className="text-destructive mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
            <div className="min-w-0 space-y-0.5">
              {unitChange ? (
                <p>
                  {product.unitCost > unitChange.from ? 'Subió' : 'Bajó'} de{' '}
                  {formatUnitCost(unitChange.from)} a {formatUnitCost(product.unitCost)} por{' '}
                  {COST_SOURCE_LABEL[unitChange.source]}; tus precios no se han movido.
                </p>
              ) : (
                pendingCosts.map((c) => (
                  <p key={c.presentationId}>
                    El costo de {c.presentationName} {c.toCost > c.fromCost ? 'subió' : 'bajó'} de{' '}
                    {formatCurrency(c.fromCost)} a {formatCurrency(c.toCost)}; sus precios no se han
                    movido.
                  </p>
                ))
              )}
            </div>
          </div>
        )}
      </PanelSubCard>

      <PanelSubCard title="Datos">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @xl/detail:grid-cols-3">
          <PanelField label="Stock mínimo">
            <span className="tabular-nums">
              {product.minStock > 0
                ? `${formatNumber(product.minStock)} ${unitLabel(product.baseUnit, product.minStock)}`
                : 'Sin mínimo'}
            </span>
          </PanelField>
          <PanelField label="Alta">
            <span className="tabular-nums">{formatDate(product.createdAt)}</span>
          </PanelField>
          <PanelField label="Última edición">
            <span className="tabular-nums">{formatDate(product.updatedAt)}</span>
          </PanelField>
        </dl>
      </PanelSubCard>

      <PanelSubCard title="Observaciones">
        <p className="text-soft-foreground text-sm whitespace-pre-line">
          {product.notes || 'Sin observaciones.'}
        </p>
      </PanelSubCard>

      <ConfirmDeleteModal
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!deletingRef.current) setDeleteOpen(open);
        }}
        title={`¿Eliminar ${toDelete?.presentation.name ?? 'la presentación'}?`}
        description={toDelete ? deleteDescription(toDelete.usage) : undefined}
        isLoading={deleting}
        onConfirm={confirmDelete}
      />
    </DetailPanelFrame>
  );
}

/**
 * Tarjeta de una presentación, como el tamaño de un producto en una tienda:
 * su foto (sin ella, «Sin foto»: nunca la del producto), nombre, contenido,
 * precio de lista, ganancia y para cuántas alcanza. La elegida se marca en
 * tinta; la predeterminada lleva estrella.
 */
function PresentationCard({
  product,
  presentation: p,
  selected,
  stockTotal,
  onSelect,
}: {
  product: ProductRow;
  presentation: PresentationRow;
  selected: boolean;
  stockTotal: number | null;
  onSelect: () => void;
}) {
  const profit = profitOf(p.generalPrice, p.purchasePrice);
  const pct = markupOf(p.generalPrice, p.purchasePrice);
  const packs = stockTotal === null ? null : Math.floor(Math.max(stockTotal, 0) / p.factor);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`${p.name}, ${formatCurrency(p.generalPrice)}`}
      onClick={onSelect}
      className={cn(
        'bg-card focus-visible:border-ring/50 focus-visible:shadow-focus flex cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition-colors duration-150 outline-none',
        selected ? 'border-foreground' : 'hover:bg-row-hover',
        !p.isActive && 'opacity-60',
      )}
    >
      <span className="bg-muted relative block aspect-[4/3] w-full">
        {p.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="text-muted-foreground absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-xs">
            <Boxes className="size-7" strokeWidth={1.25} aria-hidden />
            Sin foto
          </span>
        )}
        {(p.isDefault || !p.isActive) && (
          <span className="bg-card text-soft-foreground absolute top-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]">
            {p.isDefault ? (
              <>
                <Star className="size-3" strokeWidth={1.5} aria-hidden />
                Predeterminada
              </>
            ) : (
              'Inactiva'
            )}
          </span>
        )}
      </span>
      <span className="block space-y-0.5 p-3">
        <span className="text-foreground block truncate text-sm font-semibold">{p.name}</span>
        <span className="text-muted-foreground block text-xs tabular-nums">
          {formatNumber(p.factor)} {unitLabel(product.baseUnit, p.factor)}
        </span>
        <span className="text-foreground block pt-1 text-base font-semibold tabular-nums">
          {formatCurrency(p.generalPrice)}
        </span>
        <span
          className={cn(
            'block text-xs tabular-nums',
            profit !== null && profit < 0 ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {profit === null
            ? 'sin costo capturado'
            : profit < 0
              ? `pierde ${formatCurrency(-profit)}`
              : `gana ${formatCurrency(profit)}${pct !== null ? ` · ${formatNumber(Math.round(pct * 10) / 10)} %` : ''}`}
        </span>
        {packs !== null && (
          <span
            className={cn(
              'block text-xs tabular-nums',
              packs === 0 ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {packs === 0 ? 'no alcanza ni una' : `hay ${formatNumber(packs)}`}
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * Lo que pasa al eliminarla: sin documentos se borra por completo; con alguno
 * se archiva y esos documentos la siguen mostrando tal como se capturaron.
 */
function deleteDescription(usage: PresentationUsage): React.ReactNode {
  if (!usage.archive) {
    const prices =
      usage.customerPrices === 0
        ? ''
        : usage.customerPrices === 1
          ? ', con el precio propio de 1 cliente'
          : `, con los precios propios de ${usage.customerPrices} clientes`;
    return `Ninguna nota ni compra la lleva, así que se borra por completo${prices}.`;
  }

  const total = usage.sales + usage.quotes + usage.purchases;
  const docs = joinWithAnd(
    [
      countLabel(usage.sales, 'venta', 'ventas'),
      countLabel(usage.quotes, 'cotización', 'cotizaciones'),
      countLabel(usage.purchases, 'compra', 'compras'),
    ].filter((s): s is string => s !== null),
  );
  const kept =
    total === 0
      ? 'Ya la llevan notas anteriores: esas no cambian y la siguen mostrando'
      : total === 1
        ? `La lleva ${docs}: esa no cambia y la sigue mostrando`
        : `La llevan ${docs}: esas no cambian y la siguen mostrando`;
  const open = usage.openQuotes;
  return (
    <>
      {kept} con su nombre, cantidad y precio. Del catálogo sí sale: ya no se podrá agregar a notas
      ni compras nuevas.
      {open.length === 1 && (
        <> {folios(open)} sigue abierta y todavía se puede confirmar con ella.</>
      )}
      {open.length > 1 && open.length <= 3 && (
        <> {folios(open)} siguen abiertas y todavía se pueden confirmar con ella.</>
      )}
      {open.length > 3 &&
        ` Hay ${open.length} cotizaciones abiertas que la llevan; todavía se pueden confirmar con ella.`}
    </>
  );
}

/** Folios enteros: «COT-000012» no se parte en el guion al cambiar de línea. */
function folios(list: string[]): React.ReactNode {
  return list.map((folio, i) => (
    <React.Fragment key={folio}>
      {i > 0 && (i === list.length - 1 ? ' y ' : ', ')}
      <span className="whitespace-nowrap">{folio}</span>
    </React.Fragment>
  ));
}

function countLabel(n: number, one: string, many: string): string | null {
  if (n <= 0) return null;
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

/** «a», «a y b», «a, b y c». */
function joinWithAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}
