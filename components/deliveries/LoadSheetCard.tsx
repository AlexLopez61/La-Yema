'use client';

/**
 * Hoja de carga: lo que hay que subir a la camioneta, por presentación, con
 * las piezas equivalentes. Con `checklistKey` cada renglón se palomea al
 * subirlo (se recuerda en este navegador) y avisa cuando está todo.
 */

import * as React from 'react';
import { Check, Printer } from 'lucide-react';

import { DETAIL_CARD_CLASS } from '@/components/shared/DetailCard';
import { Button } from '@/components/ui/button';
import { formatQty, loadSheet, type DeliveryStop } from '@/lib/deliveries/model';
import { formatNumber } from '@/lib/i18n/formatters';
import { unitLabel } from '@/lib/products/model';
import { cn } from '@/lib/utils';

const STORAGE_EVENT = 'la-yema:carga';

function readRaw(key: string | undefined): string | null {
  if (!key) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parseChecked(raw: string | null): string[] {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(STORAGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(STORAGE_EVENT, onChange);
  };
}

export function LoadSheetCard({
  stops,
  title,
  subtitle,
  checklistKey,
  onCompleteChange,
  bare = false,
  printable = true,
  className,
}: {
  stops: DeliveryStop[];
  title: string;
  subtitle?: React.ReactNode;
  /** Activa la checklist (clave de localStorage por ruta y día). */
  checklistKey?: string;
  onCompleteChange?: (complete: boolean, checked: number, total: number) => void;
  /** Sin card propia: cuando ya vive dentro de otra (panel de la ruta). */
  bare?: boolean;
  /** «Imprimir» es de la oficina; en el celular del repartidor no se ofrece. */
  printable?: boolean;
  className?: string;
}) {
  const items = loadSheet(stops);
  // Lo palomeado vive en este navegador; en el servidor (y sin almacenamiento) empieza vacío.
  const stored = React.useSyncExternalStore(
    subscribe,
    () => readRaw(checklistKey),
    () => null,
  );
  const [local, setLocal] = React.useState<string[] | null>(null);
  const checked = React.useMemo(() => local ?? parseChecked(stored), [local, stored]);

  const done = items.filter((i) => checked.includes(i.key)).length;
  React.useEffect(() => {
    onCompleteChange?.(items.length > 0 && done === items.length, done, items.length);
  }, [done, items.length, onCompleteChange]);

  function toggle(key: string) {
    if (!checklistKey) return;
    const next = checked.includes(key) ? checked.filter((k) => k !== key) : [...checked, key];
    setLocal(next);
    try {
      window.localStorage.setItem(checklistKey, JSON.stringify(next));
      window.dispatchEvent(new Event(STORAGE_EVENT));
    } catch {
      /* sin almacenamiento: la palomita dura lo que dure la página */
    }
  }

  return (
    <section className={cn(!bare && DETAIL_CARD_CLASS, 'p-4 sm:p-5', className)} aria-label={title}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-text-primary text-sm font-semibold">{title}</h2>
          {subtitle && <p className="text-text-tertiary mt-0.5 text-xs tabular-nums">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 print:hidden">
          {checklistKey && items.length > 0 && (
            <span
              className={cn(
                'text-xs font-semibold tabular-nums',
                done === items.length ? 'text-success-text' : 'text-text-secondary',
              )}
            >
              {done === items.length ? 'Todo arriba' : `${done} de ${items.length} arriba`}
            </span>
          )}
          {printable && items.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="size-3.5" strokeWidth={1.5} />
              Imprimir
            </Button>
          )}
        </div>
      </div>
      {items.length === 0 ? (
        <p className="text-text-tertiary mt-3 text-sm">Nada por subir a la camioneta.</p>
      ) : (
        <ul className="divide-border-subtle mt-3 divide-y">
          {items.map((item) => {
            const isChecked = checked.includes(item.key);
            const body = (
              <>
                {checklistKey && (
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded-md border transition-colors duration-150',
                      isChecked
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border-default bg-bg-base',
                    )}
                  >
                    {isChecked && <Check className="size-4" strokeWidth={2.5} />}
                  </span>
                )}
                <span
                  className={cn(
                    'min-w-0 flex-1 text-sm',
                    isChecked ? 'text-text-tertiary line-through' : 'text-text-primary',
                  )}
                >
                  {item.productName} · {item.presentationName}
                </span>
                <span className="text-right tabular-nums">
                  <span className="text-text-primary block text-sm font-semibold">
                    {formatQty(item.qty)}
                  </span>
                  <span className="text-text-tertiary block text-xs">
                    {formatNumber(item.pieces)} {unitLabel(item.baseUnit, item.pieces)}
                  </span>
                </span>
              </>
            );
            return (
              <li key={item.key}>
                {checklistKey ? (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    onClick={() => toggle(item.key)}
                    className="hover:bg-row-hover focus-visible:shadow-focus -mx-2 flex min-h-14 w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-md px-2 py-2.5 text-left transition-colors duration-150 outline-none"
                  >
                    {body}
                  </button>
                ) : (
                  <div className="flex items-center gap-3 py-2">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
