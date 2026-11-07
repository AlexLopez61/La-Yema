'use client';

/**
 * M7 · Ajustar precios de un producto en página enfocada: topbar sticky
 * (← Volver · selector de producto · [Cancelar]), tres pasos y una barra fija
 * abajo con el resumen y la única primaria.
 *
 *   ① ¿Cuánto te cuesta ahora 1 pieza? Un solo campo: el costo nuevo o el %
 *     sobre el de hoy, con atajos (+5 %, +10 %, −5 %) y aviso si el cambio es
 *     grande. Si una compra o la edición ya lo movieron y los precios no
 *     siguieron, lo dice en palabras.
 *   ② ¿Cómo mueves tus precios? Ganar lo mismo en pesos, ganar el mismo % o no
 *     moverlos, cada opción con el ejemplo de una presentación real. «Ganar el
 *     mismo %» usa el % fijado de la presentación para su precio de lista
 *     (0026) y llega elegida cuando alguna lo tiene.
 *   ③ Revisa cómo quedan. Una sección plegable por presentación con su costo
 *     anterior → nuevo; dentro, el precio de lista y cada cliente con precio
 *     propio, con casilla, precio nuevo editable y la ganancia de hoy → la
 *     nueva (coral si queda debajo del costo).
 *
 * Desviación del molde, igual que Nueva compra: sin tiles de pasos, porque se
 * revisa de una pasada. Aplicar manda todo junto a `adjust_prices`, que además
 * da por trasladados los cambios de costo pendientes del producto. Cambiar el
 * costo o la lista pide `productos.editar`. El costo de cada presentación no
 * se captura: es el costo por unidad × lo que trae (0025).
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ChevronRight, Scale } from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { PayModeOption } from '@/components/sales/SalePayment';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { FilterSelect } from '@/components/shared/FilterSelect';
import { CHIP_ACTIVE, CHIP_IDLE } from '@/components/shared/FormPrimitives';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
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
import { formatCurrency, formatDate, formatNumber, formatUnitCost } from '@/lib/i18n/formatters';
import { adjustPricesAction } from '@/lib/pricing/actions';
import {
  ADJUST_MODE_LABEL,
  adjustedPrice,
  COST_SOURCE_LABEL,
  pendingUnitChange,
  profitOf,
  type AdjustMode,
  type PendingCostChange,
} from '@/lib/pricing/model';
import type { AdjustmentCustomerPrice } from '@/lib/pricing/queries';
import { materialsCost } from '@/lib/materials/model';
import { markupPrice, presentationCost, roundUnitCost, unitLabel } from '@/lib/products/model';
import { cn } from '@/lib/utils';

const FORM_ID = 'price-adjustment-form';
const LIST = 'lista';

/** Cómo se mueven los precios: los dos ajustes de `adjustedPrice` o dejarlos igual. */
type MoveMode = AdjustMode | 'ninguno';

const MOVE_MODES: MoveMode[] = ['monto', 'porcentaje', 'ninguno'];
const MOVE_MODE_LABEL: Record<MoveMode, string> = {
  ...ADJUST_MODE_LABEL,
  ninguno: 'No mover mis precios',
};

/** Lo que el usuario escribió del costo: el costo nuevo o el cambio en %. */
type UnitInput = { kind: 'cost' | 'pct'; value: string };

const UNIT_KINDS: SegmentedOption<UnitInput['kind']>[] = [
  { value: 'cost', label: 'Costo nuevo' },
  { value: 'pct', label: 'Subir o bajar %' },
];

/** Atajos del paso 1, en % sobre el costo de hoy. */
const QUICK_PCTS = [5, 10, -5];

/** Desde aquí (en %, para arriba o para abajo) el cambio de costo se avisa como grande. */
const BIG_CHANGE_PCT = 30;

const ROW_GRID =
  'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[auto_minmax(0,1fr)_88px_112px_160px]';

