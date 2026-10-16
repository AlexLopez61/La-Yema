'use client';

/**
 * Configuración › Entregas (M10): qué pide la prueba de entrega cuando el
 * conductor marca un pedido como entregado. Una `SettingsCard` con dos
 * switches; «Guardar cambios» solo aparece cuando algo cambió.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { SettingsCard } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { saveDeliverySettingsAction } from '@/lib/deliveries/actions';
import type { DeliverySettings } from '@/lib/deliveries/model';

export function DeliverySettingsForm({ settings }: { settings: DeliverySettings }) {
  const router = useRouter();
  const [signatureRequired, setSignatureRequired] = React.useState(settings.signatureRequired);
  const [photoRequired, setPhotoRequired] = React.useState(settings.photoRequired);
  const [pending, setPending] = React.useState(false);

  const dirty =
    signatureRequired !== settings.signatureRequired || photoRequired !== settings.photoRequired;

  async function save() {
    setPending(true);
    const res = await saveDeliverySettingsAction({ photoRequired, signatureRequired });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('Reglas de entrega guardadas');
    router.refresh();
  }

  return (
    <SettingsCard
      title="Prueba de entrega"
      description="Lo que el conductor debe capturar en su celular al entregar."
      footer="Aplica a las entregas que se marquen desde ahora."
      footerAction={
        dirty ? (
          <Button size="sm" onClick={() => void save()} disabled={pending}>
            {pending ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        ) : (
          <span className="text-text-tertiary text-sm">Sin cambios</span>
        )
      }
    >
      <div className="divide-border-subtle divide-y">
        <RuleRow
          label="Firma de quien recibe"
          hint="El cliente firma en el celular del conductor y la firma sale en el comprobante de entrega."
          checked={signatureRequired}
          onCheckedChange={setSignatureRequired}
        />
        <RuleRow
          label="Foto de la entrega"
          hint="Foto del producto entregado o del lugar."
          checked={photoRequired}
          onCheckedChange={setPhotoRequired}
        />
      </div>
    </SettingsCard>
  );
}

function RuleRow({
  label,
  hint,
  checked,
  onCheckedChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = React.useId();
  return (
    <div className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-text-primary text-sm font-semibold">
          {label}
        </Label>
        <p className="text-text-tertiary mt-0.5 text-sm">{hint}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-text-secondary w-20 text-right text-sm">
          {checked ? 'Obligatoria' : 'Opcional'}
        </span>
        <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
      </div>
    </div>
  );
}
