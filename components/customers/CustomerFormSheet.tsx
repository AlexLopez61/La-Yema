'use client';

/**
 * M6 · Alta y edición de cliente en drawer (`Sheet sm:max-w-xl`): cards
 * Identidad (con la foto del cliente, opcional) · Contacto · Ubicación ·
 * Condiciones · Datos fiscales (0035: razón social, RFC, CP fiscal, régimen,
 * uso del CFDI y «Siempre pide factura») · Observaciones, footer fijo con la
 * única primaria.
 * react-hook-form + Zod (`customerSchema`); la foto viaja en el FormData.
 * Ubicación lleva el código postal junto a la dirección y, debajo del link de
 * Maps (que se resuelve al salir del campo, como en `AddressModal`), el mapa de
 * Google con el punto o, sin él, la dirección aproximada.
 */

import * as React from 'react';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ExternalLink,
  HandCoins,
  MapPin,
  NotebookPen,
  Phone,
  ReceiptText,
  Store,
} from 'lucide-react';
import { toast } from 'sonner';

import type { ActionResult } from '@/lib/actionResult';
import { CfdiUseSelect, RegimeSelect } from '@/components/invoices/TaxFields';
import { GoogleMapEmbed } from '@/components/map/GoogleMapEmbed';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { ImageField, useImageField } from '@/components/shared/ImageField';
import {
  CONTROL_CLASS,
  Field,
  FormCard,
  SELECT_CLASS,
  TEXTAREA_CLASS,
} from '@/components/shared/FormPrimitives';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import type { CatalogItem } from '@/lib/catalogs/catalogs';
import { createCustomerAction, updateCustomerAction } from '@/lib/customers/actions';
import type { CustomerRow } from '@/lib/customers/queries';
import { customerSchema } from '@/lib/customers/schemas';
import { resolveMapLinkAction } from '@/lib/locations/actions';
import {
  formatPoint,
  googleMapsSearchUrl,
  mapsPlace,
  parseMapCoordinates,
  pointToMapsUrl,
} from '@/lib/locations/model';
import { cn } from '@/lib/utils';

const FORM_ID = 'customer-form';
const NONE = '__none__';

type FormValues = {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  postalCode: string;
  rfc: string;
  taxName: string;
  taxRegime: string;
  taxPostalCode: string;
  cfdiUse: string;
  alwaysInvoice: boolean;
  customerTypeId: string;
  zoneId: string;
  branch: string;
  creditLimit: string;
  creditDays: string;
  mapsUrl: string;
  notes: string;
};

