'use client';

/**
 * M8 · Alta y edición de un elemento de catálogo: `NajaModal` sm con un
 * `StepCard` (nombre y, en tipos de cliente, la tarifa por defecto).
 */

import * as React from 'react';
import { Banknote, MapPin, Receipt, Tags, Warehouse, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import { saveCatalogItemAction } from '@/lib/catalogs/actions';
import {
  CATALOG_META,
  PRICE_TIER_LABEL,
  type CatalogItem,
  type CatalogKind,
  type PriceTier,
} from '@/lib/catalogs/catalogs';
import { WAREHOUSE_KIND_LABEL, WAREHOUSE_KINDS, type WarehouseKind } from '@/lib/inventory/model';

const FORM_ID = 'catalog-item-form';

const ICONS: Record<CatalogKind, LucideIcon> = {
  warehouses: Warehouse,
  zones: MapPin,
  customer_types: Tags,
  expense_categories: Receipt,
  income_categories: Banknote,
};

const TIER_OPTIONS: SegmentedOption<PriceTier>[] = (
  Object.keys(PRICE_TIER_LABEL) as PriceTier[]
).map((value) => ({ value, label: PRICE_TIER_LABEL[value] }));

const WAREHOUSE_KIND_OPTIONS: SegmentedOption<WarehouseKind>[] = WAREHOUSE_KINDS.map((value) => ({
  value,
  label: WAREHOUSE_KIND_LABEL[value],
}));

export function CatalogItemModal({
  target,
  onOpenChange,
  onSaved,
}: {
  /** null = cerrado; `item` null = alta. */
  target: { kind: CatalogKind; item: CatalogItem | null } | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const meta = target ? CATALOG_META[target.kind] : null;
  const Icon = target ? ICONS[target.kind] : undefined;
  const isEdit = Boolean(target?.item);

  return (
    <NajaModal
      open={target !== null}
      onOpenChange={(o) => {
        if (!pending) onOpenChange(o);
      }}
      size="sm"
      headerAlign="center"
      footerMuted
      icon={Icon}
      title={
        meta
          ? isEdit
            ? `Editar ${meta.singular}`
            : `${meta.gender === 'f' ? 'Nueva' : 'Nuevo'} ${meta.singular}`
          : ''
      }
      description={meta?.description}
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Agregar'}
          </Button>
        </>
      }
    >
      {target && (
        <ItemForm
          key={target.item?.id ?? `new-${target.kind}`}
          kind={target.kind}
          item={target.item}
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

function ItemForm({
  kind,
  item,
  onPending,
  onSaved,
}: {
  kind: CatalogKind;
  item: CatalogItem | null;
  onPending: (p: boolean) => void;
  onSaved: () => void;
}) {
  const meta = CATALOG_META[kind];
  const [name, setName] = React.useState(item?.name ?? '');
  const [tier, setTier] = React.useState<PriceTier>(item?.defaultPriceTier ?? 'general');
  const [warehouseKind, setWarehouseKind] = React.useState<WarehouseKind>(
    item?.warehouseKind ?? 'vehiculo',
  );
  const [touched, setTouched] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | undefined>();
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const nameError =
    name.trim().length < 2 ? 'Escribe un nombre de al menos 2 caracteres' : serverError;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setServerError(undefined);
    if (nameError) return;
    onPending(true);
    setAlert({ status: 'success' });
    const res = await saveCatalogItemAction({
      kind,
      id: item?.id ?? null,
      name: name.trim(),
      ...(meta.hasPriceTier ? { defaultPriceTier: tier } : {}),
      ...(meta.hasWarehouseKind ? { warehouseKind } : {}),
    });
    onPending(false);
    if (!res.ok) {
      setServerError(res.fieldErrors?.name);
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(item ? `«${name.trim()}» actualizado` : `«${name.trim()}» agregado`);
    onSaved();
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard
        title={meta.label}
        hint={item?.isSystem ? 'Elemento de sistema: solo cambia el nombre' : undefined}
      >
        <Field label="Nombre" required error={touched ? nameError : undefined}>
          <Input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setServerError(undefined);
            }}
            placeholder={
              meta.hasWarehouseKind
                ? 'Ej. Camioneta 1'
                : `Nombre ${meta.gender === 'f' ? 'de la' : 'del'} ${meta.singular}`
            }
            className="bg-bg-base"
            autoFocus
            aria-invalid={touched && Boolean(nameError)}
          />
        </Field>
        {meta.hasPriceTier && (
          <Field label="Tarifa por defecto" hint="La cantidad puede mejorarla al mayoreo.">
            <SegmentedControl
              variant="tint"
              className="w-auto"
              aria-label="Tarifa por defecto"
              options={TIER_OPTIONS}
              value={tier}
              onChange={(v) => setTier(v)}
            />
          </Field>
        )}
        {meta.hasWarehouseKind && (
          <Field
            label="Tipo"
            hint="Cada vehículo de reparto es un almacén: las ventas descuentan de él."
          >
            <SegmentedControl
              variant="tint"
              className="w-auto"
              aria-label="Tipo de almacén"
              options={WAREHOUSE_KIND_OPTIONS}
              value={warehouseKind}
              onChange={(v) => setWarehouseKind(v)}
            />
          </Field>
        )}
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
