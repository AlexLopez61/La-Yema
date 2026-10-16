'use client';

/**
 * M7 · Ajustar precios de un producto en página enfocada: topbar sticky
 * (← Volver · título · [Cancelar] [Aplicar]) y `SettingsCard`s apiladas.
 * Desviación del molde, igual que Nueva compra: sin tiles de pasos, porque se
 * revisa de una pasada.
 *
 *   Producto · Costo (anterior → nuevo por presentación; si una compra o la
 *   edición del producto ya lo cambió, llega precargado) · Cómo se mueven
 *   (misma ganancia en pesos o mismo margen %, redondeo al peso) · A quién
 *   (precio de lista y cada cliente con precio propio, con casilla, precio
 *   nuevo editable y ganancia; filtro por tipo de cliente).
 *
 * Los que no se marcan conservan su precio. Aplicar manda todo junto a
 * `adjust_prices`, que además da por trasladados los cambios de costo de las
 * presentaciones revisadas. Cambiar el costo o la lista pide `productos.editar`.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Scale } from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { FilterSelect } from '@/components/shared/FilterSelect';
import { Field, SettingsCard } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { formatCurrency, formatDate, formatNumber } from '@/lib/i18n/formatters';
import { adjustPricesAction } from '@/lib/pricing/actions';
import {
  ADJUST_MODE_LABEL,
  adjustedPrice,
  COST_SOURCE_LABEL,
  profitOf,
  type AdjustMode,
  type PendingCostChange,
} from '@/lib/pricing/model';
import type { AdjustmentCustomerPrice } from '@/lib/pricing/queries';
import { unitLabel } from '@/lib/products/model';
import { cn } from '@/lib/utils';

const FORM_ID = 'price-adjustment-form';
const LIST = 'lista';

const MODE_OPTIONS: SegmentedOption<AdjustMode>[] = (['monto', 'porcentaje'] as const).map(
  (value) => ({ value, label: ADJUST_MODE_LABEL[value] }),
);

const ROW_GRID =
  'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)_96px_112px_120px]';

export type AdjustmentPresentation = {
  id: string;
  name: string;
  factor: number;
  purchasePrice: number;
  generalPrice: number;
};

export type AdjustmentProduct = {
  id: string;
  name: string;
  baseUnit: string;
  presentations: AdjustmentPresentation[];
};

type Row = {
  key: string;
  presentationId: string;
  /** null = precio de lista. */
  customerId: string | null;
  title: string;
  sub: string;
  typeId: string | null;
  current: number;
};

function rowKey(customerId: string | null, presentationId: string): string {
  return `${customerId ?? LIST}:${presentationId}`;
}

