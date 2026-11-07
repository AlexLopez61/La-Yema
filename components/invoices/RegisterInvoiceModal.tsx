'use client';

/**
 * M8 · Registrar una factura que se hizo fuera (el portal del SAT, el contador
 * u otro sistema). Con el XML se llena todo solo: folio fiscal, serie y folio,
 * fecha, total, método y forma de pago, uso y receptor; sin él se capturan a
 * mano. El PDF es opcional. Puede cubrir varios pedidos del mismo cliente. Si
 * el total no es lo que suman los pedidos o el RFC no es el del cliente, el
 * servidor pide confirmar (`invoice_confirm`) y el modal lo explica.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { FileCode2, FileText, ReceiptText, X } from 'lucide-react';
import { toast } from 'sonner';

import { CfdiUseSelect } from '@/components/invoices/TaxFields';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency, formatDate, todayIsoEnMexico } from '@/lib/i18n/formatters';
import { registerInvoiceAction, type RegisterInvoiceOutcome } from '@/lib/invoices/actions';
import { parseCfdiXml, type ParsedCfdi } from '@/lib/invoices/cfdi';
import {
  INVOICE_FILE_TYPES,
  invoiceFileProblem,
  joinWords,
  suggestedInvoiceTerms,
  type InvoiceFileKind,
  type TaxData,
} from '@/lib/invoices/model';
import {
  PAYMENT_FORMS,
  PAYMENT_METHOD_CODES,
  isGenericRfc,
  type PaymentMethodCode,
} from '@/lib/invoices/sat';
import { registerInvoiceSchema, type RegisterInvoiceInput } from '@/lib/invoices/schemas';
import { fieldErrorsFromZod } from '@/lib/actionResult';
import { cn } from '@/lib/utils';

const FORM_ID = 'register-invoice-form';

export type InvoiceSaleTarget = {
  id: string;
  folio: string;
  date: string;
  total: number;
  balance: number;
  payments: { kind: string; amount: number; method: string | null; voidedAt: string | null }[];
};

export type RegisterTarget = {
  customer: { id: string; name: string; tax: TaxData };
  sales: InvoiceSaleTarget[];
};

export function RegisterInvoiceModal({
  target,
  onOpenChange,
  onDone,
}: {
  /** null = cerrado. */
  target: RegisterTarget | null;
  onOpenChange: (open: boolean) => void;
  onDone?: (result: { invoiceId: string; label: string }) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const count = target?.sales.length ?? 0;
  return (
    <NajaModal
      open={target !== null}
      onOpenChange={(open) => {
        if (!pending) onOpenChange(open);
      }}
      dismissable={!pending}
      size="lg"
      headerAlign="center"
      footerMuted
      icon={ReceiptText}
      title="Registrar factura"
      description={
        target
          ? `${target.customer.name} · ${count === 1 ? target.sales[0]!.folio : `${count} pedidos`}. La factura se hace donde ya la haces; aquí se guarda su folio fiscal con el PDF y el XML.`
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
            {pending ? 'Guardando…' : confirming ? 'Registrar de todos modos' : 'Registrar factura'}
          </Button>
        </>
      }
    >
      {target && (
        <RegisterForm
          key={target.sales.map((s) => s.id).join(',')}
          target={target}
          onPending={setPending}
          onConfirming={setConfirming}
          onDone={(result) => {
            onDone?.(result);
            onOpenChange(false);
          }}
        />
      )}
    </NajaModal>
  );
}

type Values = {
  fiscalUuid: string;
  series: string;
  number: string;
  issuedOn: string;
  total: string;
  paymentMethod: PaymentMethodCode | '';
  paymentForm: string;
  cfdiUse: string;
  receiverRfc: string;
  receiverName: string;
  notes: string;
};

type Confirm = Extract<RegisterInvoiceOutcome, { outcome: 'confirm' }>;

