'use client';

/**
 * M3 · Ficha de existencias en panel: un producto, cuánto hay y dónde está.
 * Hero con el total en unidad base y su equivalencia, «Por presentación»
 * (cuántas cajas o conos salen del total, con lo que sobra) y «Dónde está»
 * (una fila por almacén, con las bodegas en cero para que se vea dónde NO
 * hay). Primaria «Ajustar | ⌄» con las operaciones que el rol puede hacer,
 * ya apuntando a este producto; detrás del chevron, «Ver movimientos» y la
 * ficha del producto con `productos.ver`.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Egg,
  EggOff,
  History,
  Package,
  SlidersHorizontal,
  Truck,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';

import { usePermissions } from '@/components/providers/PermissionsProvider';
import {
  DenseList,
  DenseRow,
  IconCircle,
  ImageCircle,
  RowPill,
} from '@/components/shared/DetailCard';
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
import { Badge } from '@/components/ui/badge';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { formatNumber } from '@/lib/i18n/formatters';
import type { StockOperation, StockRow, WarehouseRow } from '@/lib/inventory/model';
import type { PermissionKey } from '@/lib/permissions';
import {
  defaultPresentation,
  presentationImage,
  unitLabel,
  type PresentationRow,
  type ProductRow,
} from '@/lib/products/model';
import { cn } from '@/lib/utils';

const OPERATIONS: {
  value: StockOperation;
  label: string;
  icon: LucideIcon;
  permission: PermissionKey;
}[] = [
  { value: 'ajuste', label: 'Ajustar', icon: SlidersHorizontal, permission: 'inventario.ajustar' },
  {
    value: 'traslado',
    label: 'Trasladar',
    icon: ArrowLeftRight,
    permission: 'inventario.trasladar',
  },
  { value: 'merma', label: 'Registrar merma', icon: EggOff, permission: 'inventario.merma' },
];

/** Cuántas presentaciones completas salen de `total` y cuánto sobra. */
function packs(total: number, factor: number) {
  if (factor <= 0) return { whole: 0, rest: total };
  const whole = Math.floor(total / factor);
  return { whole, rest: Math.round((total - whole * factor) * 1000) / 1000 };
}

/**
 * «= 18 cajas o 222 conos»: equivalencia de una cantidad en unidad base. Las
 * presentaciones que no alcanzan ni una se callan: «0 cajas» no dice nada.
 */
function equivalence(qty: number, presentations: PresentationRow[]): string | null {
  if (qty <= 0 || presentations.length === 0) return null;
  const parts = presentations
    .filter((p) => p.factor > 1)
    .map((p) => ({ p, whole: packs(qty, p.factor).whole }))
    .filter(({ whole }) => whole >= 1)
    .map(({ p, whole }) => `${formatNumber(whole)} ${unitLabel(p.name, whole).toLowerCase()}`);
  return parts.length > 0 ? `= ${parts.join(' o ')}` : null;
}