function toNumber(value: string): number | null {
  const v = value.trim();
  if (v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : Number.NaN;
}

function signed(n: number): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatCurrency(Math.abs(n))}`;
}

export function PriceAdjustmentForm({
  products,
  product,
  pending,
  prices,
  activeCustomers,
  customerTypes,
  canEditCosts,
}: {
  /** Productos activos para elegir. */
  products: { id: string; name: string }[];
  /** El producto de `?producto=` (null = todavía no se elige). */
  product: AdjustmentProduct | null;
  /** Cambios de costo de este producto que no se han trasladado. */
  pending: PendingCostChange[];
  /** Precios propios de clientes para las presentaciones del producto. */
  prices: AdjustmentCustomerPrice[];
  activeCustomers: number;
  customerTypes: { id: string; name: string }[];
  /** `productos.editar`: cambiar el costo y el precio de lista. */
  canEditCosts: boolean;
}) {
  const router = useRouter();
  const back = (
    product ? `/inventario?tab=productos&ver=${product.id}` : '/inventario?tab=productos'
  ) as Route;
  const presentations = React.useMemo(() => product?.presentations ?? [], [product]);
  const pendingById = new Map(pending.map((c) => [c.presentationId, c]));

  const [costs, setCosts] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(
      presentations.map((p) => [p.id, pendingById.has(p.id) ? String(p.purchasePrice) : '']),
    ),
  );
  const [mode, setMode] = React.useState<AdjustMode>('monto');
  const [roundToPeso, setRoundToPeso] = React.useState(false);
  const [typeFilter, setTypeFilter] = React.useState<string | undefined>();
  const [overrides, setOverrides] = React.useState<Record<string, string>>({});
  const [selected, setSelected] = React.useState<Set<string>>(() => {
    const keys = new Set<string>();
    for (const p of presentations) {
      if (canEditCosts) keys.add(rowKey(null, p.id));
      for (const price of prices) {
        if (price.presentationId === p.id && price.customerActive) {
          keys.add(rowKey(price.customerId, p.id));
        }
      }
    }
    return keys;
  });
  const [touched, setTouched] = React.useState(false);
  const [pendingSubmit, setPendingSubmit] = React.useState(false);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });

  // --- Costo por presentación ------------------------------------------------
  const costInfo = presentations.map((p) => {
    const change = pendingById.get(p.id);
    const base = change ? change.fromCost : p.purchasePrice;
    const typed = toNumber(costs[p.id] ?? '');
    const next = typed === null ? (change ? p.purchasePrice : base) : typed;
    const invalid = typed !== null && !(typed >= 0);
    return {
      presentation: p,
      change,
      base,
      next: invalid ? base : next,
      delta: invalid ? 0 : next - base,
      invalid,
    };
  });
  const moving = costInfo.filter((c) => c.delta !== 0);

  // --- Renglones de precios --------------------------------------------------
  const rowsBy = new Map<string, Row[]>();
  for (const c of moving) {
    const p = c.presentation;
    const own = prices.filter((x) => x.presentationId === p.id);
    const onList = Math.max(activeCustomers - own.filter((x) => x.customerActive).length, 0);
    rowsBy.set(p.id, [
      {
        key: rowKey(null, p.id),
        presentationId: p.id,
        customerId: null,
        title: 'Precio de lista',
        sub: `Lo pagan ${formatNumber(onList)} ${onList === 1 ? 'cliente' : 'clientes'} sin precio propio y el público en general`,
        typeId: null,
        current: p.generalPrice,
      },
      ...own.map((x) => ({
        key: rowKey(x.customerId, p.id),
        presentationId: p.id,
        customerId: x.customerId,
        title: x.customerName,
        sub: `${x.customerFolio} · ${x.customerTypeName}${x.customerActive ? '' : ' · inactivo'}`,
        typeId: x.customerTypeId,
        current: x.price,
      })),
    ]);
  }

  function proposed(row: Row): number {
    const info = costInfo.find((c) => c.presentation.id === row.presentationId);
    if (!info) return row.current;
    return adjustedPrice(row.current, info.base, info.next, mode, roundToPeso);
  }

  function nextPrice(row: Row): number {
    const typed = overrides[row.key];
    if (typed === undefined) return proposed(row);
    const n = toNumber(typed);
    return n === null ? Number.NaN : n;
  }

  const visible = (row: Row) => row.customerId === null || !typeFilter || row.typeId === typeFilter;
  const lockedList = !canEditCosts;
  const allRows = [...rowsBy.values()].flat();
  const selectable = allRows.filter((r) => visible(r) && !(r.customerId === null && lockedList));
  const allSelected = selectable.length > 0 && selectable.every((r) => selected.has(r.key));

  // El filtro de tipo también acota a quién se aplica: lo que no se ve no se toca.
  const chosen = selectable.filter((r) => selected.has(r.key));
  const changedRows = chosen.filter((r) => nextPrice(r) !== r.current);
  const badRows = chosen.filter((r) => !(nextPrice(r) > 0));
  const costUpdates = canEditCosts
    ? costInfo.filter((c) => !c.invalid && c.next !== c.presentation.purchasePrice)
    : [];
  const reviewed = costInfo.filter((c) => c.change || c.delta !== 0);
  const hasWork = changedRows.length > 0 || costUpdates.length > 0 || pending.length > 0;

  function toggle(key: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function toggleAll(on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of selectable) {
        if (on) next.add(r.key);
        else next.delete(r.key);
      }
      return next;
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!product || pendingSubmit) return;
    setTouched(true);
    if (costInfo.some((c) => c.invalid) || badRows.length > 0 || !hasWork) return;

    setPendingSubmit(true);
    setAlert({ status: 'success' });
    const listChanges = new Map(
      changedRows.filter((r) => r.customerId === null).map((r) => [r.presentationId, nextPrice(r)]),
    );
    const res = await adjustPricesAction({
      productId: product.id,
      mode,
      presentations: reviewed.map((c) => ({
        presentationId: c.presentation.id,
        cost: canEditCosts && c.next !== c.presentation.purchasePrice ? c.next : null,
        listPrice: listChanges.get(c.presentation.id) ?? null,
      })),
      prices: changedRows
        .filter((r) => r.customerId !== null)
        .map((r) => ({
          customerId: r.customerId!,
          presentationId: r.presentationId,
          price: nextPrice(r),
        })),
    });
    if (!res.ok) {
      setPendingSubmit(false);
      setAlert({ status: 'error', message: res.error });
      return;
    }
    const moved = res.data.customerPrices + res.data.listPrices;
    toast.success(
      moved > 0
        ? `Listo: ${moved} ${moved === 1 ? 'precio ajustado' : 'precios ajustados'} de ${product.name}`
        : `Costo de ${product.name} al día; los precios se quedan igual`,
    );
    router.push(back);
  }

  const submitLabel =
    changedRows.length > 0
      ? `Aplicar a ${changedRows.length} ${changedRows.length === 1 ? 'precio' : 'precios'}`
      : costUpdates.length > 0
        ? 'Guardar costo'
        : 'Dejar precios igual';

  const example = moving[0];
  const exampleText = example
    ? (() => {
        const base = example.presentation.generalPrice || 100;
        const next = adjustedPrice(base, example.base, example.next, mode, roundToPeso);
        return `${example.presentation.name}: un precio de ${formatCurrency(base)} pasa a ${formatCurrency(next)}.`;
      })()
    : 'Cambia un costo para ver cómo se mueven tus precios.';

  return (
    <>
      <header className="bg-background sticky top-0 z-20 grid h-12 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b px-3 sm:px-4">
        <div>
          <Button variant="ghost" size="sm" asChild>
            <Link href={back}>
              <ArrowLeft className="size-3.5" strokeWidth={1.5} />
              Volver
            </Link>
          </Button>
        </div>
        <h1 className="text-foreground text-sm font-semibold">Ajustar precios</h1>
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
            <Link href={back}>Cancelar</Link>
          </Button>
          {product && (
            <Button type="submit" form={FORM_ID} size="sm" disabled={pendingSubmit || !hasWork}>
              {pendingSubmit ? 'Aplicando…' : submitLabel}
            </Button>
          )}
        </div>
      </header>

      <main className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[960px] px-4 pt-8 pb-24 duration-300 ease-out motion-reduce:animate-none sm:px-6 sm:pt-10">
        <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-6">
          <SettingsCard
            title="Producto"
            description="Los precios se ajustan por producto: su costo, su precio de lista y el de cada cliente."
          >
            <Field label="Producto" htmlFor="adjust-product" className="sm:max-w-80">
              <Select
                value={product?.id ?? ''}
                onValueChange={(id) => router.replace(`/precios/ajustar?producto=${id}` as Route)}
              >
                <SelectTrigger id="adjust-product" className="w-full">
                  <SelectValue placeholder="Elige un producto" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </SettingsCard>

          {!product ? (
            <EmptyState
              icon={<Scale size={24} strokeWidth={1.5} />}
              title="Elige un producto"
              description="Verás su costo, su precio de lista y los clientes con precio propio."
            />
          ) : (
            <>
              <SettingsCard
                title="Costo"
                description={
                  canEditCosts
                    ? 'Lo que te cuesta cada presentación. Las compras ya lo actualizan solas; aquí también puedes cambiarlo.'
                    : 'Lo que te cuesta cada presentación. Cambiarlo aquí pide permiso para editar productos.'
                }
              >
                <ul className="divide-y">
                  {costInfo.map((c) => (
                    <li
                      key={c.presentation.id}
                      className="grid grid-cols-2 items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_112px_132px_128px]"
                    >
                      <div className="col-span-2 min-w-0 sm:col-span-1">
                        <p className="text-foreground truncate text-sm font-semibold">
                          {c.presentation.name}
                          <span className="text-muted-foreground text-xs font-normal tabular-nums">
                            {' '}
                            · {formatNumber(c.presentation.factor)}{' '}
                            {unitLabel(product.baseUnit, c.presentation.factor)}
                          </span>
                        </p>
                        {c.change && (
                          <p className="text-muted-foreground text-xs tabular-nums">
                            Cambió por {COST_SOURCE_LABEL[c.change.source]} el{' '}
                            {formatDate(c.change.since)}; tus precios no se han movido.
                          </p>
                        )}
                      </div>
                      <div className="text-xs tabular-nums">
                        <span className="text-muted-foreground block">
                          {c.change ? 'Antes' : 'Hoy'}
                        </span>
                        <span className="text-foreground text-sm">
                          {c.base > 0 ? formatCurrency(c.base) : 'Sin costo'}
                        </span>
                      </div>
                      <div>
                        <Input
                          value={costs[c.presentation.id] ?? ''}
                          onChange={(e) =>
                            setCosts((v) => ({ ...v, [c.presentation.id]: e.target.value }))
                          }
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          placeholder={c.base.toFixed(2)}
                          disabled={!canEditCosts}
                          aria-label={`Costo nuevo de ${c.presentation.name}`}
                          aria-invalid={c.invalid}
                          className="tabular-nums"
                        />
                      </div>
                      <div className="col-span-2 text-right text-xs tabular-nums sm:col-span-1">
                        {c.invalid ? (
                          <span className="text-destructive" role="alert">
                            Costo inválido
                          </span>
                        ) : c.delta === 0 ? (
                          <span className="text-muted-foreground">Sin cambio</span>
                        ) : (
                          <span className={c.delta > 0 ? 'text-destructive' : 'text-success'}>
                            {signed(c.delta)}
                            {c.base > 0 &&
                              ` · ${c.delta > 0 ? '+' : '−'}${formatNumber(Math.round(Math.abs((c.delta / c.base) * 1000)) / 10)} %`}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </SettingsCard>

              <SettingsCard title="Cómo se mueven tus precios" description={exampleText}>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                  <SegmentedControl
                    variant="tint"
                    className="w-auto"
                    aria-label="Cómo se ajustan los precios"
                    options={MODE_OPTIONS}
                    value={mode}
                    onChange={(v) => {
                      setMode(v);
                      setOverrides({});
                    }}
                  />
                  <label className="text-foreground flex cursor-pointer items-center gap-2 text-sm">
                    <Switch
                      checked={roundToPeso}
                      onCheckedChange={(v) => {
                        setRoundToPeso(v);
                        setOverrides({});
                      }}
                      aria-label="Redondear al peso"
                    />
                    Redondear al peso
                  </label>
                </div>
              </SettingsCard>

              <SettingsCard
                title="A quién"
                description="Marca a quién le aplicas el ajuste; los que no marques (o no se vean con el filtro de tipo) se quedan con su precio. Puedes corregir cualquier precio nuevo."
                footer={
                  moving.length === 0
                    ? undefined
                    : `${changedRows.length} ${changedRows.length === 1 ? 'precio cambia' : 'precios cambian'}`
                }
              >
                {moving.length === 0 ? (
                  <p className="text-muted-foreground py-6 text-center text-sm">
                    Cuando cambie un costo, aquí aparecen el precio de lista y los clientes con
                    precio propio.
                  </p>
                ) : (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="text-foreground flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox
                          checked={allSelected}
                          onCheckedChange={(v) => toggleAll(v === true)}
                          aria-label="Seleccionar todos"
                        />
                        Todos
                      </label>
                      {customerTypes.length > 0 && (
                        <FilterSelect
                          label="Tipo"
                          allLabel="Todos"
                          options={customerTypes.map((t) => ({ value: t.id, label: t.name }))}
                          value={typeFilter}
                          onChange={setTypeFilter}
                        />
                      )}
                    </div>

                    {moving.map((c) => {
                      const rows = (rowsBy.get(c.presentation.id) ?? []).filter(visible);
                      return (
                        <section key={c.presentation.id}>
                          <h3 className="text-muted-foreground mb-1 text-xs font-semibold">
                            {c.presentation.name} · costo {formatCurrency(c.base)} →{' '}
                            {formatCurrency(c.next)}
                          </h3>
                          <div
                            className={cn(
                              ROW_GRID,
                              'text-muted-foreground hidden border-b pb-2 text-xs sm:grid',
                            )}
                          >
                            {/* Ocupa la columna de la casilla (un sr-only saldría del grid). */}
                            <span className="w-4">
                              <span className="sr-only">Aplicar</span>
                            </span>
                            <span>Precio</span>
                            <span className="text-right">Hoy</span>
                            <span>Nuevo</span>
                            <span className="text-right">Ganancia</span>
                          </div>
                          <ul className="divide-y">
                            {rows.map((row) => {
                              const locked = row.customerId === null && lockedList;
                              const on = selected.has(row.key) && !locked;
                              const price = on ? nextPrice(row) : row.current;
                              const bad = on && !(price > 0);
                              const profit = bad ? null : profitOf(price, c.next);
                              return (
                                <li key={row.key} className={cn(ROW_GRID, 'py-2.5')}>
                                  <Checkbox
                                    checked={on}
                                    disabled={locked}
                                    onCheckedChange={(v) => toggle(row.key, v === true)}
                                    aria-label={`Aplicar a ${row.title}`}
                                  />
                                  <div className="min-w-0">
                                    <p className="text-foreground truncate text-sm font-semibold">
                                      {row.title}
                                    </p>
                                    <p className="text-muted-foreground truncate text-xs">
                                      {locked
                                        ? 'Cambiar la lista pide permiso para editar productos'
                                        : row.sub}
                                    </p>
                                  </div>
                                  <span className="text-muted-foreground col-start-2 text-xs tabular-nums sm:col-start-auto sm:text-right sm:text-sm">
                                    <span className="sm:hidden">Hoy </span>
                                    {formatCurrency(row.current)}
                                  </span>
                                  <div className="col-start-2 sm:col-start-auto">
                                    {on ? (
                                      <Input
                                        value={overrides[row.key] ?? proposed(row).toFixed(2)}
                                        onChange={(e) =>
                                          setOverrides((v) => ({ ...v, [row.key]: e.target.value }))
                                        }
                                        type="number"
                                        inputMode="decimal"
                                        min={0}
                                        step="0.01"
                                        aria-label={`Precio nuevo de ${row.title}`}
                                        aria-invalid={touched && bad}
                                        className="h-8 tabular-nums"
                                      />
                                    ) : (
                                      <span className="text-muted-foreground text-xs">
                                        Se queda igual
                                      </span>
                                    )}
                                  </div>
                                  <span className="col-start-2 text-xs tabular-nums sm:col-start-auto sm:text-right">
                                    {bad ? (
                                      <span className="text-destructive" role="alert">
                                        Precio inválido
                                      </span>
                                    ) : profit === null ? (
                                      <span className="text-muted-foreground">—</span>
                                    ) : profit < 0 ? (
                                      <span className="text-destructive">
                                        Pierde {formatCurrency(-profit)}
                                      </span>
                                    ) : (
                                      <span className="text-foreground">
                                        Gana {formatCurrency(profit)}
                                      </span>
                                    )}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </section>
                      );
                    })}
                  </div>
                )}
              </SettingsCard>

              <ActionErrorAlert state={alert} />
            </>
          )}
        </form>
      </main>
    </>
  );
}
