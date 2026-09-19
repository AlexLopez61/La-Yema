'use client';

/**
 * Acción global de Inventario (M0): «Registrar ⌄», negra y única, con las
 * operaciones que el rol puede hacer (ajuste, traslado, merma). Sin ninguno
 * de los tres permisos no se renderiza. Cada opción abre su drawer M6.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  ChevronDown,
  EggOff,
  Plus,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';

import {
  StockOperationSheet,
  type StockOperationContext,
} from '@/components/inventory/StockOperationSheet';
import { usePermissions } from '@/components/providers/PermissionsProvider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { StockOperation } from '@/lib/inventory/model';
import type { PermissionKey } from '@/lib/permissions';

const OPERATIONS: {
  value: StockOperation;
  label: string;
  icon: LucideIcon;
  permission: PermissionKey;
}[] = [
  { value: 'ajuste', label: 'Ajuste', icon: SlidersHorizontal, permission: 'inventario.ajustar' },
  {
    value: 'traslado',
    label: 'Traslado',
    icon: ArrowLeftRight,
    permission: 'inventario.trasladar',
  },
  { value: 'merma', label: 'Merma', icon: EggOff, permission: 'inventario.merma' },
];

export function InventoryActions({
  context,
  className,
}: {
  context: StockOperationContext;
  className?: string;
}) {
  const router = useRouter();
  const permissions = usePermissions();
  const allowed = OPERATIONS.filter((o) => permissions.has(o.permission));
  const [sheet, setSheet] = React.useState<{ open: boolean; operation: StockOperation }>({
    open: false,
    operation: 'ajuste',
  });

  // Sin productos o sin almacenes no hay nada que registrar.
  if (allowed.length === 0 || context.products.length === 0 || context.warehouses.length === 0) {
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" className={className}>
            <Plus className="size-3.5" strokeWidth={1.5} />
            Registrar
            <ChevronDown className="size-3.5 opacity-70" strokeWidth={1.5} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {allowed.map((o) => (
            <DropdownMenuItem
              key={o.value}
              onSelect={() => setSheet({ open: true, operation: o.value })}
            >
              <o.icon />
              {o.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <StockOperationSheet
        open={sheet.open}
        operation={sheet.operation}
        context={context}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
        onDone={() => router.refresh()}
      />
    </>
  );
}
