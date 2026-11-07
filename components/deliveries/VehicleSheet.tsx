'use client';

/**
 * M6 · Alta o edición de una camioneta en drawer (`Sheet sm:max-w-xl`): foto
 * (se toma con la cámara o se elige, y se reduce en el navegador antes de
 * subirla), nombre, datos del vehículo, conductor, notas y, en edición, si
 * está activa. Todo viaja en un FormData a `saveVehicleAction` (RPC
 * `save_vehicle`); los errores del servidor caen bajo su campo o en
 * `ActionErrorAlert`.
 */

import * as React from 'react';
import { Camera, NotebookText, Truck, UserRound } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import {
  CONTROL_CLASS,
  Field,
  FormCard,
  SELECT_CLASS,
  TEXTAREA_CLASS,
} from '@/components/shared/FormPrimitives';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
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
import { fieldErrorsFromZod, INVALID_DATA_MESSAGE } from '@/lib/actionResult';
import { saveVehicleAction } from '@/lib/deliveries/actions';
import { vehicleDescription, type DriverOption, type VehicleRow } from '@/lib/deliveries/model';
import { vehicleSchema } from '@/lib/deliveries/schemas';
import { cn } from '@/lib/utils';
import { compressImage } from '@/lib/utils/image';

const FORM_ID = 'vehicle-form';

/** Radix Select no admite `value=""`: la action traduce 'none' a «sin conductor». */
const NO_DRIVER = 'none';

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
/** Las Server Actions aceptan 1 MB por petición: la foto reducida pesa ~200 KB. */
const MAX_PHOTO_BYTES = 950 * 1024;

type Values = {
  name: string;
  brand: string;
  model: string;
  year: string;
  plates: string;
  color: string;
  driverId: string;
  notes: string;
  isActive: boolean;
};

type FieldKey = Exclude<keyof Values, 'isActive'>;
type FieldErrors = Partial<Record<FieldKey | 'photo', string>>;

const FIELD_KEYS = new Set<string>([
  'name',
  'brand',
  'model',
  'year',
  'plates',
  'color',
  'driverId',
  'notes',
]);

