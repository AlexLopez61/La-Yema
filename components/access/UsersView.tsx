'use client';

/**
 * Configuración › Usuarios · M2 lista + ficha en panel (`?ver=`) y alta/edición
 * en drawer M6. El encabezado de la tabla es el `TableToolbar` compartido (sin
 * título, porque el `PageHeader` ya lo dice): buscador con F, rol en el popover
 * y vista Activos · Inactivos · Todos. Solo se ofrecen acciones sobre usuarios
 * de nivel inferior al propio; el servidor y SQL lo vuelven a verificar.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, SearchX, UserRound } from 'lucide-react';
import { toast } from 'sonner';

import { UserDetailPanel } from '@/components/access/UserDetailPanel';
import { UserFormSheet } from '@/components/access/UserFormSheet';
import { ResetPasswordModal } from '@/components/access/ResetPasswordModal';
import { DeactivateUserModal } from '@/components/access/DeactivateUserModal';
import { EmptyState } from '@/components/patterns/EmptyState';
import { PageContainer } from '@/components/patterns/PageContainer';
import { PageHeader } from '@/components/patterns/PageHeader';
import {
  HybridSplit,
  TABLE_HEAD_CLASS,
  TableFooter,
  tableRowClass,
} from '@/components/shared/DetailPanel';
import { FilterSelect, type FilterOption } from '@/components/shared/FilterSelect';
import { SelectedStripe } from '@/components/shared/SelectedStripe';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Button } from '@/components/ui/button';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import type { UserRow } from '@/lib/access/queries';
import { setUserActiveAction } from '@/lib/access/users.actions';
import type { WarehouseRow } from '@/lib/inventory/model';
import { cn } from '@/lib/utils';

export type RoleOption = { id: string; name: string; level: number; isSystem: boolean };

type Vista = 'activos' | 'inactivos' | 'todos';
const VISTAS: Vista[] = ['activos', 'inactivos', 'todos'];

const GRID_FULL =
  'grid-cols-[minmax(0,1fr)_112px] lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_112px]';
const GRID_COMPACT = 'grid-cols-[minmax(0,1fr)_112px]';

export function StatusDot({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs',
        active ? 'text-success-text' : 'text-text-tertiary',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          active ? 'bg-success-dot' : 'bg-text-tertiary',
        )}
      />
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}

export function UsersView({
  users,
  roles,
  warehouses,
  me,
  canManageAccounts,
}: {
  users: UserRow[];
  roles: RoleOption[];
  warehouses: WarehouseRow[];
  me: { id: string; roleLevel: number };
  /** Hay service_role en el servidor: se pueden crear cuentas y restablecer contraseñas. */
  canManageAccounts: boolean;
}) {
  const router = useRouter();
  const [ver, setVer] = useShallowSearchParam('ver');
  const [vistaParam, setVistaParam] = useShallowSearchParam('vista');
  const [rol, setRol] = useShallowSearchParam('rol');
  const [q, setQ] = useShallowSearchParam('q');
  const vista: Vista = VISTAS.includes(vistaParam as Vista) ? (vistaParam as Vista) : 'activos';
  const query = q ?? '';

  const [sheet, setSheet] = React.useState<{ open: boolean; user: UserRow | null }>({
    open: false,
    user: null,
  });
  const [resetTarget, setResetTarget] = React.useState<UserRow | null>(null);
  const [deactivateTarget, setDeactivateTarget] = React.useState<UserRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  // Roles que este usuario puede asignar: solo de nivel inferior al suyo.
  const assignableRoles = React.useMemo(
    () => roles.filter((r) => r.level > me.roleLevel),
    [roles, me.roleLevel],
  );
  const canCreate = canManageAccounts && assignableRoles.length > 0;

  const canManage = React.useCallback(
    (u: UserRow) => u.id !== me.id && u.roleLevel > me.roleLevel,
    [me.id, me.roleLevel],
  );

  const needle = query.trim().toLowerCase();
  const base = users.filter((u) => {
    if (rol && u.roleId !== rol) return false;
    if (needle && !`${u.fullName} ${u.email}`.toLowerCase().includes(needle)) return false;
    return true;
  });
  const counts = {
    activos: base.filter((u) => u.isActive).length,
    inactivos: base.filter((u) => !u.isActive).length,
    todos: base.length,
  };
  const filtered = base.filter((u) =>
    vista === 'todos' ? true : u.isActive === (vista === 'activos'),
  );

  const selected = ver ? users.find((u) => u.id === ver) : undefined;
  const open = selected !== undefined;
  const hasFilters = Boolean(needle || rol || vista !== 'activos');

  const vistaOptions: SegmentedOption<Vista>[] = [
    { value: 'activos', label: `Activos · ${counts.activos}` },
    { value: 'inactivos', label: `Inactivos · ${counts.inactivos}` },
    { value: 'todos', label: `Todos · ${counts.todos}` },
  ];
  const roleOptions: FilterOption[] = roles.map((r) => ({ value: r.id, label: r.name }));

  const applied = [
    {
      key: 'rol',
      label: 'Rol',
      text: roleOptions.find((o) => o.value === rol)?.label,
      clear: () => setRol(null),
    },
  ];

  function clearFilters() {
    setQ(null, { replace: true, clear: ['rol', 'vista'] });
  }

  async function setActive(user: UserRow, active: boolean) {
    setBusyId(user.id);
    const res = await setUserActiveAction(user.id, active);
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(active ? `${user.fullName} reactivado` : `${user.fullName} desactivado`);
    router.refresh();
    return true;
  }

  const grid = open ? GRID_COMPACT : GRID_FULL;
  const secondary = open ? 'hidden' : 'hidden lg:block';

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[{ label: 'Configuración', href: '/configuracion' }, { label: 'Usuarios' }]}
        title="Usuarios"
        description="Cuentas de acceso y el rol de cada persona. Solo puedes gestionar usuarios de nivel inferior al tuyo."
      />

      {/* Lista + ficha (M2) */}
      <HybridSplit
        onClose={() => setVer(null)}
        open={open}
        panelKey={selected?.id ?? null}
        list={
          <>
            <TableToolbar
              action={
                canCreate ? (
                  <Button size="sm" onClick={() => setSheet({ open: true, user: null })}>
                    <Plus className="size-3.5" strokeWidth={1.5} />
                    Nuevo usuario
                  </Button>
                ) : undefined
              }
              search={{
                value: query,
                onChange: (v) => setQ(v, { replace: true }),
                placeholder: 'Buscar por nombre o correo…',
                ariaLabel: 'Buscar usuarios',
              }}
              filtersTitle="Filtros de usuarios"
              filters={
                <FilterSelect
                  label="Rol"
                  allLabel="Todos"
                  options={roleOptions}
                  value={rol ?? undefined}
                  onChange={(v) => setRol(v ?? null)}
                />
              }
              applied={applied}
              views={
                <SegmentedControl
                  variant="glass"
                  className="w-max"
                  aria-label="Vista"
                  options={vistaOptions}
                  value={vista}
                  onChange={(v) => setVistaParam(v === 'activos' ? null : v)}
                />
              }
            />

            <div className={cn(TABLE_HEAD_CLASS, grid)}>
              <span className="h-5 leading-5">Usuario</span>
              <span className={cn('h-5 leading-5', secondary)}>Rol</span>
              <span className="h-5 leading-5">Estado</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                className="min-h-[320px]"
                icon={
                  hasFilters ? (
                    <SearchX size={24} strokeWidth={1.5} />
                  ) : (
                    <UserRound size={24} strokeWidth={1.5} />
                  )
                }
                title={hasFilters ? 'Sin usuarios con esos filtros' : 'Todavía no hay usuarios'}
                description={
                  hasFilters
                    ? 'Prueba con otra búsqueda o limpia los filtros.'
                    : 'Crea la primera cuenta para tu equipo.'
                }
                action={
                  hasFilters ? (
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Limpiar filtros
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              filtered.map((u, i) => {
                const isSelected = u.id === selected?.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setVer(u.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={cn('w-full', tableRowClass(isSelected, i % 2 === 1), grid)}
                  >
                    {isSelected && <SelectedStripe />}
                    <span className="flex h-10 min-w-0 items-center gap-3">
                      <UserAvatar user={u} size={32} />
                      <span className="min-w-0">
                        <span className="text-text-primary block truncate text-sm font-semibold">
                          {u.fullName}
                          {u.id === me.id && (
                            <span className="text-text-tertiary ml-1.5 text-xs font-normal">
                              (tú)
                            </span>
                          )}
                        </span>
                        <span className="text-text-tertiary block truncate text-xs">
                          {u.email}
                          <span className="lg:hidden"> · {u.roleName}</span>
                        </span>
                      </span>
                    </span>
                    <span className={cn('text-text-secondary truncate text-sm', secondary)}>
                      {u.roleName}
                      <span className="text-text-tertiary ml-1.5 text-xs tabular-nums">
                        nivel {u.roleLevel}
                      </span>
                    </span>
                    <span>
                      <StatusDot active={u.isActive} />
                    </span>
                  </button>
                );
              })
            )}

            <TableFooter>
              <span>
                {filtered.length} {filtered.length === 1 ? 'usuario' : 'usuarios'}
              </span>
              <span>{counts.activos} activos</span>
            </TableFooter>
          </>
        }
        panel={
          selected ? (
            <UserDetailPanel
              user={selected}
              warehouseName={
                warehouses.find((w) => w.id === selected.defaultWarehouseId)?.name ?? null
              }
              manageable={canManage(selected)}
              isSelf={selected.id === me.id}
              canManageAccounts={canManageAccounts}
              busy={busyId === selected.id}
              onClose={() => setVer(null)}
              onEdit={() => setSheet({ open: true, user: selected })}
              onResetPassword={() => setResetTarget(selected)}
              onDeactivate={() => setDeactivateTarget(selected)}
              onReactivate={() => void setActive(selected, true)}
            />
          ) : null
        }
      />

      <UserFormSheet
        open={sheet.open}
        user={sheet.user}
        roles={assignableRoles}
        warehouses={warehouses.filter((w) => w.isActive || w.id === sheet.user?.defaultWarehouseId)}
        onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
        onSaved={(id) => {
          router.refresh();
          setVer(id);
        }}
      />

      <ResetPasswordModal
        user={resetTarget}
        onOpenChange={(o) => {
          if (!o) setResetTarget(null);
        }}
      />

      <DeactivateUserModal
        user={deactivateTarget}
        busy={deactivateTarget !== null && busyId === deactivateTarget.id}
        onOpenChange={(o) => {
          if (!o) setDeactivateTarget(null);
        }}
        onConfirm={async () => {
          if (!deactivateTarget) return;
          const done = await setActive(deactivateTarget, false);
          if (done) setDeactivateTarget(null);
        }}
      />
    </PageContainer>
  );
}
