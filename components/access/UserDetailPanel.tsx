'use client';

/**
 * M3 · Ficha de usuario en panel: hero con su foto de perfil (o iniciales),
 * nombre, correo y badges; rejilla de `PanelField`; pie de auditoría. La
 * primaria «Editar | ⌄» (con Restablecer contraseña y Desactivar / Reactivar
 * detrás del chevron) solo se renderiza si el usuario es gestionable (nivel
 * inferior y no es uno mismo); en la propia cuenta la primaria es «Cambiar
 * foto», lo único que cada quien cambia de sí mismo.
 */

import * as React from 'react';
import { Camera, KeyRound, Pencil, UserRoundCheck, UserRoundX } from 'lucide-react';

import { ProfilePhotoModal } from '@/components/access/ProfilePhotoModal';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
  PanelSubCard,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { Badge } from '@/components/ui/badge';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import type { UserRow } from '@/lib/access/queries';
import { formatDate } from '@/lib/i18n/formatters';

export function UserDetailPanel({
  user,
  warehouseName,
  manageable,
  isSelf,
  canManageAccounts,
  busy,
  onClose,
  onEdit,
  onResetPassword,
  onDeactivate,
  onReactivate,
}: {
  user: UserRow;
  /** Nombre del almacén por defecto (null = sin asignar). */
  warehouseName: string | null;
  manageable: boolean;
  isSelf: boolean;
  canManageAccounts: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onResetPassword: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
}) {
  const headingId = React.useId();
  const [photoOpen, setPhotoOpen] = React.useState(false);

  const menu: React.ReactNode[] = [];
  if (manageable && canManageAccounts) {
    menu.push(
      <DropdownMenuItem key="reset" onSelect={onResetPassword}>
        <KeyRound />
        Restablecer contraseña
      </DropdownMenuItem>,
    );
  }
  if (manageable) {
    if (menu.length > 0) menu.push(<DropdownMenuSeparator key="sep" />);
    menu.push(
      user.isActive ? (
        <DropdownMenuItem key="deactivate" variant="destructive" onSelect={onDeactivate}>
          <UserRoundX />
          Desactivar
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem key="reactivate" onSelect={onReactivate} disabled={busy}>
          <UserRoundCheck />
          Reactivar
        </DropdownMenuItem>
      ),
    );
  }

  return (
    <DetailPanelFrame
      headingId={headingId}
      onClose={onClose}
      actions={
        manageable ? (
          <SplitActionButton
            primary={
              <button type="button" className={SPLIT_ACTION_CLASS} onClick={onEdit}>
                <Pencil className="size-3.5" strokeWidth={1.5} />
                Editar
              </button>
            }
            menu={menu}
          />
        ) : isSelf ? (
          <SplitActionButton
            primary={
              <button
                type="button"
                className={SPLIT_ACTION_CLASS}
                onClick={() => setPhotoOpen(true)}
              >
                <Camera className="size-3.5" strokeWidth={1.5} />
                Cambiar foto
              </button>
            }
          />
        ) : null
      }
    >
      <PanelHero>
        <PanelHeroHead
          headingId={headingId}
          lead={<UserAvatar user={user} size={40} />}
          title={user.fullName}
          subtitle={user.email}
          badges={
            <>
              <Badge tone="neutral">{user.roleName}</Badge>
              <Badge tone={user.isActive ? 'success' : 'danger'}>
                {user.isActive ? 'Activo' : 'Inactivo'}
              </Badge>
            </>
          }
        />
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 @3xl/detail:grid-cols-3">
          <PanelField label="Correo">
            <span className="break-all">{user.email}</span>
          </PanelField>
          <PanelField label="Rol">{user.roleName}</PanelField>
          <PanelField label="Nivel">
            <span className="tabular-nums">{user.roleLevel}</span>
          </PanelField>
          <PanelField label="Almacén por defecto">
            {warehouseName ?? <span className="text-text-tertiary">Sin asignar</span>}
          </PanelField>
        </dl>
        <PanelFoot>
          <span>Alta el</span>
          <span className="text-text-secondary tabular-nums">{formatDate(user.createdAt)}</span>
        </PanelFoot>
      </PanelHero>

      {!manageable && (
        <PanelSubCard title="Gestión">
          <p className="text-text-secondary text-sm">
            {isSelf
              ? 'Es tu propia cuenta: tu foto la cambias tú; el nombre, el rol y el almacén los cambia alguien de nivel superior.'
              : 'Este usuario tiene un rol de tu mismo nivel o superior; solo puedes gestionar usuarios de nivel inferior.'}
          </p>
        </PanelSubCard>
      )}

      {isSelf && <ProfilePhotoModal user={photoOpen ? user : null} onOpenChange={setPhotoOpen} />}
    </DetailPanelFrame>
  );
}
