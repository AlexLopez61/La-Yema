'use client';

/**
 * Matriz módulo × acción: una fila por módulo con un `Switch` por permiso.
 * - `readOnly`: el rol no es editable (nivel igual o superior al propio): se
 *   muestra el estado con punto + texto, sin controles.
 * - Permisos que el usuario actual NO tiene: no se ofrece el switch (nunca
 *   `disabled` sin contexto); se muestran con candado y su motivo.
 */

import * as React from 'react';
import { Check, Lock, Minus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { PermissionRow } from '@/lib/access/queries';
import { PERMISSION_MODULES, moduleLabel } from '@/lib/permissions';
import { cn } from '@/lib/utils';

export function groupByModule(
  permissions: PermissionRow[],
): { module: string; items: PermissionRow[] }[] {
  const order = PERMISSION_MODULES.map((m) => m.key);
  const groups = new Map<string, PermissionRow[]>();
  for (const p of permissions) {
    const list = groups.get(p.module) ?? [];
    list.push(p);
    groups.set(p.module, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a.localeCompare(b);
    })
    .map(([module, items]) => ({
      module,
      items: [...items].sort((x, y) => x.sortOrder - y.sortOrder),
    }));
}

export function PermissionMatrix({
  permissions,
  value,
  grantable,
  readOnly,
  onChange,
}: {
  permissions: PermissionRow[];
  /** Permisos activos del rol. */
  value: ReadonlySet<string>;
  /** Permisos que el usuario actual puede asignar (los suyos). */
  grantable: ReadonlySet<string>;
  readOnly: boolean;
  onChange?: (next: Set<string>) => void;
}) {
  const groups = React.useMemo(() => groupByModule(permissions), [permissions]);

  function toggle(key: string, checked: boolean) {
    if (!onChange) return;
    const next = new Set(value);
    if (checked) next.add(key);
    else next.delete(key);
    onChange(next);
  }

  function setModule(items: PermissionRow[], checked: boolean) {
    if (!onChange) return;
    const next = new Set(value);
    for (const p of items) {
      if (!grantable.has(p.key)) continue;
      if (checked) next.add(p.key);
      else next.delete(p.key);
    }
    onChange(next);
  }

  return (
    <div className="divide-border-subtle border-border-subtle divide-y border-t">
      {groups.map(({ module, items }) => {
        const grantableItems = items.filter((p) => grantable.has(p.key));
        const allOn = grantableItems.length > 0 && grantableItems.every((p) => value.has(p.key));
        const activeCount = items.filter((p) => value.has(p.key)).length;
        return (
          <div
            key={module}
            className="grid gap-x-6 gap-y-2 py-3 sm:grid-cols-[176px_minmax(0,1fr)] sm:items-start"
          >
            <div className="flex items-center justify-between gap-2 sm:block">
              <p className="text-text-primary text-sm font-semibold">{moduleLabel(module)}</p>
              <p className="text-text-tertiary text-xs tabular-nums">
                {activeCount} de {items.length}
              </p>
              {!readOnly && grantableItems.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="text-text-secondary -ml-2 mt-1 hidden sm:inline-flex"
                  onClick={() => setModule(items, !allOn)}
                >
                  {allOn ? 'Ninguno' : 'Todo el módulo'}
                </Button>
              )}
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {items.map((p) => {
                const on = value.has(p.key);
                const canGrant = grantable.has(p.key);
                if (readOnly) {
                  return (
                    <li
                      key={p.key}
                      className={cn(
                        'inline-flex items-center gap-1.5 text-sm',
                        on ? 'text-text-primary' : 'text-text-tertiary',
                      )}
                    >
                      {on ? (
                        <Check className="text-success-text size-3.5" strokeWidth={2} aria-hidden />
                      ) : (
                        <Minus className="size-3.5" strokeWidth={1.5} aria-hidden />
                      )}
                      {p.label}
                    </li>
                  );
                }
                if (!canGrant) {
                  return (
                    <li key={p.key}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            className={cn(
                              'inline-flex cursor-help items-center gap-1.5 text-sm',
                              on ? 'text-text-secondary' : 'text-text-disabled',
                            )}
                          >
                            <Lock className="size-3.5" strokeWidth={1.5} aria-hidden />
                            {p.label}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          No tienes este permiso, así que no puedes asignarlo
                          {on ? '. El rol lo conserva.' : '.'}
                        </TooltipContent>
                      </Tooltip>
                    </li>
                  );
                }
                return (
                  <li key={p.key}>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                      <Switch
                        size="sm"
                        checked={on}
                        onCheckedChange={(checked) => toggle(p.key, checked)}
                        aria-label={p.label}
                      />
                      <span className={on ? 'text-text-primary' : 'text-text-secondary'}>
                        {p.label}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
