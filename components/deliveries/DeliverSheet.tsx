'use client';

/**
 * M6 · Entregar una parada desde el celular: qué lleva, quién recibe (nombre
 * y firma), foto y, si hay saldo, el cobro. Las reglas de Configuración ›
 * Entregas deciden si la firma o la foto son obligatorias. La ubicación del
 * teléfono se manda si el navegador la da (si no, se entrega igual).
 */

import * as React from 'react';
import { Banknote, Camera, ImagePlus, Package, PenLine, X } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import {
  CHIP_ACTIVE,
  CHIP_CLASS,
  CHIP_IDLE,
  CONTROL_CLASS,
  Field,
  FormCard,
  TEXTAREA_CLASS,
} from '@/components/shared/FormPrimitives';
import { SignaturePad, type SignaturePadHandle } from '@/components/shared/SignaturePad';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { completeDeliveryAction } from '@/lib/deliveries/actions';
import {
  collectsOnDelivery,
  formatQty,
  type DeliverySettings,
  type DeliveryStop,
} from '@/lib/deliveries/model';
import {
  MONEY_METHOD_LABEL,
  MONEY_METHODS,
  roundMoney,
  type MoneyMethod,
} from '@/lib/finance/money';
import { formatCurrency, formatNumber } from '@/lib/i18n/formatters';
import { unitLabel } from '@/lib/products/model';
import { currentPosition } from '@/lib/utils/geolocation';
import { compressImage } from '@/lib/utils/image';
import { cn } from '@/lib/utils';

const FORM_ID = 'deliver-form';

type PayChoice = MoneyMethod | 'none';