function RegisterForm({
  target,
  onPending,
  onConfirming,
  onDone,
}: {
  target: RegisterTarget;
  onPending: (pending: boolean) => void;
  onConfirming: (confirming: boolean) => void;
  onDone: (result: { invoiceId: string; label: string }) => void;
}) {
  const router = useRouter();
  const today = todayIsoEnMexico();
  const salesTotal = Math.round(target.sales.reduce((sum, s) => sum + s.total, 0) * 100) / 100;
  const suggested = suggestedInvoiceTerms(target.sales);
  const tax = target.customer.tax;

  const [values, setValues] = React.useState<Values>({
    fiscalUuid: '',
    series: '',
    number: '',
    issuedOn: today,
    total: salesTotal.toFixed(2),
    paymentMethod: suggested.paymentMethod,
    paymentForm: suggested.paymentForm,
    cfdiUse: tax.cfdiUse ?? '',
    receiverRfc: '',
    receiverName: '',
    notes: '',
  });
  const [files, setFiles] = React.useState<{ xml: File | null; pdf: File | null }>({
    xml: null,
    pdf: null,
  });
  const [cfdi, setCfdi] = React.useState<ParsedCfdi | null>(null);
  const [saveTax, setSaveTax] = React.useState(!tax.rfc || !tax.taxName);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [confirm, setConfirm] = React.useState<Confirm | null>(null);

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
    resetConfirm();
  }

  function resetConfirm() {
    setConfirm(null);
    onConfirming(false);
  }

  async function pickFile(kind: InvoiceFileKind, file: File | null) {
    resetConfirm();
    setErrors((e) => ({ ...e, [kind]: '' }));
    if (!file) {
      setFiles((f) => ({ ...f, [kind]: null }));
      if (kind === 'xml') setCfdi(null);
      return;
    }
    const problem = invoiceFileProblem(kind, file);
    if (problem) {
      setErrors((e) => ({ ...e, [kind]: problem }));
      return;
    }
    if (kind === 'pdf') {
      setFiles((f) => ({ ...f, pdf: file }));
      return;
    }
    const parsed = parseCfdiXml(await file.text());
    if (!parsed) {
      setErrors((e) => ({ ...e, xml: 'El archivo no es una factura (CFDI).' }));
      return;
    }
    if (!parsed.fiscalUuid) {
      setErrors((e) => ({ ...e, xml: 'El XML no está timbrado: no trae folio fiscal.' }));
      return;
    }
    if (parsed.type && parsed.type !== 'I') {
      setErrors((e) => ({
        ...e,
        xml: 'El XML no es una factura de venta (es un complemento de pago, nota de crédito u otro).',
      }));
      return;
    }
    setFiles((f) => ({ ...f, xml: file }));
    setCfdi(parsed);
    setValues((v) => ({
      ...v,
      fiscalUuid: parsed.fiscalUuid ?? v.fiscalUuid,
      series: parsed.series ?? '',
      number: parsed.number ?? '',
      issuedOn: parsed.issuedOn && parsed.issuedOn <= today ? parsed.issuedOn : v.issuedOn,
      total: parsed.total !== null ? parsed.total.toFixed(2) : v.total,
      paymentMethod:
        parsed.paymentMethod === 'PUE' || parsed.paymentMethod === 'PPD'
          ? parsed.paymentMethod
          : v.paymentMethod,
      paymentForm: parsed.paymentForm ?? v.paymentForm,
      cfdiUse: parsed.receiver.cfdiUse ?? v.cfdiUse,
      receiverRfc: parsed.receiver.rfc ?? '',
      receiverName: parsed.receiver.name ?? '',
    }));
    setErrors({});
  }

  // Lo que se ve antes de mandar: el servidor lo vuelve a revisar.
  const totalNumber = Number(values.total);
  const totalMismatch = Number.isFinite(totalNumber) && Math.abs(totalNumber - salesTotal) > 0.005;
  const rfcMismatch = Boolean(values.receiverRfc && tax.rfc && values.receiverRfc !== tax.rfc);
  const canSaveTax =
    Boolean(values.receiverRfc || values.receiverName) &&
    (!tax.rfc || !tax.taxName) &&
    !isGenericRfc(values.receiverRfc);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const input: RegisterInvoiceInput = {
      saleIds: target.sales.map((s) => s.id),
      fiscalUuid: values.fiscalUuid,
      series: values.series,
      number: values.number,
      issuedOn: values.issuedOn,
      total: values.total,
      paymentMethod: values.paymentMethod || undefined,
      paymentForm: values.paymentForm,
      cfdiUse: values.cfdiUse,
      receiverRfc: values.receiverRfc,
      receiverName: values.receiverName,
      notes: values.notes,
      saveTaxData: canSaveTax && saveTax,
      confirm: confirm !== null,
    };
    const parsed = registerInvoiceSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrorsFromZod(parsed.error));
      return;
    }

    const formData = new FormData();
    formData.set('payload', JSON.stringify(input));
    if (files.xml) formData.set('xml', files.xml);
    if (files.pdf) formData.set('pdf', files.pdf);

    onPending(true);
    setAlert({ status: 'success' });
    const res = await registerInvoiceAction(formData);
    onPending(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    if (res.data.outcome === 'confirm') {
      setConfirm(res.data);
      onConfirming(true);
      return;
    }
    toast.success(
      res.data.sales > 1
        ? `Factura ${res.data.label} registrada para ${res.data.sales} pedidos`
        : `Factura ${res.data.label} registrada`,
    );
    onDone({ invoiceId: res.data.invoiceId, label: res.data.label });
    router.refresh();
  }

  const fromXml = cfdi !== null;

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard
        step={1}
        title="El XML de la factura"
        hint="Con el XML se llena todo solo y queda guardado"
      >
        <FilePicker
          kind="xml"
          file={files.xml}
          error={errors.xml}
          onPick={(file) => void pickFile('xml', file)}
        />
        {cfdi && (
          <div className="bg-recessed rounded-xl p-3 text-sm">
            <p className="text-foreground font-semibold">
              {[cfdi.series, cfdi.number].filter(Boolean).join('-') || 'Factura sin serie'}
              {cfdi.issuedOn && (
                <span className="text-soft-foreground font-normal">
                  {' '}
                  · del {formatDate(cfdi.issuedOn)}
                </span>
              )}
              {cfdi.total !== null && (
                <span className="text-soft-foreground font-normal tabular-nums">
                  {' '}
                  · {formatCurrency(cfdi.total)}
                </span>
              )}
            </p>
            <p className="text-soft-foreground text-xs">
              Para {cfdi.receiver.name ?? 'sin nombre'}
              {cfdi.receiver.rfc && <span className="tabular-nums"> · {cfdi.receiver.rfc}</span>}
              {cfdi.issuer.name && ` · la emitió ${cfdi.issuer.name}`}
            </p>
          </div>
        )}
      </StepCard>

      <StepCard
        step={2}
        title="Datos de la factura"
        hint={fromXml ? 'Vienen del XML; revisa que cuadren' : 'Sin XML, cópialos de la factura'}
      >
        <Field
          label="Folio fiscal (UUID)"
          required
          error={errors.fiscalUuid}
          hint={fromXml ? 'Del XML' : '36 caracteres: 8-4-4-4-12'}
        >
          <Input
            value={values.fiscalUuid}
            onChange={(e) => set('fiscalUuid', e.target.value.trim().toUpperCase())}
            readOnly={fromXml}
            placeholder="Ej. 6F1D2A3B-4C5D-4E6F-8A9B-0C1D2E3F4A5B"
            maxLength={36}
            autoComplete="off"
            spellCheck={false}
            className={'bg-recessed text-xs tabular-nums'}
            aria-invalid={Boolean(errors.fiscalUuid)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Serie" error={errors.series} hint="Opcional">
            <Input
              value={values.series}
              onChange={(e) => set('series', e.target.value)}
              maxLength={25}
              autoComplete="off"
              className={'bg-recessed'}
            />
          </Field>
          <Field label="Folio" error={errors.number} hint="Opcional">
            <Input
              value={values.number}
              onChange={(e) => set('number', e.target.value)}
              maxLength={40}
              autoComplete="off"
              className={'bg-recessed tabular-nums'}
            />
          </Field>
          <Field label="Fecha" required error={errors.issuedOn}>
            <DatePicker
              value={values.issuedOn}
              max={today}
              onChange={(v) => set('issuedOn', v)}
              aria-invalid={Boolean(errors.issuedOn)}
            />
          </Field>
          <Field
            label="Total"
            required
            error={errors.total}
            hint={`Los pedidos suman ${formatCurrency(salesTotal)}`}
          >
            <Input
              value={values.total}
              onChange={(e) => set('total', e.target.value)}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className={'bg-recessed text-right tabular-nums'}
              aria-invalid={Boolean(errors.total)}
            />
          </Field>
        </div>
        <Field label="Método de pago" error={errors.paymentMethod}>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Método de pago">
            {PAYMENT_METHOD_CODES.map((m) => {
              const active = values.paymentMethod === m.code;
              return (
                <button
                  key={m.code}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => set('paymentMethod', active ? '' : m.code)}
                  className={cn(
                    'focus-visible:border-ring/50 focus-visible:shadow-focus h-9 cursor-pointer rounded-md border px-3 text-sm transition-colors duration-150 outline-none',
                    active ? CHIP_ACTIVE : CHIP_IDLE,
                  )}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Forma de pago" error={errors.paymentForm}>
            <Select value={values.paymentForm} onValueChange={(v) => set('paymentForm', v)}>
              <SelectTrigger
                className={'bg-recessed w-full [&>span]:truncate'}
                aria-label="Forma de pago"
              >
                <SelectValue placeholder="Elige la forma" />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_FORMS.filter((f) => f.common || f.code === values.paymentForm).map((f) => (
                  <SelectItem key={f.code} value={f.code}>
                    <span className="tabular-nums">{f.code}</span> · {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Uso del CFDI" error={errors.cfdiUse}>
            <CfdiUseSelect value={values.cfdiUse} onChange={(v) => set('cfdiUse', v)} compact />
          </Field>
        </div>
        {!fromXml && (
          <p className="text-muted-foreground text-xs">
            Sugerido por cómo se cobró:{' '}
            {suggested.paymentMethod === 'PPD'
              ? 'PPD con 99 Por definir, porque queda saldo (cada abono lleva su complemento de pago).'
              : `PUE con la forma en que se cobró.`}
          </p>
        )}
      </StepCard>

      <StepCard step={3} title="El PDF" hint="Opcional: el que le mandas al cliente">
        <FilePicker
          kind="pdf"
          file={files.pdf}
          error={errors.pdf}
          onPick={(file) => void pickFile('pdf', file)}
        />
      </StepCard>

      <StepCard title={target.sales.length === 1 ? 'Pedido' : `Pedidos · ${target.sales.length}`}>
        <ul className="divide-border divide-y text-sm">
          {target.sales.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0">
                <span className="text-foreground tabular-nums">{s.folio}</span>
                <span className="text-muted-foreground"> · {formatDate(s.date)}</span>
              </span>
              <span className="text-foreground tabular-nums">{formatCurrency(s.total)}</span>
            </li>
          ))}
          {target.sales.length > 1 && (
            <li className="flex items-center justify-between gap-3 py-1.5 font-semibold">
              <span className="text-foreground">Suman</span>
              <span className="text-foreground tabular-nums">{formatCurrency(salesTotal)}</span>
            </li>
          )}
        </ul>
        {(totalMismatch || rfcMismatch) && !confirm && (
          <p className="text-destructive text-xs">
            {[
              totalMismatch &&
                `La factura dice ${formatCurrency(totalNumber)} y ${target.sales.length === 1 ? 'el pedido es de' : 'los pedidos suman'} ${formatCurrency(salesTotal)}.`,
              rfcMismatch &&
                `El RFC de la factura (${values.receiverRfc}) no es el del cliente (${tax.rfc}).`,
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        )}
        {canSaveTax && (
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <Checkbox
              checked={saveTax}
              onCheckedChange={(v) => setSaveTax(v === true)}
              className="mt-0.5"
              aria-label="Guardar los datos fiscales en el cliente"
            />
            <span className="text-soft-foreground">
              Guardar en el cliente lo que le falta:{' '}
              {joinWords(
                [
                  !tax.rfc && values.receiverRfc && 'RFC',
                  !tax.taxName && values.receiverName && 'razón social',
                ].filter((x): x is string => Boolean(x)),
              ) || 'sus datos fiscales'}
            </span>
          </label>
        )}
        <Field label="Notas" hint="Opcional" error={errors.notes}>
          <Textarea
            value={values.notes}
            onChange={(e) => set('notes', e.target.value)}
            maxLength={500}
            placeholder="Ej. Sustituye a la A-99"
            className="bg-recessed min-h-16"
          />
        </Field>
      </StepCard>

      {confirm && (
        <div
          role="alert"
          className="bg-destructive-soft text-destructive-soft-foreground rounded-xl p-3 text-sm"
        >
          <p className="font-semibold">Revisa antes de registrarla</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {confirm.reasons.includes('total') && (
              <li>
                La factura dice {formatCurrency(confirm.total)} y{' '}
                {target.sales.length === 1 ? 'el pedido es de' : 'los pedidos suman'}{' '}
                {formatCurrency(confirm.salesTotal)}.
              </li>
            )}
            {confirm.reasons.includes('rfc') && (
              <li>
                El RFC de la factura ({confirm.receiverRfc}) no es el del cliente (
                {confirm.customerRfc}).
              </li>
            )}
          </ul>
          <p className="mt-1 text-xs">Si así es, regístrala de todos modos.</p>
        </div>
      )}

      <ActionErrorAlert state={alert} />
    </form>
  );
}

function FilePicker({
  kind,
  file,
  error,
  onPick,
}: {
  kind: InvoiceFileKind;
  file: File | null;
  error?: string;
  onPick: (file: File | null) => void;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  const spec = INVOICE_FILE_TYPES[kind];
  const Icon = kind === 'xml' ? FileCode2 : FileText;
  return (
    <div className="space-y-1">
      {file ? (
        <div className="bg-recessed flex items-center gap-3 rounded-xl px-3 py-2">
          <Icon className="text-muted-foreground size-4 shrink-0" strokeWidth={1.5} />
          <span className="text-foreground min-w-0 flex-1 truncate text-sm">{file.name}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Quitar el ${spec.label}`}
            onClick={() => {
              if (input.current) input.current.value = '';
              onPick(null);
            }}
          >
            <X />
          </Button>
        </div>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
          <Icon className="size-3.5" strokeWidth={1.5} />
          Elegir {spec.label}
        </Button>
      )}
      <input
        ref={input}
        type="file"
        accept={kind === 'xml' ? '.xml,application/xml,text/xml' : '.pdf,application/pdf'}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => onPick(e.target.files?.[0] ?? null)}
      />
      {error ? (
        <p className="text-destructive text-xs" role="alert">
          {error}
        </p>
      ) : (
        <p className="text-muted-foreground text-xs">Hasta {spec.maxLabel}.</p>
      )}
    </div>
  );
}