export type AdjustmentPresentation = {
  id: string;
  name: string;
  factor: number;
  purchasePrice: number;
  generalPrice: number;
  /** Ganancia fijada del precio de lista, en % sobre el costo (0026); null = a mano. */
  markupPct: number | null;
  /** Sus materiales (0031): su costo se suma al del contenido. */
  materials: { cost: number; qty: number }[];
};

export type AdjustmentProduct = {
  id: string;
  name: string;
  baseUnit: string;
  /** Costo de una unidad base; el de cada presentación es este × su factor. */
  unitCost: number;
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

/** Número para un input: sin ceros de sobra (1.05, no 1.050000). */
function inputNumber(n: number, digits: number): string {
  return String(Number(n.toFixed(digits)));
}

/** Cambio en % de `from` a `to`, a un decimal; null sin base. */
function pctChange(from: number, to: number): number | null {
  if (!(from > 0)) return null;
  return Math.round(((to - from) / from) * 1000) / 10;
}

function signedPct(pct: number): string {
  return `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${formatNumber(Math.abs(pct))} %`;
}

/** «$235.00», «−$105.00»; «—» sin costo capturado. */
function money(n: number | null): string {
  if (n === null) return '—';
  return n < 0 ? `−${formatCurrency(-n)}` : formatCurrency(n);
}

/** «gana $235.00» / «pierde $105.00». */
function profitText(profit: number | null): string {
  if (profit === null) return 'sin costo capturado';
  return profit < 0 ? `pierde ${formatCurrency(-profit)}` : `gana ${formatCurrency(profit)}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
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

  const [unitInput, setUnitInput] = React.useState<UnitInput>({ kind: 'cost', value: '' });
  // Con algún % fijado, lo natural es ganar ese %; si no, lo mismo en pesos.
  const [mode, setMode] = React.useState<MoveMode>(() =>
    presentations.some((p) => p.markupPct !== null) ? 'porcentaje' : 'monto',
  );
  const [roundToPeso, setRoundToPeso] = React.useState(true);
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

  // --- ① Costo por unidad -------------------------------------------------------
  const unitName = product ? unitLabel(product.baseUnit, 1) : 'unidad';
  const currentUnit = product?.unitCost ?? 0;
  // Si todas las presentaciones cambiaron juntas y los precios no las siguieron,
  // el costo con el que se pusieron los precios.
  const unitChange = pendingUnitChange(presentations, pending, currentUnit);
  const typed = toNumber(unitInput.value);
  const typedUnit =
    typed === null || Number.isNaN(typed)
      ? typed
      : unitInput.kind === 'pct'
        ? roundUnitCost(currentUnit * (1 + typed / 100))
        : roundUnitCost(typed);
  const unitInvalid = typedUnit !== null && !(typedUnit >= 0);
  const nextUnit = canEditCosts && typedUnit !== null && !unitInvalid ? typedUnit : currentUnit;
  const unitChanged = nextUnit !== currentUnit;
  const unitPct = pctChange(currentUnit, nextUnit);
  const bigChange = unitChanged && unitPct !== null && Math.abs(unitPct) >= BIG_CHANGE_PCT;

  function switchUnitKind(kind: UnitInput['kind']) {
    if (kind === unitInput.kind) return;
    // Lleva lo escrito al otro campo, para no perderlo al cambiar.
    let value = '';
    if (unitChanged && !unitInvalid) {
      value =
        kind === 'cost'
          ? inputNumber(nextUnit, 4)
          : unitPct !== null
            ? inputNumber(((nextUnit - currentUnit) / currentUnit) * 100, 2)
            : '';
    }
    setUnitInput({ kind, value });
  }

  // --- Costo por presentación: el de la unidad × lo que trae -----------------
  // `base` es el costo con el que se pusieron sus precios: el de hoy, o el de
  // antes de un cambio que todavía no se traslada.
  const costInfo = presentations.map((p) => {
    const change = pendingById.get(p.id);
    const base = change ? change.fromCost : p.purchasePrice;
    const next = presentationCost(nextUnit, p.factor, materialsCost(p.materials));
    return { presentation: p, change, base, current: p.purchasePrice, next, delta: next - base };
  });
  const moving = costInfo.filter((c) => c.delta !== 0);

  // --- ③ Renglones de precios ---------------------------------------------------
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
        sub:
          p.markupPct !== null
            ? `Ganancia fijada: ${formatNumber(p.markupPct)} % · lo pagan ${formatNumber(onList)} ${onList === 1 ? 'cliente' : 'clientes'} sin precio propio`
            : `Lo pagan ${formatNumber(onList)} ${onList === 1 ? 'cliente' : 'clientes'} sin precio propio y el público en general`,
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

  const infoOf = (presentationId: string) =>
    costInfo.find((c) => c.presentation.id === presentationId);

  /**
   * Precio propuesto. Con «Ganar el mismo %», el precio de lista de una
   * presentación con % fijado sale de ese % sobre el costo nuevo; los demás
   * conservan la proporción precio / costo que tenían.
   */
  function proposePrice(
    info: (typeof costInfo)[number],
    current: number,
    m: AdjustMode,
    isList: boolean,
  ): number {
    const markup = info.presentation.markupPct;
    if (m === 'porcentaje' && isList && markup !== null && info.next > 0) {
      const next = markupPrice(info.next, markup);
      return roundToPeso ? Math.round(next) : next;
    }
    return adjustedPrice(current, info.base, info.next, m, roundToPeso);
  }

  function proposed(row: Row): number {
    const info = infoOf(row.presentationId);
    if (!info || mode === 'ninguno') return row.current;
    return proposePrice(info, row.current, mode, row.customerId === null);
  }

  function nextPrice(row: Row): number {
    if (mode === 'ninguno') return row.current;
    const typedPrice = overrides[row.key];
    if (typedPrice === undefined) return proposed(row);
    const n = toNumber(typedPrice);
    return n === null ? Number.NaN : n;
  }

  const lockedList = !canEditCosts;
  const isLocked = (row: Row) => row.customerId === null && lockedList;
  const visible = (row: Row) => row.customerId === null || !typeFilter || row.typeId === typeFilter;
  const isOn = (row: Row) => mode !== 'ninguno' && selected.has(row.key) && !isLocked(row);

  /** Cómo queda un renglón: precio final y ganancia de hoy → la nueva. */
  function outcome(row: Row) {
    const info = infoOf(row.presentationId);
    const on = isOn(row);
    const price = on ? nextPrice(row) : row.current;
    const bad = on && !(price > 0);
    return {
      on,
      price,
      bad,
      before: info ? profitOf(row.current, info.current) : null,
      after: bad || !info ? null : profitOf(price, info.next),
    };
  }

  const allRows = [...rowsBy.values()].flat();
  const shownRows = allRows.filter(visible);
  const selectable = shownRows.filter((r) => !isLocked(r));
  const allSelected = selectable.length > 0 && selectable.every((r) => selected.has(r.key));

  // El filtro de tipo también acota a quién se aplica: lo que no se ve no se toca.
  const chosen = selectable.filter(isOn);
  const changedRows = chosen.filter((r) => nextPrice(r) !== r.current);
  const badRows = chosen.filter((r) => !(nextPrice(r) > 0));
  const losing = shownRows.filter((r) => {
    const after = outcome(r).after;
    return after !== null && after < 0;
  }).length;
  const hasWork = changedRows.length > 0 || unitChanged || pending.length > 0;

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
    if (unitInvalid || badRows.length > 0 || !hasWork) return;

    setPendingSubmit(true);
    setAlert({ status: 'success' });
    const listChanges = new Map(
      changedRows.filter((r) => r.customerId === null).map((r) => [r.presentationId, nextPrice(r)]),
    );
    // Todas las presentaciones quedan revisadas: el costo es uno para el producto.
    const res = await adjustPricesAction({
      productId: product.id,
      mode: mode === 'ninguno' ? 'monto' : mode,
      unitCost: unitChanged ? nextUnit : null,
      presentations: costInfo.map((c) => ({
        presentationId: c.presentation.id,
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
        : unitChanged
          ? `Costo de ${product.name} guardado; tus precios se quedan igual`
          : `Listo: los precios de ${product.name} se quedan igual`,
    );
    router.push(back);
  }

  const submitLabel =
    changedRows.length > 0
      ? 'Aplicar cambios'
      : unitChanged
        ? 'Guardar solo el costo'
        : 'Dejar precios igual';

  // --- ② Ejemplo con una presentación real (la predeterminada si se mueve) ---
  const example =
    moving.find((c) => c.presentation.id === presentations[0]?.id) ?? moving[0] ?? null;

  function exampleFor(m: MoveMode): string {
    if (!example) return '';
    const name = example.presentation.name;
    const price = example.presentation.generalPrice;
    if (m === 'ninguno') {
      return `${name} se queda en ${formatCurrency(price)} y ${profitText(profitOf(price, example.next))}.`;
    }
    const next = proposePrice(example, price, m, true);
    const profit = profitOf(next, example.next);
    if (m === 'porcentaje' && profit !== null && example.next > 0) {
      const fixed = example.presentation.markupPct;
      const pct = fixed ?? Math.round((profit / example.next) * 100);
      return `${name}: ${formatCurrency(price)} → ${formatCurrency(next)}, gana ${formatNumber(pct)} % sobre el costo${fixed !== null ? ' (su % fijado)' : ''}.`;
    }
    return `${name}: ${formatCurrency(price)} → ${formatCurrency(next)} y ${profitText(profit)}.`;
  }

  // --- Barra de abajo ------------------------------------------------------------
  // Lo mismo que dice el paso 1: el costo que se guarda o, sin escribir nada,
  // el cambio que ya pasó y que los precios no han seguido.
  const costSummary = unitChanged
    ? `Costo por ${unitName}: ${formatUnitCost(currentUnit)} → ${formatUnitCost(nextUnit)}`
    : unitChange
      ? `Costo por ${unitName}: ${formatUnitCost(unitChange.from)} → ${formatUnitCost(currentUnit)}`
      : moving.length > 0
        ? 'Costos por revisar'
        : 'Sin cambios todavía';
  const priceSummary =
    moving.length === 0
      ? `Escribe cuánto te cuesta ahora 1 ${unitName}`
      : changedRows.length > 0
        ? `${changedRows.length} ${changedRows.length === 1 ? 'precio cambia' : 'precios cambian'}`
        : mode === 'ninguno'
          ? 'Tus precios se quedan igual'
          : 'Ningún precio marcado cambia';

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
        <h1 className="sr-only">Ajustar precios{product ? ` de ${product.name}` : ''}</h1>
        <Select
          value={product?.id ?? ''}
          onValueChange={(id) => router.replace(`/precios/ajustar?producto=${id}` as Route)}
        >
          <SelectTrigger
            aria-label="Producto"
            className="hover:bg-muted text-foreground h-8 max-w-[56vw] gap-1.5 border-transparent bg-transparent px-2 font-semibold shadow-none sm:max-w-96"
          >
            <span className="text-muted-foreground hidden font-normal sm:inline">
              Ajustar precios ·
            </span>
            <SelectValue placeholder="Elige un producto" />
          </SelectTrigger>
          <SelectContent align="center">
            {products.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center justify-end">
          <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
            <Link href={back}>Cancelar</Link>
          </Button>
        </div>
      </header>

      <main className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[960px] px-4 pt-8 pb-10 duration-300 ease-out motion-reduce:animate-none sm:px-6 sm:pt-10">
        {!product ? (
          <EmptyState
            icon={<Scale size={24} strokeWidth={1.5} />}
            title="Elige un producto"
            description="Elígelo arriba para ver su costo, su precio de lista y los clientes con precio propio."
          />
        ) : (
          <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-6">
            <StepSection
              step={1}
              title={`¿Cuánto te cuesta ahora 1 ${unitName}?`}
              description="Cada presentación multiplica este costo por lo que trae."
            >
              <p className="text-sm">
                <span className="text-muted-foreground">Hoy te cuesta </span>
                <span className="text-foreground text-base font-semibold tabular-nums">
                  {currentUnit > 0 ? formatUnitCost(currentUnit) : 'sin capturar'}
                </span>
                <span className="text-muted-foreground"> por {unitName}</span>
              </p>

              {unitChange ? (
                <p className="bg-muted text-soft-foreground rounded-lg px-3 py-2.5 text-sm tabular-nums">
                  {capitalize(COST_SOURCE_LABEL[unitChange.source])} lo cambió de{' '}
                  {formatUnitCost(unitChange.from)} a {formatUnitCost(currentUnit)} el{' '}
                  {formatDate(unitChange.since)}, y tus precios no se movieron: siguen calculados
                  con {formatUnitCost(unitChange.from)}. Abajo se proponen desde ahí.
                </p>
              ) : pending.length > 0 ? (
                <p className="bg-muted text-soft-foreground rounded-lg px-3 py-2.5 text-sm">
                  Algunas presentaciones cambiaron de costo y sus precios no se han movido. Abajo
                  verás con qué costo se pusieron.
                </p>
              ) : null}

              {canEditCosts ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <SegmentedControl
                      variant="tint"
                      className="w-auto"
                      aria-label="Cómo escribes el costo"
                      options={UNIT_KINDS}
                      value={unitInput.kind}
                      onChange={switchUnitKind}
                    />
                    <div className="relative w-40">
                      {unitInput.kind === 'cost' && (
                        <span
                          aria-hidden
                          className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm"
                        >
                          $
                        </span>
                      )}
                      <Input
                        value={unitInput.value}
                        onChange={(e) =>
                          setUnitInput({ kind: unitInput.kind, value: e.target.value })
                        }
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min={unitInput.kind === 'cost' ? 0 : undefined}
                        placeholder={unitInput.kind === 'cost' ? inputNumber(currentUnit, 4) : '0'}
                        aria-label={
                          unitInput.kind === 'cost'
                            ? `Costo nuevo por ${unitName}`
                            : 'Cuánto sube o baja el costo, en porcentaje'
                        }
                        aria-invalid={unitInvalid}
                        className={cn('tabular-nums', unitInput.kind === 'cost' ? 'pl-6' : 'pr-7')}
                      />
                      {unitInput.kind === 'pct' && (
                        <span
                          aria-hidden
                          className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm"
                        >
                          %
                        </span>
                      )}
                    </div>
                  </div>
                  {currentUnit > 0 && (
                    <div className="flex flex-wrap items-center gap-2" aria-label="Atajos">
                      <span className="text-muted-foreground text-xs">Atajos</span>
                      {QUICK_PCTS.map((pct) => {
                        const active =
                          unitInput.kind === 'pct' && toNumber(unitInput.value) === pct;
                        return (
                          <button
                            key={pct}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setUnitInput({ kind: 'pct', value: String(pct) })}
                            className={cn(
                              'focus-visible:border-ring/50 focus-visible:shadow-focus h-7 cursor-pointer rounded-full border px-3 text-xs tabular-nums transition-colors duration-150 outline-none',
                              active ? CHIP_ACTIVE : CHIP_IDLE,
                            )}
                          >
                            {signedPct(pct)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <p
                    className={cn(
                      'text-sm tabular-nums',
                      unitInvalid ? 'text-destructive' : 'text-muted-foreground',
                    )}
                    role={unitInvalid ? 'alert' : 'status'}
                  >
                    {unitInvalid ? (
                      'Escribe un costo válido.'
                    ) : unitChanged ? (
                      <>
                        <span className="text-foreground font-semibold">
                          {formatUnitCost(currentUnit)} → {formatUnitCost(nextUnit)}
                        </span>{' '}
                        por {unitName}
                        {unitPct !== null && ` · ${signedPct(unitPct)}`}
                        {bigChange && (
                          <span className="text-destructive">
                            {' '}
                            · Es un cambio grande: revisa que sea correcto.
                          </span>
                        )}
                      </>
                    ) : (
                      'Escribe el costo nuevo o cuánto subió; si no cambia, déjalo vacío.'
                    )}
                  </p>
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">
                  Cambiar el costo pide permiso para editar productos.
                </p>
              )}
            </StepSection>

            <StepSection
              step={2}
              title="¿Cómo mueves tus precios?"
              description={
                example
                  ? 'Cada opción con tu precio de lista de ejemplo.'
                  : 'Cuando cambie el costo verás aquí cómo quedaría cada opción.'
              }
            >
              {example && (
                <>
                  <div
                    role="radiogroup"
                    aria-label="Cómo se mueven tus precios"
                    className="grid gap-2 sm:grid-cols-3"
                  >
                    {MOVE_MODES.map((m) => (
                      <PayModeOption
                        key={m}
                        active={mode === m}
                        invalid={false}
                        title={MOVE_MODE_LABEL[m]}
                        description={exampleFor(m)}
                        onSelect={() => {
                          setMode(m);
                          setOverrides({});
                        }}
                      />
                    ))}
                  </div>
                  {mode !== 'ninguno' && (
                    <label className="text-foreground flex w-fit cursor-pointer items-center gap-2 text-sm">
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
                  )}
                </>
              )}
            </StepSection>

            <StepSection
              step={3}
              title="Revisa cómo quedan"
              description={
                moving.length === 0
                  ? 'Aquí verás el precio de lista y el de cada cliente con su ganancia.'
                  : mode === 'ninguno'
                    ? 'Tus precios se quedan igual; así queda tu ganancia con el costo nuevo.'
                    : 'Desmarca a quien no quieras moverle el precio. Puedes corregir cualquier precio nuevo.'
              }
            >
              {moving.length > 0 && (
                <div className="space-y-2">
                  {mode !== 'ninguno' && (
                    <div className="flex flex-wrap items-center gap-3 pb-1">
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
                  )}

                  <div className="divide-y border-y">
                    {moving.map((c, index) => {
                      const rows = (rowsBy.get(c.presentation.id) ?? []).filter(visible);
                      const changing = rows.filter(
                        (r) => isOn(r) && nextPrice(r) !== r.current,
                      ).length;
                      return (
                        <Collapsible
                          key={c.presentation.id}
                          defaultOpen={index === 0 || moving.length <= 2}
                        >
                          <CollapsibleTrigger className="group focus-visible:shadow-focus flex w-full cursor-pointer items-start gap-2 rounded-md py-3 text-left outline-none select-none">
                            <ChevronRight
                              className="text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-90"
                              strokeWidth={1.5}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="text-foreground text-sm font-semibold">
                                {c.presentation.name}
                              </span>
                              <span className="text-muted-foreground text-xs tabular-nums">
                                {' '}
                                · {formatNumber(c.presentation.factor)}{' '}
                                {unitLabel(product.baseUnit, c.presentation.factor)}
                              </span>
                              {!unitChange && c.base !== c.current && (
                                <span className="text-muted-foreground block text-xs tabular-nums">
                                  Sus precios se pusieron cuando costaba {formatCurrency(c.base)}.
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-right text-xs tabular-nums">
                              <span className="text-muted-foreground">costo </span>
                              <span className="text-foreground">
                                {formatCurrency(c.base)} → {formatCurrency(c.next)}
                              </span>
                              <span className="text-muted-foreground block">
                                {mode === 'ninguno'
                                  ? `${rows.length} ${rows.length === 1 ? 'precio' : 'precios'}`
                                  : `${changing} de ${rows.length} cambian`}
                              </span>
                            </span>
                          </CollapsibleTrigger>
                          <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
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
                              <span className="text-right">Ganancia hoy → nueva</span>
                            </div>
                            <ul className="divide-y pb-2">
                              {rows.map((row) => {
                                const locked = isLocked(row);
                                const o = outcome(row);
                                return (
                                  <li key={row.key} className={cn(ROW_GRID, 'py-2.5')}>
                                    {mode === 'ninguno' ? (
                                      <span className="w-4" aria-hidden />
                                    ) : (
                                      <Checkbox
                                        checked={o.on}
                                        disabled={locked}
                                        onCheckedChange={(v) => toggle(row.key, v === true)}
                                        aria-label={`Aplicar a ${row.title}`}
                                      />
                                    )}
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
                                      {o.on ? (
                                        <Input
                                          value={overrides[row.key] ?? proposed(row).toFixed(2)}
                                          onChange={(e) =>
                                            setOverrides((v) => ({
                                              ...v,
                                              [row.key]: e.target.value,
                                            }))
                                          }
                                          type="number"
                                          inputMode="decimal"
                                          min={0}
                                          step="0.01"
                                          aria-label={`Precio nuevo de ${row.title}`}
                                          aria-invalid={touched && o.bad}
                                          className="h-8 tabular-nums"
                                        />
                                      ) : (
                                        <span className="text-muted-foreground text-xs">
                                          Se queda igual
                                        </span>
                                      )}
                                    </div>
                                    <span className="col-start-2 text-xs tabular-nums sm:col-start-auto sm:text-right">
                                      {o.bad ? (
                                        <span className="text-destructive" role="alert">
                                          Precio inválido
                                        </span>
                                      ) : (
                                        <>
                                          <span className="text-muted-foreground">
                                            <span className="sm:hidden">Ganancia </span>
                                            {money(o.before)} →{' '}
                                          </span>
                                          <span
                                            className={
                                              o.after !== null && o.after < 0
                                                ? 'text-destructive'
                                                : 'text-foreground'
                                            }
                                          >
                                            {money(o.after)}
                                          </span>
                                        </>
                                      )}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          </CollapsibleContent>
                        </Collapsible>
                      );
                    })}
                  </div>
                </div>
              )}
            </StepSection>

            <ActionErrorAlert state={alert} />
          </form>
        )}
      </main>

      {product && (
        <div className="bg-background sticky bottom-0 z-20 border-t">
          <div className="mx-auto flex w-full max-w-[960px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="min-w-0 text-sm tabular-nums">
              <p className="text-foreground truncate font-semibold">{costSummary}</p>
              <p className="text-muted-foreground truncate text-xs">
                {priceSummary}
                {losing > 0 && (
                  <span className="text-destructive">
                    {' '}
                    · {losing} {losing === 1 ? 'queda' : 'quedan'} debajo del costo
                  </span>
                )}
              </p>
            </div>
            <Button
              type="submit"
              form={FORM_ID}
              disabled={pendingSubmit || !hasWork}
              className="shrink-0"
            >
              {pendingSubmit ? 'Aplicando…' : submitLabel}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Paso numerado con la anatomía de `SettingsCard` (card del molde M7): chip
 * con el número, título, descripción y contenido.
 */
function StepSection({
  step,
  title,
  description,
  children,
}: {
  step: number;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const titleId = React.useId();
  return (
    <section
      aria-labelledby={titleId}
      className="bg-card flex flex-col gap-4 overflow-hidden rounded-2xl border px-6 py-5"
    >
      <div className="flex items-start gap-3">
        <span className="bg-muted text-soft-foreground mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums">
          {step}
        </span>
        <div className="min-w-0">
          <h2 id={titleId} className="text-foreground text-base font-semibold">
            {title}
          </h2>
          {description && <p className="text-muted-foreground mt-0.5 text-sm">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}