export function DeliverSheet({
  open,
  stop,
  settings,
  canCollect,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  stop: DeliveryStop | null;
  settings: DeliverySettings;
  canCollect: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const [submitLabel, setSubmitLabel] = React.useState('Confirmar entrega');

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <SheetContent className="gap-0 sm:max-w-xl">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {stop ? `Entregar a ${stop.customer.name}` : 'Entregar'}
          </SheetTitle>
          <SheetDescription>
            {stop ? [stop.folio, stop.address].filter(Boolean).join(' · ') : ''}
          </SheetDescription>
        </SheetHeader>

        {open && stop && (
          <DeliverForm
            key={stop.saleId}
            stop={stop}
            settings={settings}
            canCollect={canCollect}
            onPending={setPending}
            onLabel={setSubmitLabel}
            onDone={() => {
              onDone();
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : submitLabel}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function DeliverForm({
  stop,
  settings,
  canCollect,
  onPending,
  onLabel,
  onDone,
}: {
  stop: DeliveryStop;
  settings: DeliverySettings;
  canCollect: boolean;
  onPending: (pending: boolean) => void;
  onLabel: (label: string) => void;
  onDone: () => void;
}) {
  const signature = React.useRef<SignaturePadHandle>(null);
  const photoInput = React.useRef<HTMLInputElement>(null);
  const [receivedBy, setReceivedBy] = React.useState('');
  const [hasSignature, setHasSignature] = React.useState(false);
  const [photo, setPhoto] = React.useState<Blob | null>(null);
  const [photoPreview, setPhotoPreview] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState('');
  const collects = canCollect && stop.balance > 0;
  const [pay, setPay] = React.useState<PayChoice | null>(
    collects && !collectsOnDelivery(stop) ? 'none' : null,
  );
  const [amount, setAmount] = React.useState(String(stop.balance));
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  const amountNumber = Number(amount);
  const charging = collects && pay !== null && pay !== 'none' && amountNumber > 0;

  React.useEffect(() => {
    onLabel(charging ? `Entregar y cobrar ${formatCurrency(amountNumber)}` : 'Confirmar entrega');
  }, [charging, amountNumber, onLabel]);

  React.useEffect(
    () => () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    },
    [photoPreview],
  );

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    const compressed = await compressImage(file);
    setPhoto(compressed);
    setPhotoPreview(URL.createObjectURL(compressed));
    setErrors((e) => ({ ...e, photo: '' }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (settings.signatureRequired && !hasSignature)
      next.signature = 'Falta la firma de quien recibe.';
    if (hasSignature && !receivedBy.trim()) next.receivedBy = 'Escribe quién recibe.';
    if (settings.photoRequired && !photo) next.photo = 'Falta la foto de la entrega.';
    if (collects && pay === null) next.pay = 'Elige si pagó y cómo.';
    if (charging && amountNumber > stop.balance) {
      next.paymentAmount = `No puede ser mayor que el saldo (${formatCurrency(stop.balance)}).`;
    }
    if (collects && pay && pay !== 'none' && !(amountNumber > 0)) {
      next.paymentAmount = 'Escribe cuánto pagó.';
    }
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    onPending(true);
    setAlert({ status: 'success' });
    const [position, signatureBlob] = await Promise.all([
      currentPosition(),
      hasSignature ? signature.current?.toBlob() : Promise.resolve(null),
    ]);

    const form = new FormData();
    form.set('saleId', stop.saleId);
    form.set('receivedBy', receivedBy);
    form.set('notes', notes);
    if (charging) {
      form.set('paymentAmount', String(roundMoney(amountNumber)));
      form.set('paymentMethod', pay as MoneyMethod);
    }
    if (position) {
      form.set('lat', String(position.lat));
      form.set('lng', String(position.lng));
      if (position.accuracy !== undefined) form.set('accuracy', String(position.accuracy));
    }
    if (signatureBlob)
      form.set('signature', new File([signatureBlob], 'firma.png', { type: 'image/png' }));
    if (photo)
      form.set('photo', new File([photo], 'foto.jpg', { type: photo.type || 'image/jpeg' }));

    const res = await completeDeliveryAction(form);
    onPending(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(
      res.data.paid > 0
        ? `${stop.folio} entregada · cobrado ${formatCurrency(res.data.paid)}`
        : `${stop.folio} entregada a ${stop.customer.name}`,
    );
    onDone();
  }

  return (
    <form
      id={FORM_ID}
      onSubmit={submit}
      noValidate
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
    >
      <FormCard icon={Package} title="Lleva">
        <ul className="divide-border-subtle border-border-subtle divide-y rounded-lg border text-sm">
          {stop.lines.map((l) => (
            <li
              key={l.presentationId}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5"
            >
              <span className="text-text-primary min-w-0">
                {l.productName} · {l.presentationName}
              </span>
              <span className="text-right tabular-nums">
                <span className="text-text-primary block font-semibold">{formatQty(l.qty)}</span>
                <span className="text-text-tertiary block text-xs">
                  {formatNumber(l.qty * l.factor)} {unitLabel(l.baseUnit, l.qty * l.factor)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </FormCard>

      <FormCard
        icon={PenLine}
        title="Quién recibe"
        hint={settings.signatureRequired ? 'La firma es obligatoria.' : 'La firma es opcional.'}
      >
        <Field
          label="Nombre"
          required={hasSignature || settings.signatureRequired}
          error={errors.receivedBy}
        >
          <Input
            value={receivedBy}
            onChange={(e) => setReceivedBy(e.target.value)}
            placeholder={`Ej. ${stop.customer.name}`}
            autoComplete="off"
            maxLength={120}
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
            aria-invalid={Boolean(errors.receivedBy)}
          />
        </Field>
        <Field label="Firma" required={settings.signatureRequired} error={errors.signature}>
          <SignaturePad
            ref={signature}
            invalid={Boolean(errors.signature)}
            onChange={(ink) => {
              setHasSignature(ink);
              if (ink) setErrors((e) => ({ ...e, signature: '' }));
            }}
          />
        </Field>
      </FormCard>

      <FormCard
        icon={Camera}
        title="Foto"
        hint={
          settings.photoRequired
            ? 'La foto es obligatoria.'
            : 'Opcional: el producto entregado o el lugar.'
        }
      >
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void pickPhoto(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {photoPreview ? (
          <div className="relative w-fit">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoPreview}
              alt="Foto de la entrega"
              className="border-border-subtle max-h-56 rounded-lg border object-contain"
            />
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Quitar foto"
              onClick={() => {
                setPhoto(null);
                setPhotoPreview(null);
              }}
              className="absolute top-2 right-2"
            >
              <X className="size-4" />
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => photoInput.current?.click()}
            className={cn(
              'text-text-secondary hover:text-text-primary hover:bg-bg-elevated flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-4 text-base transition-colors duration-150 outline-none focus-visible:border-ring/50 focus-visible:shadow-focus',
              errors.photo ? 'border-danger' : 'border-border-default',
            )}
          >
            <ImagePlus className="size-4" strokeWidth={1.5} />
            Tomar foto
          </button>
        )}
        {errors.photo && (
          <p className="text-danger-text text-sm" role="alert">
            {errors.photo}
          </p>
        )}
      </FormCard>

      {stop.balance > 0 && (
        <FormCard icon={Banknote} title="Cobro">
          <dl className="border-border-subtle divide-border-subtle divide-y rounded-lg border text-sm">
            <Row label="Total de la venta" value={formatCurrency(stop.total)} />
            <Row label="Ya pagado" value={formatCurrency(stop.paid)} />
            <Row
              label={collectsOnDelivery(stop) ? 'Por cobrar' : 'Saldo a crédito'}
              value={formatCurrency(stop.balance)}
              strong
            />
          </dl>
          {collects ? (
            <>
              <Field label="¿Pagó?" required error={errors.pay}>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cómo pagó">
                  {[...MONEY_METHODS, 'none' as const].map((m) => {
                    const active = pay === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setPay(m);
                          setErrors((e) => ({ ...e, pay: '' }));
                        }}
                        className={cn(
                          CHIP_CLASS,
                          'cursor-pointer',
                          active ? CHIP_ACTIVE : CHIP_IDLE,
                        )}
                      >
                        {m === 'none' ? 'No pagó' : MONEY_METHOD_LABEL[m]}
                      </button>
                    );
                  })}
                </div>
              </Field>
              {pay && pay !== 'none' && (
                <Field label="Cuánto pagó" required error={errors.paymentAmount}>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={stop.balance}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
                    aria-invalid={Boolean(errors.paymentAmount)}
                  />
                  {amountNumber > 0 && amountNumber < stop.balance && (
                    <p className="text-text-tertiary text-sm tabular-nums">
                      Queda un saldo de {formatCurrency(stop.balance - amountNumber)}
                    </p>
                  )}
                </Field>
              )}
            </>
          ) : (
            <p className="text-text-tertiary text-sm">El saldo lo cobra la oficina.</p>
          )}
        </FormCard>
      )}

      <Field label="Notas" hint="Opcional: algo que deba saber la oficina.">
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ej. Se dejó con el vecino del 12"
          maxLength={300}
          className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
        />
      </Field>

      <ActionErrorAlert state={alert} />
    </form>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <dt className="text-text-secondary">{label}</dt>
      <dd
        className={cn(
          'text-text-primary tabular-nums',
          strong ? 'text-base font-semibold' : 'font-semibold',
        )}
      >
        {value}
      </dd>
    </div>
  );
}
