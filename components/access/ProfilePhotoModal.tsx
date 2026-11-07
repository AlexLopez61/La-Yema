'use client';

/**
 * M8 · Foto de perfil. La propia la cambia cualquier usuario desde su menú o
 * desde su ficha en Usuarios (los demás datos de su cuenta los cambia alguien
 * de nivel superior). La vista previa es circular, como se verá el avatar; la
 * foto se recorta en cuadrado al centro y se reduce en el navegador.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Camera, UserRound } from 'lucide-react';
import { toast } from 'sonner';

import { useUserPhoto } from '@/components/providers/UserPhotosProvider';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { ImageField, useImageField } from '@/components/shared/ImageField';
import { StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';
import { setUserPhotoAction } from '@/lib/access/users.actions';

const FORM_ID = 'profile-photo-form';

/** Cuadrada (el avatar es un círculo) y chica: el avatar más grande mide 40 px. */
export const PROFILE_PHOTO_OPTIONS = { square: true, maxSide: 512 } as const;

export function ProfilePhotoModal({
  user,
  onOpenChange,
}: {
  /** La cuenta propia; null = cerrado. */
  user: { id: string; fullName: string } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [busy, setBusy] = React.useState(false);

  return (
    <NajaModal
      open={user !== null}
      onOpenChange={(o) => {
        if (!busy) onOpenChange(o);
      }}
      dismissable={!busy}
      size="md"
      headerAlign="center"
      footerMuted
      icon={Camera}
      title="Tu foto de perfil"
      description="Se ve en el menú, en Usuarios, en la actividad y en lo que registras."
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
            {busy ? 'Guardando…' : 'Guardar foto'}
          </Button>
        </>
      }
    >
      {user && (
        <ProfilePhotoForm
          key={user.id}
          user={user}
          onBusy={setBusy}
          onSaved={() => onOpenChange(false)}
        />
      )}
    </NajaModal>
  );
}

function ProfilePhotoForm({
  user,
  onBusy,
  onSaved,
}: {
  user: { id: string; fullName: string };
  onBusy: (busy: boolean) => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const image = useImageField(useUserPhoto(user.id) ?? null, PROFILE_PHOTO_OPTIONS);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const submitting = React.useRef(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (submitting.current || image.compressing) return;
    // Sin foto nueva ni «Quitar» no hay nada que guardar.
    if (!image.file && !image.removed) {
      onSaved();
      return;
    }

    submitting.current = true;
    onBusy(true);
    setAlert({ status: 'success' });
    const formData = new FormData();
    formData.set('userId', user.id);
    image.appendTo(formData);
    const res = await setUserPhotoAction(formData);
    submitting.current = false;
    onBusy(false);
    if (!res.ok) {
      setAlert({ status: 'error', message: res.error });
      return;
    }
    toast.success(image.file ? 'Foto guardada' : 'Foto quitada');
    // El menú y las vistas la reciben del layout.
    router.refresh();
    onSaved();
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard title="Foto" hint="JPG, PNG o WebP. Se recorta en cuadrado, al centro.">
        <ImageField
          field={image}
          icon={UserRound}
          alt={`Foto de ${user.fullName}`}
          label={user.fullName}
          hint="Sin foto se ven tus iniciales."
          round
        />
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