export function StockDetailPanel({
  row,
  product,
  warehouses,
  onClose,
  onOperation,
  onOpenProduct,
}: {
  row: StockRow;
  /** Producto del catálogo: trae las presentaciones. */
  product: ProductRow | undefined;
  /** Almacenes activos; las camionetas solo salen si tienen algo. */
  warehouses: WarehouseRow[];
  onClose: () => void;
  /** Abre el drawer M6 con este producto ya puesto. */
  onOperation: (operation: StockOperation) => void;
  /** `productos.ver`: pasa al tab de Productos con la ficha abierta. */
  onOpenProduct: (() => void) | null;
}) {
  const headingId = React.useId();
  const permissions = usePermissions();
  const ops = OPERATIONS.filter((o) => permissions.has(o.permission));
  const [primaryOp, ...restOps] = ops;
  const PrimaryIcon = primaryOp?.icon;

  const presentations = (product?.presentations ?? [])
    .filter((p) => p.isActive)
    .sort((a, b) => b.factor - a.factor);
  const def = product ? defaultPresentation(product) : undefined;

  // Las bodegas salen siempre (aunque estén en cero: dice dónde NO hay); las
  // camionetas solo si todavía guardan algo de una venta vieja.
  const places = warehouses
    .map((w) => ({ warehouse: w, qty: row.byWarehouse[w.id] ?? 0 }))
    .filter((p) => p.warehouse.kind === 'bodega' || p.qty !== 0)
    .sort((a, b) => b.qty - a.qty || a.warehouse.name.localeCompare(b.warehouse.name, 'es'));
  const withStock = places.filter((p) => p.qty > 0).length;

  const movementsHref = `/inventario?tab=movimientos&producto=${row.productId}` as Route;

  const menu: React.ReactNode[] = [];
  for (const o of restOps) {
    menu.push(
      <DropdownMenuItem key={o.value} onSelect={() => onOperation(o.value)}>
        <o.icon />
        {o.label}
      </DropdownMenuItem>,
    );
  }
  if (menu.length > 0) menu.push(<DropdownMenuSeparator key="sep" />);
  menu.push(
    <DropdownMenuItem key="movements" asChild>
      <Link href={movementsHref}>
        <History />
        Ver movimientos
      </Link>
    </DropdownMenuItem>,
  );
  if (onOpenProduct) {
    menu.push(
      <DropdownMenuItem key="product" onSelect={onOpenProduct}>
        <Package />
        Ver ficha del producto
      </DropdownMenuItem>,
    );
  }

  const total = equivalence(row.total, presentations);

  return (
    <DetailPanelFrame
      headingId={headingId}
      onClose={onClose}
      actions={
        <SplitActionButton
          primary={
            primaryOp && PrimaryIcon ? (
              <button
                type="button"
                className={SPLIT_ACTION_CLASS}
                onClick={() => onOperation(primaryOp.value)}
              >
                <PrimaryIcon className="size-3.5" strokeWidth={1.5} />
                {primaryOp.label}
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
              src={row.imageUrl}
              alt={`Foto de ${row.name}`}
              icon={Egg}
              tone={row.isLow ? 'warning' : 'neutral'}
              className="size-10"
            />
          }
          title={row.name}
          subtitle={
            <>
              <span className="tabular-nums">{row.folio}</span> · unidad base: {row.baseUnit}
            </>
          }
          badges={
            <>
              {row.total <= 0 ? (
                <Badge tone="danger">Sin existencia</Badge>
              ) : row.isLow ? (
                <Badge tone="warning">Bajo inventario</Badge>
              ) : (
                <Badge tone="success">Con existencia</Badge>
              )}
              {!row.isActive && <Badge tone="neutral">Inactivo</Badge>}
            </>
          }
        />
        <div className="space-y-4 p-4">
          <PanelTile
            label="Existencia total"
            value={
              <>
                {formatNumber(row.total)}{' '}
                <span className="text-text-tertiary text-base font-normal">
                  {unitLabel(row.baseUnit, row.total)}
                </span>
              </>
            }
            valueClassName={cn(row.total < 0 && 'text-danger-text')}
            sub={total ?? 'Sin presentaciones activas para convertirla'}
            className="p-0"
          />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            <PanelField label="Dónde está">
              {withStock === 0 ? (
                <span className="text-text-tertiary">En ningún almacén</span>
              ) : (
                <span className="tabular-nums">
                  {withStock} de {places.length} {places.length === 1 ? 'almacén' : 'almacenes'}
                </span>
              )}
            </PanelField>
            <PanelField label="Mínimo">
              {row.minStock > 0 ? (
                <span className="tabular-nums">
                  {formatNumber(row.minStock)} {unitLabel(row.baseUnit, row.minStock)}
                </span>
              ) : (
                <span className="text-text-tertiary">Sin mínimo</span>
              )}
            </PanelField>
            <PanelField label="Predeterminada">
              {def ? (
                <>
                  {def.name}
                  <span className="text-text-tertiary ml-1 text-xs tabular-nums">
                    = {formatNumber(def.factor)} {unitLabel(row.baseUnit, def.factor)}
                  </span>
                </>
              ) : (
                <span className="text-text-tertiary">—</span>
              )}
            </PanelField>
          </dl>
        </div>
        <PanelFoot>
          <span>Se mueve con compras, ventas, traslados y ajustes.</span>
        </PanelFoot>
      </PanelHero>

      <PanelSubCard title="Por presentación">
        {presentations.length === 0 ? (
          <p className="text-text-tertiary text-sm">
            Este producto no tiene presentaciones activas.
          </p>
        ) : (
          <DenseList className="-mx-4 mt-0 border-t-0">
            {presentations.map((p) => {
              const { whole, rest } = packs(Math.max(row.total, 0), p.factor);
              return (
                <DenseRow
                  key={p.id}
                  className="px-4"
                  lead={
                    <ImageCircle
                      src={product ? presentationImage(product, p) : null}
                      alt={`Foto de ${p.name}`}
                      icon={Egg}
                      tone="neutral"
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
                    </>
                  }
                  sub={
                    <>
                      = {formatNumber(p.factor)} {unitLabel(row.baseUnit, p.factor)}
                      {rest > 0 &&
                        ` · sobran ${formatNumber(rest)} ${unitLabel(row.baseUnit, rest)}`}
                    </>
                  }
                  right={
                    <RowPill className={cn(whole > 0 && 'text-text-primary')}>
                      {formatNumber(whole)} {unitLabel(p.name, whole).toLowerCase()}
                    </RowPill>
                  }
                />
              );
            })}
          </DenseList>
        )}
      </PanelSubCard>

      <PanelSubCard title="Dónde está">
        {places.length === 0 ? (
          <p className="text-text-tertiary text-sm">Todavía no hay almacenes.</p>
        ) : (
          <DenseList className="-mx-4 mt-0 border-t-0">
            {places.map(({ warehouse, qty }) => {
              const where = equivalence(qty, presentations);
              return (
                <DenseRow
                  key={warehouse.id}
                  className="px-4"
                  lead={
                    <IconCircle
                      icon={warehouse.kind === 'vehiculo' ? Truck : Warehouse}
                      tone="neutral"
                    />
                  }
                  title={warehouse.name}
                  sub={
                    [
                      warehouse.kind === 'vehiculo' ? 'Vehículo' : null,
                      qty === 0 ? 'Sin existencia' : where,
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  }
                  right={
                    <RowPill
                      className={cn(
                        qty === 0 && 'text-text-disabled',
                        qty > 0 && 'text-text-primary',
                        qty < 0 && 'text-danger-text',
                      )}
                    >
                      {qty === 0 ? '—' : `${formatNumber(qty)} ${unitLabel(row.baseUnit, qty)}`}
                    </RowPill>
                  }
                />
              );
            })}
          </DenseList>
        )}
      </PanelSubCard>
    </DetailPanelFrame>
  );
}
