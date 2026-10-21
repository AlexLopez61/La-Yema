'use client';

/**
 * M8 · Alta o edición de una dirección del cliente (`save_customer_address`):
 * nombre, dirección y código postal, referencias, link de Maps, zona y si es
 * la principal. La usan la pestaña Direcciones de la ficha y la tarjeta Entrega
 * de la nota.
 */

import * as React from 'react';
import { MapPin } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NajaModal } from '@/components/ui/naja-modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { saveCustomerAddressAction } from '@/lib/customers/addressActions';
import type { CustomerAddress } from '@/lib/customers/addresses';
import { resolveMapLinkAction } from '@/lib/locations/actions';
import { formatPoint, parseMapCoordinates, pointToMapsUrl } from '@/lib/locations/model';

const FORM_ID = 'customer-address-form';
const NO_ZONE = 'sin-zona';

export function AddressModal({
  open,
  customerId,
  address,
  zones,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  customerId: string;
  /** null = dirección nueva. */
  address: CustomerAddress | null;
  zones: { id: string; name: string }[];
  onOpenChange: (open: boolean) => void;
  onSaved: (saved: { id: string; isDefault: boolean }) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  return (
    <NajaModal
      open={open}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      dismissable={!busy}
      size="md"
      headerAlign="center"
      footerMuted
      icon={MapPin}
      title={address ? `Editar «${address.label}»` : 'Nueva dirección'}
      description="Se llena sola en las entregas a domicilio de este cliente."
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
            {busy ? 'Guardando…' : 'Guardar dirección'}
          </Button>
        </>
      }
    >
      {open && (
        <AddressForm
          key={address?.id ?? 'new'}
          customerId={customerId}
          address={address}
          zones={zones}
          onBusy={setBusy}
          onSaved={(saved) => {
            onOpenChange(false);
            onSaved(saved);
          }}
        />
      )}
    </NajaModal>
  );
}

function AddressForm({
  customerId,
  address,
  zones,
  onBusy,
  onSaved,
}: {
  customerId: string;
  address: CustomerAddress | null;
  zones: { id: string; name: string }[];
  onBusy: (busy: boolean) => void;
  onSaved: (saved: { id: string; isDefault: boolean }) => void;
}) {
  const [label, setLabel] = React.useState(address?.label ?? '');
  const [street, setStreet] = React.useState(address?.address ?? '');
  const [postalCode, setPostalCode] = React.useState(address?.postalCode ?? '');
  const [references, setReferences] = React.useState(address?.references ?? '');
  const [location, setLocation] = React.useState(address?.location ?? '');
  const [zoneId, setZoneId] = React.useState(address?.zone?.id ?? '');
  const [isDefault, setIsDefault] = React.useState(address?.isDefault ?? false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [linkNote, setLinkNote] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [checking, setChecking] = React.useState(false);
  const switchId = React.useId();
  const submitting = React.useRef(false);

  /**
   * El link corto que comparte el teléfono no trae coordenadas: se resuelve en
   * el servidor y se guarda el link canónico, que es lo que el mapa entiende.
   * Devuelve el texto a guardar.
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
      setLocation(canonical);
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
    setLocation(canonical);
    setLinkNote({ ok: true, text: `Ubicación lista: ${formatPoint(result.data.point)}` });
    return canonical;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (submitting.current) return;
    submitting.current = true;
    onBusy(true);
    setAlert({ status: 'success' });
    const finalLocation = await normalizeLink(location);
    const res = await saveCustomerAddressAction({
      id: address?.id,
      customerId,
      label,
      address: street,
      postalCode,
      references,
      location: finalLocation,
      zoneId,
      isDefault,
    });
    submitting.current = false;
    onBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(address ? 'Dirección actualizada' : 'Dirección guardada en el cliente');
    onSaved(res.data);
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard step={1} title="Dónde" hint="Dirección o link de Maps (al menos uno)">
        <Field label="Nombre" required error={errors.label}>
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Ej. Tienda, Bodega, Sucursal Norte"
            className="bg-bg-base"
            aria-label="Nombre de la dirección"
            aria-invalid={Boolean(errors.label)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <Field label="Dirección" error={errors.address}>
            <Input
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              placeholder="Calle, número, colonia"
              className="bg-bg-base"
              aria-label="Dirección"
              aria-invalid={Boolean(errors.address)}
            />
          </Field>
          <Field label="Código postal" error={errors.postalCode}>
            <Input
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              inputMode="numeric"
              autoComplete="postal-code"
              maxLength={5}
              placeholder="97000"
              className="bg-bg-base tabular-nums"
              aria-label="Código postal"
              aria-invalid={Boolean(errors.postalCode)}
            />
          </Field>
        </div>
        <Field label="Referencias" error={errors.references}>
          <Input
            value={references}
            onChange={(e) => setReferences(e.target.value)}
            placeholder="Ej. Portón negro, junto a la farmacia"
            className="bg-bg-base"
            aria-label="Referencias"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Link de Google Maps"
            error={errors.location}
            hint={checking ? 'Buscando el punto del link…' : undefined}
          >
            <Input
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                setLinkNote(null);
              }}
              onBlur={(e) => void normalizeLink(e.target.value)}
              inputMode="url"
              placeholder="https://maps.app.goo.gl/… o 20.5883, -100.3899"
              className="bg-bg-base"
              aria-label="Link de Google Maps"
              aria-invalid={Boolean(errors.location)}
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
          <Field label="Zona" error={errors.zoneId}>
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
        {!address?.isDefault && (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={switchId} className="text-text-secondary text-sm font-normal">
              Usarla como principal (se llena sola en cada entrega)
            </Label>
            <Switch id={switchId} checked={isDefault} onCheckedChange={setIsDefault} />
          </div>
        )}
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
