'use client';

/**
 * M8 · Datos fiscales del cliente: razón social, RFC, régimen, código postal
 * fiscal y uso del CFDI, como vienen en su constancia de situación fiscal, más
 * «Siempre pide factura». Se abre desde la nota, la ficha del pedido y
 * Facturas; lo guarda también quien cotiza o vende sin editar clientes
 * (RPC `save_customer_tax_data`).
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ReceiptText } from 'lucide-react';
import { toast } from 'sonner';

import { CfdiUseSelect, RegimeSelect } from '@/components/invoices/TaxFields';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import { Switch } from '@/components/ui/switch';
import { fieldErrorsFromZod } from '@/lib/actionResult';
import { saveCustomerTaxDataAction } from '@/lib/invoices/actions';
import type { TaxData } from '@/lib/invoices/model';
import { personaOfRfc } from '@/lib/invoices/sat';
import { taxDataSchema } from '@/lib/invoices/schemas';
import { cn } from '@/lib/utils';

const FORM_ID = 'customer-tax-form';

export type TaxTarget = { id: string; name: string; tax: TaxData };

export function CustomerTaxModal({
  customer,
  onOpenChange,
  onSaved,
}: {
  /** null = cerrado. */
  customer: TaxTarget | null;
  onOpenChange: (open: boolean) => void;
  onSaved?: (tax: TaxData) => void;
}) {
  const [pending, setPending] = React.useState(false);
  return (
    <NajaModal
      open={customer !== null}
      onOpenChange={(open) => {
        if (!pending) onOpenChange(open);
      }}
      dismissable={!pending}
      size="md"
      headerAlign="center"
      footerMuted
      icon={ReceiptText}
      title="Datos fiscales"
      description={
        customer
          ? `${customer.name}. Cópialos de su constancia de situación fiscal: la factura los lleva tal cual.`
          : undefined
      }
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : 'Guardar datos fiscales'}
          </Button>
        </>
      }
    >
      {customer && (
        <TaxForm
          key={customer.id}
          customer={customer}
          onPending={setPending}
          onSaved={(tax) => {
            onSaved?.(tax);
            onOpenChange(false);
          }}
        />
      )}
    </NajaModal>
  );
}

type Values = {
  taxName: string;
  rfc: string;
  taxRegime: string;
  taxPostalCode: string;
  cfdiUse: string;
  alwaysInvoice: boolean;
};

function TaxForm({
  customer,
  onPending,
  onSaved,
}: {
  customer: TaxTarget;
  onPending: (pending: boolean) => void;
  onSaved: (tax: TaxData) => void;
}) {
  const router = useRouter();
  const [values, setValues] = React.useState<Values>({
    taxName: customer.tax.taxName ?? '',
    rfc: customer.tax.rfc ?? '',
    taxRegime: customer.tax.taxRegime ?? '',
    taxPostalCode: customer.tax.taxPostalCode ?? '',
    cfdiUse: customer.tax.cfdiUse ?? '',
    alwaysInvoice: customer.tax.alwaysInvoice,
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = { customerId: customer.id, ...values };
    const parsed = taxDataSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrorsFromZod(parsed.error));
      return;
    }
    onPending(true);
    setAlert({ status: 'success' });
    const res = await saveCustomerTaxDataAction(input);
    onPending(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(`Datos fiscales de ${customer.name} guardados`);
    onSaved(res.data);
    router.refresh();
  }

  const persona = personaOfRfc(values.rfc);

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard title="Receptor" hint="Así aparece en la factura">
        <Field label="Razón social" error={errors.taxName}>
          <Input
            value={values.taxName}
            onChange={(e) => set('taxName', e.target.value)}
            placeholder="Como aparece en su constancia"
            maxLength={254}
            autoComplete="off"
            className={'bg-recessed'}
            aria-invalid={Boolean(errors.taxName)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="RFC"
            error={errors.rfc}
            hint={
              persona === 'fisica'
                ? 'Persona física'
                : persona === 'moral'
                  ? 'Persona moral'
                  : undefined
            }
          >
            <Input
              value={values.rfc}
              onChange={(e) => set('rfc', e.target.value.toUpperCase())}
              placeholder="XAXX010101000"
              maxLength={13}
              autoComplete="off"
              className={'bg-recessed tabular-nums'}
              aria-invalid={Boolean(errors.rfc)}
            />
          </Field>
          <Field
            label="Código postal fiscal"
            error={errors.taxPostalCode}
            hint="El de su domicilio fiscal"
          >
            <Input
              value={values.taxPostalCode}
              onChange={(e) => set('taxPostalCode', e.target.value.replace(/\D/g, '').slice(0, 5))}
              placeholder="97000"
              inputMode="numeric"
              autoComplete="off"
              className={'bg-recessed tabular-nums'}
              aria-invalid={Boolean(errors.taxPostalCode)}
            />
          </Field>
        </div>
        <Field label="Régimen fiscal" error={errors.taxRegime}>
          <RegimeSelect
            value={values.taxRegime}
            onChange={(v) => set('taxRegime', v)}
            rfc={values.rfc}
            invalid={Boolean(errors.taxRegime)}
            compact
          />
        </Field>
        <Field
          label="Uso del CFDI"
          error={errors.cfdiUse}
          hint="G01 si lo revende; G03 si lo usa en su negocio"
        >
          <CfdiUseSelect
            value={values.cfdiUse}
            onChange={(v) => set('cfdiUse', v)}
            invalid={Boolean(errors.cfdiUse)}
            compact
          />
        </Field>
      </StepCard>
      <StepCard
        title="Siempre pide factura"
        hint="Sus cotizaciones y pedidos nuevos llegan con «Requiere factura»"
      >
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <span className="text-soft-foreground text-sm">
            {values.alwaysInvoice ? 'Sí, marcarla siempre' : 'No, se marca en cada pedido'}
          </span>
          <Switch
            checked={values.alwaysInvoice}
            onCheckedChange={(v) => set('alwaysInvoice', v)}
            aria-label="Siempre pide factura"
          />
        </label>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
