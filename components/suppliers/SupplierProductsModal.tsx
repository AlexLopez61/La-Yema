'use client';

/**
 * M8 · Productos que surte un proveedor: `NajaModal` con un `StepCard` que
 * lista los productos activos con casillas (buscador arriba). Guarda con la
 * RPC `set_supplier_products` (reemplaza la lista completa).
 */

import * as React from 'react';
import { Package, Search } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import type { ProductOption } from '@/lib/products/queries';
import { setSupplierProductsAction } from '@/lib/suppliers/actions';
import type { SupplierRow } from '@/lib/suppliers/queries';
import { cn } from '@/lib/utils';

const FORM_ID = 'supplier-products-form';

export function SupplierProductsModal({
  supplier,
  products,
  onOpenChange,
  onSaved,
}: {
  /** null = cerrado. */
  supplier: SupplierRow | null;
  products: ProductOption[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);

  return (
    <NajaModal
      open={supplier !== null}
      onOpenChange={(o) => {
        if (!pending) onOpenChange(o);
      }}
      size="md"
      headerAlign="center"
      footerMuted
      icon={Package}
      title="Productos que surte"
      description={supplier ? `Marca lo que le compras a ${supplier.name}.` : undefined}
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : 'Guardar'}
          </Button>
        </>
      }
    >
      {supplier && (
        <ProductsForm
          key={supplier.id}
          supplier={supplier}
          products={products}
          onPending={setPending}
          onSaved={() => {
            onSaved();
            onOpenChange(false);
          }}
        />
      )}
    </NajaModal>
  );
}

function ProductsForm({
  supplier,
  products,
  onPending,
  onSaved,
}: {
  supplier: SupplierRow;
  products: ProductOption[];
  onPending: (p: boolean) => void;
  onSaved: () => void;
}) {
  const [selected, setSelected] = React.useState<Set<string>>(
    () => new Set(supplier.products.map((p) => p.id)),
  );
  const [query, setQuery] = React.useState('');
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const needle = query.trim().toLowerCase();
  const visible = products
    .filter((p) => p.isActive || selected.has(p.id))
    .filter((p) => !needle || `${p.name} ${p.folio}`.toLowerCase().includes(needle));

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    onPending(true);
    setAlert({ status: 'success' });
    const res = await setSupplierProductsAction({
      supplierId: supplier.id,
      productIds: [...selected],
    });
    onPending(false);
    if (!res.ok) {
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(`Productos de ${supplier.name} guardados`);
    onSaved();
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard
        title="Productos"
        hint={`${selected.size} ${selected.size === 1 ? 'seleccionado' : 'seleccionados'}`}
      >
        {products.length === 0 ? (
          <p className="text-text-tertiary text-sm">
            No hay productos en el catálogo o no tienes permiso para verlos.
          </p>
        ) : (
          <>
            <div className="relative">
              <Search
                aria-hidden
                className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
                strokeWidth={1.5}
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar producto…"
                aria-label="Buscar producto"
                className="bg-bg-base h-8 pl-8"
                autoFocus
              />
            </div>
            <ul className="divide-border-subtle max-h-72 divide-y overflow-y-auto">
              {visible.length === 0 && (
                <li className="text-text-tertiary py-3 text-sm">Sin productos con esa búsqueda.</li>
              )}
              {visible.map((p) => {
                const on = selected.has(p.id);
                return (
                  <li key={p.id}>
                    <label
                      className={cn(
                        'hover:bg-row-hover flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm transition-colors duration-150',
                        on ? 'text-text-primary' : 'text-text-secondary',
                      )}
                    >
                      <Checkbox checked={on} onCheckedChange={(c) => toggle(p.id, c === true)} />
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      <span className="text-text-tertiary tabular-nums text-xs">{p.folio}</span>
                      {!p.isActive && <span className="text-text-tertiary text-xs">inactivo</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
