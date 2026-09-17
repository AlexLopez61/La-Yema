'use client';

/**
 * M8 · Alta y edición de un rol (nombre y nivel). Los permisos se editan en la
 * matriz de la página; al crear, el rol nace sin permisos y queda seleccionado.
 */

import * as React from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import type { RoleRow } from '@/lib/access/queries';
import { saveRoleAction } from '@/lib/access/roles.actions';

const FORM_ID = 'role-form';

export function RoleFormModal({
  open,
  role,
  minLevel,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = alta. */
  role: RoleRow | null;
  /** Nivel mínimo permitido (el del usuario actual + 1). */
  minLevel: number;
  onOpenChange: (open: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [pending, setPending] = React.useState(false);
  const isEdit = role !== null;

  return (
    <NajaModal
      open={open}
      onOpenChange={(o) => {
        if (!pending) onOpenChange(o);
      }}
      size="sm"
      headerAlign="center"
      footerMuted
      icon={ShieldCheck}
      title={isEdit ? 'Editar rol' : 'Nuevo rol'}
      description="El nivel define la jerarquía: 1 es el más alto. Solo puedes crear roles por debajo del tuyo."
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear rol'}
          </Button>
        </>
      }
    >
      {open && (
        <RoleForm
          key={role?.id ?? 'new'}
          role={role}
          minLevel={minLevel}
          onPending={setPending}
          onSaved={(id) => {
            onSaved(id);
            onOpenChange(false);
          }}
        />
      )}
    </NajaModal>
  );
}

function RoleForm({
  role,
  minLevel,
  onPending,
  onSaved,
}: {
  role: RoleRow | null;
  minLevel: number;
  onPending: (p: boolean) => void;
  onSaved: (id: string) => void;
}) {
  const [name, setName] = React.useState(role?.name ?? '');
  const [level, setLevel] = React.useState(role ? String(role.level) : String(minLevel));
  const [touched, setTouched] = React.useState(false);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [serverErrors, setServerErrors] = React.useState<Record<string, string>>({});

  const levelNumber = Number(level);
  const nameError =
    name.trim().length < 2 ? 'Escribe un nombre de al menos 2 caracteres' : serverErrors.name;
  const levelError = !Number.isInteger(levelNumber)
    ? 'Escribe un número entero'
    : levelNumber < minLevel
      ? `El nivel debe ser ${minLevel} o mayor`
      : levelNumber > 999
        ? 'El nivel máximo es 999'
        : serverErrors.level;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setServerErrors({});
    if (nameError || levelError) return;
    onPending(true);
    setAlert({ status: 'success' });
    const res = await saveRoleAction({
      id: role?.id ?? null,
      name: name.trim(),
      level: levelNumber,
      permissionKeys: role?.permissionKeys ?? [],
    });
    onPending(false);
    if (!res.ok) {
      setServerErrors(res.fieldErrors ?? {});
      setAlert({ status: 'error', message: res.error, fieldErrors: res.fieldErrors });
      return;
    }
    toast.success(role ? 'Rol actualizado' : `Rol «${name.trim()}» creado`);
    onSaved(res.data.id);
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard step={1} title="Datos del rol" hint="Nombre visible y nivel jerárquico">
        <Field label="Nombre" required error={touched ? nameError : undefined}>
          <Input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setServerErrors((s) => ({ ...s, name: '' }));
            }}
            placeholder="Ej. Cajero"
            className="bg-bg-base"
            autoFocus
            aria-invalid={touched && Boolean(nameError)}
          />
        </Field>
        <Field
          label="Nivel"
          required
          hint={`Mayor o igual a ${minLevel}. Menor número = más jerarquía.`}
          error={touched ? levelError : undefined}
        >
          <Input
            type="number"
            inputMode="numeric"
            min={minLevel}
            max={999}
            step={1}
            value={level}
            onChange={(e) => {
              setLevel(e.target.value);
              setServerErrors((s) => ({ ...s, level: '' }));
            }}
            className="bg-bg-base w-32 tabular-nums"
            aria-invalid={touched && Boolean(levelError)}
          />
        </Field>
      </StepCard>
      <ActionErrorAlert state={alert} />
    </form>
  );
}
