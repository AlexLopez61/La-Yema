'use client';

/**
 * Configuración › Roles y permisos · M10: `PageHeader` con migaja y dos
 * `SettingsCard` apiladas: la tabla de roles (alta en M8 desde el footer) y
 * la matriz de permisos del rol elegido (`?rol=`), con «Guardar cambios» como
 * única primaria de la pantalla.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, Pencil, Plus, ShieldCheck, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';

import { PermissionMatrix } from '@/components/access/PermissionMatrix';
import { RoleFormModal } from '@/components/access/RoleFormModal';
import { PageContainer } from '@/components/patterns/PageContainer';
import { PageHeader } from '@/components/patterns/PageHeader';
import { SettingsCard } from '@/components/shared/SettingsCard';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { PermissionRow, RoleRow } from '@/lib/access/queries';
import { saveRoleAction, setRoleActiveAction } from '@/lib/access/roles.actions';
import { cn } from '@/lib/utils';

const HEAD_CLASS = 'text-text-tertiary h-9 text-xs font-normal';

export function RolesView({
  roles,
  permissions,
  me,
}: {
  roles: RoleRow[];
  permissions: PermissionRow[];
  me: { roleLevel: number; permissions: readonly string[] };
}) {
  const router = useRouter();
  const [rolParam, setRolParam] = useShallowSearchParam('rol');
  const grantable = React.useMemo(() => new Set(me.permissions), [me.permissions]);

  const canEditPermissions = React.useCallback(
    (r: RoleRow) => r.level > me.roleLevel,
    [me.roleLevel],
  );
  const canEditMeta = React.useCallback(
    (r: RoleRow) => canEditPermissions(r) && !r.isSystem,
    [canEditPermissions],
  );

  const selected =
    roles.find((r) => r.id === rolParam) ?? roles.find(canEditPermissions) ?? roles[0] ?? null;

  const [modal, setModal] = React.useState<{ open: boolean; role: RoleRow | null }>({
    open: false,
    role: null,
  });
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function toggleActive(role: RoleRow) {
    setBusyId(role.id);
    const res = await setRoleActiveAction(role.id, !role.isActive);
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      role.isActive ? `Rol «${role.name}» desactivado` : `Rol «${role.name}» reactivado`,
    );
    router.refresh();
  }

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[
          { label: 'Configuración', href: '/configuracion' },
          { label: 'Roles y permisos' },
        ]}
        title="Roles y permisos"
        description="Cada rol tiene un nivel (1 es el más alto) y una matriz de permisos. Solo puedes gestionar roles de nivel inferior al tuyo y asignar permisos que tú tienes."
      />

      <div className="space-y-6">
        <SettingsCard
          title="Roles"
          description="Elige un rol para ver o editar sus permisos abajo."
          footer={`${roles.length} ${roles.length === 1 ? 'rol' : 'roles'} · los de sistema no cambian de nombre ni de nivel`}
          footerAction={
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModal({ open: true, role: null })}
            >
              <Plus className="size-3.5" strokeWidth={1.5} />
              Agregar
            </Button>
          }
        >
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(HEAD_CLASS, 'px-0')}>Rol</TableHead>
                <TableHead className={cn(HEAD_CLASS, 'text-right')}>Nivel</TableHead>
                <TableHead className={cn(HEAD_CLASS, 'hidden text-right sm:table-cell')}>
                  Usuarios
                </TableHead>
                <TableHead className={cn(HEAD_CLASS, 'hidden text-right sm:table-cell')}>
                  Permisos
                </TableHead>
                <TableHead className={cn(HEAD_CLASS, 'w-10 px-0')}>
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.map((r) => {
                const isSelected = r.id === selected?.id;
                const editableMeta = canEditMeta(r);
                return (
                  <TableRow
                    key={r.id}
                    onClick={() => setRolParam(r.id)}
                    aria-selected={isSelected}
                    className={cn(
                      'cursor-pointer',
                      isSelected && 'bg-bg-elevated hover:bg-bg-elevated',
                    )}
                  >
                    <TableCell className="h-10 px-0">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-text-primary font-semibold">{r.name}</span>
                        {r.isSystem && <Badge tone="neutral">Sistema</Badge>}
                        {!r.isActive && <Badge tone="danger">Inactivo</Badge>}
                      </span>
                    </TableCell>
                    <TableCell className="text-text-secondary h-10 text-right tabular-nums">
                      {r.level}
                    </TableCell>
                    <TableCell className="text-text-secondary hidden h-10 text-right tabular-nums sm:table-cell">
                      {r.activeUsers}
                    </TableCell>
                    <TableCell className="text-text-secondary hidden h-10 text-right tabular-nums sm:table-cell">
                      {r.permissionKeys.length}
                    </TableCell>
                    <TableCell className="h-10 px-0 text-right">
                      {editableMeta && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              aria-label={`Acciones de ${r.name}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onSelect={() => setModal({ open: true, role: r })}>
                              <Pencil />
                              Editar
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {r.isActive ? (
                              <DropdownMenuItem
                                variant="destructive"
                                disabled={busyId === r.id}
                                onSelect={() => void toggleActive(r)}
                              >
                                <ShieldOff />
                                Desactivar
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                disabled={busyId === r.id}
                                onSelect={() => void toggleActive(r)}
                              >
                                <ShieldCheck />
                                Reactivar
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </SettingsCard>

        {selected && (
          <PermissionsCard
            key={selected.id}
            role={selected}
            roles={roles}
            permissions={permissions}
            grantable={grantable}
            editable={canEditPermissions(selected)}
            onSelectRole={(id) => setRolParam(id)}
            onSaved={() => router.refresh()}
          />
        )}
      </div>

      <RoleFormModal
        open={modal.open}
        role={modal.role}
        minLevel={me.roleLevel + 1}
        onOpenChange={(o) => setModal((m) => ({ ...m, open: o }))}
        onSaved={(id) => {
          setRolParam(id);
          router.refresh();
        }}
      />
    </PageContainer>
  );
}

function PermissionsCard({
  role,
  roles,
  permissions,
  grantable,
  editable,
  onSelectRole,
  onSaved,
}: {
  role: RoleRow;
  roles: RoleRow[];
  permissions: PermissionRow[];
  grantable: ReadonlySet<string>;
  editable: boolean;
  onSelectRole: (id: string) => void;
  onSaved: () => void;
}) {
  const initial = React.useMemo(() => new Set(role.permissionKeys), [role.permissionKeys]);
  const [draft, setDraft] = React.useState<Set<string>>(initial);
  const [pending, setPending] = React.useState(false);

  const dirty = draft.size !== initial.size || [...draft].some((k) => !initial.has(k));

  async function save() {
    setPending(true);
    const res = await saveRoleAction({
      id: role.id,
      name: role.name,
      level: role.level,
      permissionKeys: [...draft],
    });
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Permisos de «${role.name}» guardados`);
    onSaved();
  }

  return (
    <SettingsCard
      title={`Permisos de ${role.name}`}
      badge={editable ? undefined : 'Solo lectura'}
      description={
        editable
          ? 'Activa lo que este rol puede hacer. Los cambios aplican a sus usuarios en su siguiente navegación.'
          : 'Este rol es de tu mismo nivel o superior: puedes consultarlo, no editarlo.'
      }
      footer={`${draft.size} de ${permissions.length} permisos${dirty ? ' · cambios sin guardar' : ''}`}
      footerAction={
        editable ? (
          <div className="flex items-center gap-2">
            {dirty && (
              <Button variant="outline" size="sm" onClick={() => setDraft(new Set(initial))}>
                Descartar
              </Button>
            )}
            <Button size="sm" onClick={() => void save()} disabled={!dirty || pending}>
              {pending ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-text-tertiary text-xs">Rol</span>
        <Select value={role.id} onValueChange={onSelectRole}>
          <SelectTrigger size="sm" className="h-8 min-w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {roles.map((r) => (
              <SelectItem key={r.id} value={r.id} textValue={r.name}>
                {r.name}
                <span className="text-text-tertiary text-xs tabular-nums">nivel {r.level}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <PermissionMatrix
        permissions={permissions}
        value={draft}
        grantable={grantable}
        readOnly={!editable}
        onChange={setDraft}
      />
    </SettingsCard>
  );
}