export function CustomerFormSheet({
  open,
  customer,
  customerTypes,
  zones,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = alta. */
  customer: CustomerRow | null;
  customerTypes: CatalogItem[];
  zones: CatalogItem[];
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = customer !== null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-xl">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {isEdit ? 'Editar cliente' : 'Nuevo cliente'}
          </SheetTitle>
          <SheetDescription>
            {isEdit
              ? `${customer.folio} · los cambios aplican a ventas y cotizaciones nuevas.`
              : 'Con nombre y tipo basta; el resto se completa desde la ficha.'}
          </SheetDescription>
        </SheetHeader>

        {open && (
          <CustomerForm
            key={customer?.id ?? 'new'}
            customer={customer}
            customerTypes={customerTypes}
            zones={zones}
            onPending={setPending}
            onSaved={(id) => {
              onSaved(id);
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear cliente'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function CustomerForm({
  customer,
  customerTypes,
  zones,
  onPending,
  onSaved,
}: {
  customer: CustomerRow | null;
  customerTypes: CatalogItem[];
  zones: CatalogItem[];
  onPending: (p: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const image = useImageField(customer?.imageUrl ?? null);
  const [linkNote, setLinkNote] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = React.useState(false);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(customerSchema) as unknown as Resolver<FormValues>,
    defaultValues: {
      name: customer?.name ?? '',
      contactName: customer?.contactName ?? '',
      phone: customer?.phone ?? '',
      email: customer?.email ?? '',
      address: customer?.address ?? '',
      postalCode: customer?.postalCode ?? '',
      rfc: customer?.rfc ?? '',
      taxName: customer?.tax.taxName ?? '',
      taxRegime: customer?.tax.taxRegime ?? '',
      taxPostalCode: customer?.tax.taxPostalCode ?? '',
      cfdiUse: customer?.tax.cfdiUse ?? '',
      alwaysInvoice: customer?.tax.alwaysInvoice ?? false,
      customerTypeId:
        customer?.customerTypeId ?? (customerTypes.length === 1 ? customerTypes[0]!.id : ''),
      zoneId: customer?.zoneId ?? '',
      branch: customer?.branch ?? '',
      creditLimit: customer ? String(customer.creditLimit) : '0',
      creditDays: customer ? String(customer.creditDays) : '0',
      mapsUrl: customer?.mapsUrl ?? '',
      notes: customer?.notes ?? '',
    },
  });

  const [address, postalCode, mapsUrl, rfcValue] = useWatch({
    control,
    name: ['address', 'postalCode', 'mapsUrl', 'rfc'],
  });
  const place = mapsPlace({ point: parseMapCoordinates(mapsUrl), address, postalCode });

  /**
   * El link corto que comparte el teléfono no trae coordenadas: se resuelve en
   * el servidor y se guarda el link canónico, que es lo que entienden el mapa,
   * Ubicaciones y Entregas. Devuelve el texto a guardar.
   */
  async function normalizeLink(value: string): Promise<string> {
    const text = value.trim();
    if (!text) {
      setLinkNote(null);
      return '';
    }
    const direct = parseMapCoordinates(text);
    if (direct) {
      const canonical = pointToMapsUrl(direct);
      setValue('mapsUrl', canonical, { shouldValidate: Boolean(errors.mapsUrl) });
      setLinkNote({ ok: true, text: `Ubicación lista: ${formatPoint(direct)}` });
      return canonical;
    }
    setChecking(true);
    const result = await resolveMapLinkAction(text);
    setChecking(false);
    if (!result.ok) {
      setLinkNote({
        ok: false,
        text: `${result.error} Se guarda el link, pero el cliente no aparecerá en el mapa.`,
      });
      return text;
    }
    const canonical = pointToMapsUrl(result.data.point);
    setValue('mapsUrl', canonical);
    setLinkNote({ ok: true, text: `Ubicación lista: ${formatPoint(result.data.point)}` });
    return canonical;
  }

  async function submit(values: FormValues) {
    if (image.compressing) return;
    onPending(true);
    setAlert({ status: 'success' });
    // El resolver entrega lo vacío como `undefined` (`optionalUrl`).
    const finalMapsUrl = await normalizeLink(values.mapsUrl ?? '');

    const formData = new FormData();
    for (const [key, value] of Object.entries({ ...values, mapsUrl: finalMapsUrl })) {
      formData.set(key, typeof value === 'boolean' ? String(value) : (value ?? ''));
    }
    image.appendTo(formData);

    let res: ActionResult<{ id: string }>;
    if (customer) {
      formData.set('id', customer.id);
      const r = await updateCustomerAction(formData);
      res = r.ok ? { ok: true, data: { id: customer.id } } : r;
    } else {
      res = await createCustomerAction(formData);
    }
    onPending(false);

    if (!res.ok) {
      for (const [field, message] of Object.entries(res.fieldErrors ?? {})) {
        if (field in values) setError(field as keyof FormValues, { message });
      }
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(customer ? 'Cliente actualizado' : `Cliente ${values.name} registrado`);
    onSaved(res.data.id);
  }

  return (
    <form
      id={FORM_ID}
      onSubmit={(e) => {
        // Unas coordenadas pegadas no son un enlace: pasan al link canónico antes de validar.
        const point = parseMapCoordinates(getValues('mapsUrl'));
        if (point) setValue('mapsUrl', pointToMapsUrl(point));
        void handleSubmit(submit)(e);
      }}
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
      noValidate
    >
      <FormCard>
        <ImageField
          field={image}
          icon={Store}
          alt="Foto del cliente"
          label="Foto del cliente"
          hint="Opcional: logotipo o fachada del negocio. Se ve en la lista, en su ficha y al hacer una nota."
        />
        <Field label="Negocio" required error={errors.name?.message}>
          <Input
            {...register('name')}
            placeholder="Ej. Abarrotes Doña Mary"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
            autoFocus
            aria-invalid={Boolean(errors.name)}
          />
        </Field>
        <Field label="Encargado" error={errors.contactName?.message}>
          <Input
            {...register('contactName')}
            placeholder="Ej. María Pérez"
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
          />
        </Field>
        <Field label="Tipo de cliente" required error={errors.customerTypeId?.message}>
          <Controller
            control={control}
            name="customerTypeId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  className={cn(SELECT_CLASS, 'bg-bg-base')}
                  aria-label="Tipo de cliente"
                  aria-invalid={Boolean(errors.customerTypeId)}
                >
                  <SelectValue placeholder="Elige un tipo" />
                </SelectTrigger>
                <SelectContent>
                  {customerTypes.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      </FormCard>

      <FormCard icon={Phone} title="Contacto" hint="Teléfono y correo del cliente">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Teléfono" error={errors.phone?.message}>
            <Input
              {...register('phone')}
              type="tel"
              inputMode="tel"
              placeholder="9991234567"
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.phone)}
            />
          </Field>
          <Field label="Correo" error={errors.email?.message}>
            <Input
              {...register('email')}
              type="email"
              inputMode="email"
              placeholder="cliente@correo.com"
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
              aria-invalid={Boolean(errors.email)}
            />
          </Field>
        </div>
      </FormCard>

      <FormCard icon={MapPin} title="Ubicación" hint="Zona de reparto y dirección de entrega">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Zona" error={errors.zoneId?.message}>
            <Controller
              control={control}
              name="zoneId"
              render={({ field }) => (
                <Select
                  value={field.value || NONE}
                  onValueChange={(v) => field.onChange(v === NONE ? '' : v)}
                >
                  <SelectTrigger className={cn(SELECT_CLASS, 'bg-bg-base')}>
                    <SelectValue placeholder="Sin zona" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Sin zona</SelectItem>
                    {zones.map((z) => (
                      <SelectItem key={z.id} value={z.id}>
                        {z.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Sucursal" hint="Opcional, solo informativo" error={errors.branch?.message}>
            <Input
              {...register('branch')}
              placeholder="Ej. Matriz"
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
            />
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_8.5rem]">
          <Field label="Dirección" error={errors.address?.message}>
            <Input
              {...register('address')}
              placeholder="Calle, número, colonia"
              autoComplete="street-address"
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
            />
          </Field>
          <Field label="Código postal" error={errors.postalCode?.message}>
            <Input
              {...register('postalCode')}
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={5}
              placeholder="97000"
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.postalCode)}
            />
          </Field>
        </div>
        <Field
          label="Link de Google Maps"
          error={errors.mapsUrl?.message}
          hint={checking ? 'Buscando el punto del link…' : undefined}
        >
          <Input
            {...register('mapsUrl', {
              onChange: () => setLinkNote(null),
              onBlur: (e: React.FocusEvent<HTMLInputElement>) => void normalizeLink(e.target.value),
            })}
            inputMode="url"
            placeholder="https://maps.app.goo.gl/… o 20.9670, -89.6237"
            className={cn(CONTROL_CLASS, 'bg-bg-base')}
            aria-invalid={Boolean(errors.mapsUrl)}
          />
          {linkNote && (
            <p
              className={linkNote.ok ? 'text-success text-sm' : 'text-warning-text text-sm'}
              role={linkNote.ok ? undefined : 'alert'}
            >
              {linkNote.text}
            </p>
          )}
        </Field>
        <div className="space-y-2">
          <GoogleMapEmbed
            place={place}
            settleMs={800}
            title="Vista previa en Google Maps"
            empty="Escribe la dirección o pega el link de Maps para ver el mapa."
          />
          {place && (
            <p className="text-text-tertiary flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span>
                {place.exact
                  ? 'Punto exacto del link de Maps.'
                  : 'Aproximado por la dirección; pega el link de Maps para fijar el punto.'}
              </span>
              <a
                href={googleMapsSearchUrl(place)}
                target="_blank"
                rel="noreferrer"
                className="text-link focus-visible:shadow-focus inline-flex items-center gap-1 rounded-sm outline-none hover:underline"
              >
                <ExternalLink className="size-3.5" strokeWidth={1.5} />
                Abrir en Google Maps
              </a>
            </p>
          )}
        </div>
      </FormCard>

      <FormCard icon={HandCoins} title="Condiciones" hint="Crédito">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Límite de crédito"
            hint="0 = vende de contado"
            error={errors.creditLimit?.message}
          >
            <Input
              {...register('creditLimit')}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.creditLimit)}
            />
          </Field>
          <Field label="Días de crédito" error={errors.creditDays?.message}>
            <Input
              {...register('creditDays')}
              type="number"
              inputMode="numeric"
              min={0}
              max={365}
              step={1}
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.creditDays)}
            />
          </Field>
        </div>
      </FormCard>

      <FormCard
        icon={ReceiptText}
        title="Datos fiscales"
        hint="Para hacerle factura: cópialos de su constancia de situación fiscal"
      >
        <Field label="Razón social" error={errors.taxName?.message}>
          <Input
            {...register('taxName')}
            placeholder="Como aparece en su constancia"
            maxLength={254}
            autoComplete="off"
            className={cn(CONTROL_CLASS, 'bg-recessed')}
            aria-invalid={Boolean(errors.taxName)}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="RFC" error={errors.rfc?.message}>
            <Input
              {...register('rfc')}
              placeholder="XAXX010101000"
              maxLength={13}
              autoComplete="off"
              className={cn(CONTROL_CLASS, 'bg-recessed tabular-nums uppercase')}
              aria-invalid={Boolean(errors.rfc)}
            />
          </Field>
          <Field
            label="Código postal fiscal"
            hint="El de su domicilio fiscal"
            error={errors.taxPostalCode?.message}
          >
            <Input
              {...register('taxPostalCode')}
              placeholder="97000"
              inputMode="numeric"
              maxLength={5}
              autoComplete="off"
              className={cn(CONTROL_CLASS, 'bg-recessed tabular-nums')}
              aria-invalid={Boolean(errors.taxPostalCode)}
            />
          </Field>
        </div>
        <Field label="Régimen fiscal" error={errors.taxRegime?.message}>
          <Controller
            control={control}
            name="taxRegime"
            render={({ field }) => (
              <RegimeSelect
                value={field.value}
                onChange={field.onChange}
                rfc={rfcValue}
                invalid={Boolean(errors.taxRegime)}
              />
            )}
          />
        </Field>
        <Field
          label="Uso del CFDI"
          hint="G01 si lo revende; G03 si lo usa en su negocio"
          error={errors.cfdiUse?.message}
        >
          <Controller
            control={control}
            name="cfdiUse"
            render={({ field }) => (
              <CfdiUseSelect
                value={field.value}
                onChange={field.onChange}
                invalid={Boolean(errors.cfdiUse)}
              />
            )}
          />
        </Field>
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="text-foreground block text-sm font-semibold">
              Siempre pide factura
            </span>
            <span className="text-muted-foreground block text-xs">
              Sus cotizaciones y pedidos nuevos llegan con «Requiere factura».
            </span>
          </span>
          <Controller
            control={control}
            name="alwaysInvoice"
            render={({ field }) => (
              <Switch
                checked={field.value}
                onCheckedChange={field.onChange}
                aria-label="Siempre pide factura"
              />
            )}
          />
        </label>
      </FormCard>

      <FormCard icon={NotebookPen} title="Observaciones" hint="Notas internas sobre el cliente">
        <Field label="Notas" error={errors.notes?.message}>
          <Textarea
            {...register('notes')}
            placeholder="Horario de entrega, referencias, acuerdos…"
            className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
          />
        </Field>
      </FormCard>

      <ActionErrorAlert state={alert} />
    </form>
  );
}
