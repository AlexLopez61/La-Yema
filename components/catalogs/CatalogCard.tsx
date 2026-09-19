'use client';

import { MoreHorizontal, Pencil, Plus, RotateCcw, Ban } from 'lucide-react';

import { SettingsCard } from '@/components/shared/SettingsCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  CATALOG_META,
  PRICE_TIER_LABEL,
  type CatalogItem,
  type CatalogKind,
} from '@/lib/catalogs/catalogs';
import { WAREHOUSE_KIND_LABEL } from '@/lib/inventory/model';
import { cn } from '@/lib/utils';

const HEAD_CLASS = 'text-text-tertiary h-9 text-xs font-normal';

/** Una `SettingsCard` con la tabla compacta de un catálogo y «Agregar» en el footer strip. */
export function CatalogCard({
  kind,
  items,
  busyId,
  onAdd,
  onEdit,
  onToggleActive,
}: {
  kind: CatalogKind;
  items: CatalogItem[];
  busyId: string | null;
  onAdd: () => void;
  onEdit: (item: CatalogItem) => void;
  onToggleActive: (item: CatalogItem) => void;
}) {
  const meta = CATALOG_META[kind];
  const active = items.filter((i) => i.isActive).length;
  const inactive = items.length - active;

  return (
    <SettingsCard
      title={meta.label}
      description={meta.description}
      footer={`${active} ${active === 1 ? 'activo' : 'activos'}${inactive > 0 ? ` · ${inactive} ${inactive === 1 ? 'inactivo' : 'inactivos'}` : ''}`}
      footerAction={
        <Button variant="outline" size="sm" onClick={onAdd}>
          <Plus className="size-3.5" strokeWidth={1.5} />
          Agregar
        </Button>
      }
    >
      {items.length === 0 ? (
        <p className="text-text-tertiary text-sm">Todavía no hay {meta.label.toLowerCase()}.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className={cn(HEAD_CLASS, 'px-0')}>Nombre</TableHead>
              {meta.hasPriceTier && (
                <TableHead className={HEAD_CLASS}>Tarifa por defecto</TableHead>
              )}
              {meta.hasWarehouseKind && <TableHead className={HEAD_CLASS}>Tipo</TableHead>}
              <TableHead className={cn(HEAD_CLASS, 'w-10 px-0')}>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id} className={cn(!item.isActive && 'text-text-tertiary')}>
                <TableCell className="h-10 px-0">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        'font-medium',
                        item.isActive ? 'text-text-primary' : 'text-text-tertiary',
                      )}
                    >
                      {item.name}
                    </span>
                    {item.isSystem && <Badge tone="neutral">Sistema</Badge>}
                    {!item.isActive && <Badge tone="neutral">Inactivo</Badge>}
                  </span>
                </TableCell>
                {meta.hasPriceTier && (
                  <TableCell className="text-text-secondary h-10">
                    {item.defaultPriceTier ? PRICE_TIER_LABEL[item.defaultPriceTier] : '—'}
                  </TableCell>
                )}
                {meta.hasWarehouseKind && (
                  <TableCell className="text-text-secondary h-10">
                    {item.warehouseKind ? WAREHOUSE_KIND_LABEL[item.warehouseKind] : '—'}
                  </TableCell>
                )}
                <TableCell className="h-10 px-0 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Acciones de ${item.name}`}
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onSelect={() => onEdit(item)}>
                        <Pencil />
                        Editar
                      </DropdownMenuItem>
                      {!item.isSystem && (
                        <>
                          <DropdownMenuSeparator />
                          {item.isActive ? (
                            <DropdownMenuItem
                              variant="destructive"
                              disabled={busyId === item.id}
                              onSelect={() => onToggleActive(item)}
                            >
                              <Ban />
                              Desactivar
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              disabled={busyId === item.id}
                              onSelect={() => onToggleActive(item)}
                            >
                              <RotateCcw />
                              Reactivar
                            </DropdownMenuItem>
                          )}
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SettingsCard>
  );
}
