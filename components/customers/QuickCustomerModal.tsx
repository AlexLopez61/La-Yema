'use client';

/**
 * M8 · Alta rápida de cliente desde la nota (`clientes.crear`): nombre,
 * teléfono, tipo, zona y dirección, sin salir de la venta. Si el teléfono ya
 * es de otro cliente, lo dice y ofrece usar ese. El resto de los datos
 * (crédito, RFC…) se completan después en Clientes.
 */

import * as React from 'react';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ActionResult } from '@/lib/actionResult';
import { createCustomerAction } from '@/lib/customers/actions';
import { formatPhone, phoneDigits } from '@/lib/customers/phone';

const FORM_ID = 'quick-customer-form';
const NO_ZONE = 'sin-zona';

type CreateAction = (formData: FormData) => Promise<ActionResult<{ id: string; folio: string }>>;

export type QuickCustomer = {
  id: string;
  folio: string;
  name: string;
  phone: string | null;
  typeName: string;
  address: string | null;
  zoneName: string | null;
};

export function QuickCustomerModal({
  initial,
  customers,
  customerTypes,
  zones,
  onOpenChange,
  onCreated,
  onUseExisting,
  createAction = createCustomerAction,
  submitLabel = 'Crear y usar en la nota',
  description = 'Lo básico para venderle ya; el crédito y los demás datos se completan en Clientes.',
}: {
  /** null = cerrado. Lo que se escribió en el buscador. */
  initial: { name: string; phone: string } | null;
  /** Para avisar si el teléfono ya es de otro cliente. */
  customers: { id: string; name: string; phone: string | null }[];
  customerTypes: { id: string; name: string }[];
  zones: { id: string; name: string }[];
  onOpenChange: (open: boolean) => void;
  onCreated: (customer: QuickCustomer) => void;
  onUseExisting: (customerId: string) => void;
  /** La del portal (`portal.clientes`); por omisión la de Clientes. */
  createAction?: CreateAction;
  submitLabel?: string;
  description?: string;
}) {
  const [busy, setBusy] = React.useState(false);
  return (
    <NajaModal
      open={initial !== null}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      dismissable={!busy}
      size="md"
      headerAlign="center"
      footerMuted
      icon={UserPlus}
      title="Cliente nuevo"
      description={description}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={busy}>
            {busy ? 'Guardando…' : submitLabel}
          </Button>
        </>
      }
    >
      {initial && (
        <QuickForm
          initial={initial}
          customers={customers}
          customerTypes={customerTypes}
          zones={zones}
          createAction={createAction}
          onBusy={setBusy}
          onCreated={onCreated}
          onUseExisting={onUseExisting}
        />
      )}
    </NajaModal>
  );
}

function QuickForm({
  initial,
  customers,
  customerTypes,
  zones,
  createAction,
  onBusy,
  onCreated,
  onUseExisting,
}: {
  initial: { name: string; phone: string };
  customers: { id: string; name: string; phone: string | null }[];
  customerTypes: { id: string; name: string }[];
  zones: { id: string; name: string }[];
  createAction: CreateAction;
  onBusy: (busy: boolean) => void;
  onCreated: (customer: QuickCustomer) => void;
  onUseExisting: (customerId: string) => void;
}) {
  // «Público en general» (o el que diga «general») es el tipo de un cliente nuevo de mostrador.
  const general = customerTypes.find((t) => /general/i.test(t.name)) ?? customerTypes[0];
  const [name, setName] = React.useState(initial.name);
  const [phone, setPhone] = React.useState(initial.phone);
  const [typeId, setTypeId] = React.useState(general?.id ?? '');
  const [zoneId, setZoneId] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const submitting = React.useRef(false);

  const digits = phoneDigits(phone);
  const duplicate =
    digits.length >= 7 ? customers.find((c) => phoneDigits(c.phone) === digits) : undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (submitting.current) return;
    submitting.current = true;
    onBusy(true);
    setAlert({ status: 'success' });
    // Alta rápida: sin foto (se agrega después desde la ficha).
    const formData = new FormData();
    formData.set('name', name);
    formData.set('phone', phone);
    formData.set('customerTypeId', typeId);
    formData.set('zoneId', zoneId);
    formData.set('address', address);
    formData.set('creditLimit', '0');
    formData.set('creditDays', '0');
    const res = await createAction(formData);
    submitting.current = false;
    onBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error });
      return;
    }
    const type = customerTypes.find((t) => t.id === typeId);
    toast.success(`${name.trim()} dado de alta`);
    onCreated({
      id: res.data.id,
      folio: res.data.folio,
      name: name.trim(),
      phone: phone.trim() || null,
      typeName: type?.name ?? '—',
      address: address.trim() || null,
      zoneName: zones.find((z) => z.id === zoneId)?.name ?? null,
    });
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard step={1} title="Quién" hint="Negocio y teléfono para encontrarlo después">
        <Field label="Negocio" required error={errors.name}>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Abarrotes Doña Mary"
            className="bg-bg-base"
            aria-label="Nombre del negocio"
            aria-invalid={Boolean(errors.name)}
            autoFocus
          />
        </Field>
        <Field label="Teléfono" error={errors.phone}>
          <Input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            type="tel"
            inputMode="tel"
            placeholder="999 123 4567"
            className="bg-bg-base tabular-nums"
            aria-label="Teléfono"
            aria-invalid={Boolean(errors.phone)}
          />
        </Field>
        {duplicate && (
          <div className="border-warning/40 bg-warning-subtle text-warning-text flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
            <span>
              El {formatPhone(duplicate.phone)} ya es de{' '}
              <strong className="font-semibold">{duplicate.name}</strong>.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onUseExisting(duplicate.id)}
            >
              Usar ese cliente
            </Button>
          </div>
        )}
      </StepCard>
      <StepCard step={2} title="Tipo y entrega" hint="El tipo define su tarifa de precios">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo de cliente" required error={errors.customerTypeId}>
            <Select value={typeId} onValueChange={setTypeId}>
              <SelectTrigger className="bg-bg-base w-full" aria-label="Tipo de cliente">
                <SelectValue placeholder="Elige el tipo" />
              </SelectTrigger>
              <SelectContent>
                {customerTypes.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Zona">
            <Select
              value={zoneId || NO_ZONE}
              onValueChange={(v) => setZoneId(v === NO_ZONE ? '' : v)}
            >
              <SelectTrigger className="bg-bg-base w-full" aria-label="Zona">
                <SelectValue placeholder="Sin zona" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_ZONE}>Sin zona</SelectItem>
                {zones.map((z) => (
                  <SelectItem key={z.id} value={z.id}>
                    {z.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <Field
          label="Dirección"
          hint="Se guarda como su dirección principal"
          error={errors.address}
        >
          <Input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Calle, número, colonia"
            className="bg-bg-base"
            aria-label="Dirección"
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