export function VehicleSheet({
  open,
  onOpenChange,
  vehicle,
  drivers,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = alta. */
  vehicle: VehicleRow | null;
  drivers: DriverOption[];
  onSaved: () => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = vehicle !== null;
  const summary = vehicle ? vehicleDescription(vehicle) : '';

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-xl">
        <SheetHeader className="border-border-subtle border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">
            {isEdit ? 'Editar camioneta' : 'Nueva camioneta'}
          </SheetTitle>
          <SheetDescription>
            {vehicle
              ? [vehicle.name, summary].filter(Boolean).join(' · ')
              : 'Datos del vehículo y quién la maneja. Aparece en Entregas para armar su ruta.'}
          </SheetDescription>
        </SheetHeader>

        {open && (
          <VehicleForm
            key={vehicle?.id ?? 'new'}
            vehicle={vehicle}
            drivers={drivers}
            onPending={setPending}
            onSaved={() => {
              onSaved();
              onOpenChange(false);
            }}
          />
        )}

        <SheetFooter className="border-border-subtle flex-row items-center justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear camioneta'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function VehicleForm({
  vehicle,
  drivers,
  onPending,
  onSaved,
}: {
  vehicle: VehicleRow | null;
  drivers: DriverOption[];
  onPending: (pending: boolean) => void;
  onSaved: () => void;
}) {
  const isEdit = vehicle !== null;
  const formRef = React.useRef<HTMLFormElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const activeId = React.useId();

  const [values, setValues] = React.useState<Values>(() => ({
    name: vehicle?.name ?? '',
    brand: vehicle?.brand ?? '',
    model: vehicle?.model ?? '',
    year: vehicle?.year ? String(vehicle.year) : '',
    plates: vehicle?.plates ?? '',
    color: vehicle?.color ?? '',
    driverId: vehicle?.driver?.id ?? NO_DRIVER,
    notes: vehicle?.notes ?? '',
    isActive: vehicle?.isActive ?? true,
  }));
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [photo, setPhoto] = React.useState<Blob | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [compressing, setCompressing] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  // Solo se revocan las vistas previas locales (blob:); la URL firmada no.
  React.useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  // El conductor actual puede no venir en la lista (ya no está activo o su rol
  // no abre Mi ruta): se muestra para que el cambio sea visible y no se pierda.
  const driverOptions: DriverOption[] =
    vehicle?.driver && !drivers.some((d) => d.id === vehicle.driver?.id)
      ? [
          { id: vehicle.driver.id, name: vehicle.driver.name, role: '', isDriver: false },
          ...drivers,
        ]
      : drivers;
  const repartidores = driverOptions.filter((d) => d.isDriver);
  const others = driverOptions.filter((d) => !d.isDriver);
  const chosen =
    values.driverId === NO_DRIVER ? null : driverOptions.find((d) => d.id === values.driverId);

  const photoSrc = preview ?? vehicle?.photoUrl ?? null;

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((v) => ({ ...v, [key]: value }));
    if (key !== 'isActive') setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function pickPhoto(file: File) {
    setCompressing(true);
    setErrors((e) => ({ ...e, photo: undefined }));
    const blob = await compressImage(file);
    setCompressing(false);
    if (!IMAGE_TYPES.has(blob.type)) {
      setErrors((e) => ({ ...e, photo: 'La foto debe ser JPG, PNG o WebP.' }));
      return;
    }
    if (blob.size > MAX_PHOTO_BYTES) {
      setErrors((e) => ({ ...e, photo: 'La foto pesa demasiado. Intenta con otra.' }));
      return;
    }
    setPhoto(blob);
    setPreview(URL.createObjectURL(blob));
  }

  function focusFirstError() {
    requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    });
  }

  function showErrors(message: string, fieldErrors: Record<string, string> | undefined) {
    const entries = Object.entries(fieldErrors ?? {});
    const inline = entries.filter(([key]) => FIELD_KEYS.has(key));
    setErrors(Object.fromEntries(inline) as FieldErrors);
    // Un error sin campo visible (o sin campo) va a la alerta del pie.
    const orphan = entries.find(([key]) => !FIELD_KEYS.has(key));
    setAlert(
      inline.length > 0 && !orphan
        ? { status: 'success' }
        : { status: 'error', message: orphan ? orphan[1] : message },
    );
    if (inline.length > 0) focusFirstError();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || compressing) return;

    const fields: Record<string, string> = {
      name: values.name,
      brand: values.brand,
      model: values.model,
      year: values.year,
      plates: values.plates,
      color: values.color,
      driverId: values.driverId || NO_DRIVER,
      notes: values.notes,
      isActive: isEdit ? String(values.isActive) : 'true',
    };
    if (vehicle) fields.id = vehicle.id;

    const parsed = vehicleSchema.safeParse(fields);
    if (!parsed.success) {
      showErrors(INVALID_DATA_MESSAGE, fieldErrorsFromZod(parsed.error));
      return;
    }

    const formData = new FormData();
    for (const [key, value] of Object.entries(fields)) formData.set(key, value);
    if (photo) formData.set('photo', new File([photo], 'foto.jpg', { type: photo.type }));

    setSubmitting(true);
    onPending(true);
    setAlert({ status: 'success' });
    const res = await saveVehicleAction(formData);
    setSubmitting(false);
    onPending(false);

    if (!res.ok) {
      showErrors(res.error, res.fieldErrors);
      return;
    }
    toast.success(isEdit ? 'Camioneta guardada' : 'Camioneta creada');
    onSaved();
  }

  return (
    <form
      id={FORM_ID}
      ref={formRef}
      onSubmit={submit}
      className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5"
      noValidate
    >
      {/* Hero: foto y nombre */}
      <FormCard>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div className="flex shrink-0 items-center gap-4 sm:flex-col sm:items-start sm:gap-3">
            <div className="bg-bg-elevated text-text-tertiary grid size-32 shrink-0 place-items-center overflow-hidden rounded-2xl">
              {photoSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoSrc}
                  alt={values.name ? `Foto de ${values.name}` : 'Foto de la camioneta'}
                  className="size-full object-cover"
                />
              ) : (
                <Truck aria-hidden className="size-10" strokeWidth={1.5} />
              )}
            </div>
            <div className="space-y-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={compressing}
                onClick={() => fileRef.current?.click()}
              >
                <Camera className="size-3.5" strokeWidth={1.5} />
                {compressing ? 'Preparando foto…' : 'Tomar o elegir foto'}
              </Button>
              {errors.photo && (
                <p className="text-danger-text max-w-48 text-sm" role="alert">
                  {errors.photo}
                </p>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Se limpia para poder volver a elegir el mismo archivo.
                e.target.value = '';
                if (file) void pickPhoto(file);
              }}
            />
          </div>

          <div className="min-w-0 flex-1">
            <Field label="Nombre" required error={errors.name}>
              <Input
                value={values.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="Camioneta 1"
                maxLength={60}
                className={cn(CONTROL_CLASS, 'bg-bg-base')}
                aria-invalid={Boolean(errors.name)}
                autoFocus={!isEdit}
              />
            </Field>
          </div>
        </div>
      </FormCard>

      <FormCard icon={Truck} title="Vehículo">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Marca" error={errors.brand}>
            <Input
              value={values.brand}
              onChange={(e) => set('brand', e.target.value)}
              placeholder="Ej. Nissan"
              maxLength={40}
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
              aria-invalid={Boolean(errors.brand)}
            />
          </Field>
          <Field label="Modelo" error={errors.model}>
            <Input
              value={values.model}
              onChange={(e) => set('model', e.target.value)}
              placeholder="Ej. NP300"
              maxLength={40}
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
              aria-invalid={Boolean(errors.model)}
            />
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Año" error={errors.year}>
            <Input
              value={values.year}
              onChange={(e) => set('year', e.target.value.replace(/\D/g, '').slice(0, 4))}
              inputMode="numeric"
              placeholder="Ej. 2021"
              maxLength={4}
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.year)}
            />
          </Field>
          <Field label="Placas" error={errors.plates}>
            <Input
              value={values.plates}
              onChange={(e) => set('plates', e.target.value.toUpperCase())}
              placeholder="Ej. YUC-12-34"
              maxLength={15}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className={cn(CONTROL_CLASS, 'bg-bg-base tabular-nums')}
              aria-invalid={Boolean(errors.plates)}
            />
          </Field>
          <Field label="Color" error={errors.color}>
            <Input
              value={values.color}
              onChange={(e) => set('color', e.target.value)}
              placeholder="Ej. Blanca"
              maxLength={30}
              className={cn(CONTROL_CLASS, 'bg-bg-base')}
              aria-invalid={Boolean(errors.color)}
            />
          </Field>
        </div>
      </FormCard>

      <FormCard
        icon={UserRound}
        title="Conductor"
        hint="El repartidor que la maneja: solo él ve sus entregas en Entregas › Mi ruta. Cada conductor maneja una sola camioneta."
      >
        <Field label="Conductor" error={errors.driverId}>
          <Select value={values.driverId} onValueChange={(v) => set('driverId', v)}>
            <SelectTrigger
              className={cn(SELECT_CLASS, 'bg-bg-base')}
              aria-label="Conductor"
              aria-invalid={Boolean(errors.driverId)}
            >
              <SelectValue placeholder="Sin conductor" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_DRIVER} textValue="Sin conductor">
                Sin conductor
              </SelectItem>
              {repartidores.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Repartidores</SelectLabel>
                  {repartidores.map((d) => (
                    <SelectItem key={d.id} value={d.id} textValue={d.name}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {others.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Otros con acceso a Mi ruta</SelectLabel>
                  {others.map((d) => {
                    const label = d.role ? `${d.name} · ${d.role}` : d.name;
                    return (
                      <SelectItem key={d.id} value={d.id} textValue={label}>
                        {label}
                      </SelectItem>
                    );
                  })}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </Field>
        {chosen && !chosen.isDriver && (
          <p className="text-warning-text text-xs" role="status">
            {chosen.name} no es repartidor: ningún repartidor verá las entregas de esta camioneta en
            Mi ruta.
          </p>
        )}
        {values.driverId === NO_DRIVER && (
          <p className="text-muted-foreground text-xs">
            Sin conductor, nadie ve sus entregas en Mi ruta.
          </p>
        )}
      </FormCard>

      <FormCard
        icon={NotebookText}
        title="Notas"
        hint="Opcional: seguro, servicio, detalles de la caja…"
      >
        <div className="space-y-2.5">
          <Textarea
            value={values.notes}
            onChange={(e) => set('notes', e.target.value)}
            placeholder="Ej. Servicio cada 10,000 km"
            maxLength={300}
            aria-label="Notas"
            className={cn(TEXTAREA_CLASS, 'bg-bg-base min-h-20')}
            aria-invalid={Boolean(errors.notes)}
          />
          {errors.notes && (
            <p className="text-danger-text text-sm" role="alert">
              {errors.notes}
            </p>
          )}
        </div>
      </FormCard>

      {isEdit && (
        <FormCard>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Label htmlFor={activeId} className="text-text-primary text-base font-semibold">
                Camioneta activa
              </Label>
              <p className="text-text-tertiary mt-0.5 text-sm">
                Una camioneta inactiva no aparece para nuevas entregas.
              </p>
            </div>
            <Switch
              id={activeId}
              checked={values.isActive}
              onCheckedChange={(checked) => set('isActive', checked)}
            />
          </div>
        </FormCard>
      )}

      <ActionErrorAlert state={alert} />
    </form>
  );
}
