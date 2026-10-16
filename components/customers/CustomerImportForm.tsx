'use client';

/**
 * Importar clientes · M7 página enfocada (`/clientes/importar`, con
 * `clientes.crear`). Tres pasos en una sola pantalla, como el resto de los M7
 * del proyecto: archivo → columnas → revisión, y la primaria del encabezado
 * dice siempre cuántos clientes va a dar de alta.
 *
 * Nada se guarda hasta confirmar: la vista previa usa el mismo
 * `buildPreview` que después valida la Server Action, así lo que se ve es lo
 * que se guarda. Un cliente que ya existe se omite y una zona o un tipo que no
 * estén en el catálogo se crean al importar (decisiones de Alex, 29/09/2026).
 */

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Download,
  FileSpreadsheet,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/patterns/EmptyState';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { KpiTile } from '@/components/shared/DetailCard';
import { Field, SettingsCard, SubLabel } from '@/components/shared/SettingsCard';
import { StatusPill } from '@/components/shared/StatusPill';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { CatalogItem } from '@/lib/catalogs/catalogs';
import { importCustomersAction } from '@/lib/customers/importActions';
import {
  buildPreview,
  EMPTY_MAPPING,
  guessMapping,
  IMPORT_CHUNK,
  IMPORT_FIELDS,
  IMPORT_MAX_ROWS,
  looksLikeHeader,
  type ExistingCustomer,
  type ImportFieldKey,
  type ImportMapping,
  type ImportOutcome,
  type PreviewRow,
  type RowStatus,
} from '@/lib/customers/importModel';
import { readSheet, SheetReadError } from '@/lib/import/sheet';
import { formatCurrency } from '@/lib/i18n/formatters';
import { cn } from '@/lib/utils';

const ACCEPT = '.xlsx,.csv';

const STATUS: Record<RowStatus, { label: string; tone: 'success' | 'neutral' | 'danger' }> = {
  nuevo: { label: 'Nuevo', tone: 'success' },
  duplicado: { label: 'Ya existe', tone: 'neutral' },
  error: { label: 'Con error', tone: 'danger' },
};

/**
 * Columnas de la revisión: las fijas más una por cada campo que el archivo
 * traiga mapeado, en el orden de `IMPORT_FIELDS`. Todas miden px fijos y el
 * último track se come el sobrante, así la tabla llena la tarjeta cuando hay
 * pocas columnas y se desliza en horizontal cuando hay muchas.
 */
type Column = {
  key: string;
  label: string;
  width: number;
  align?: 'right';
  cell: (row: PreviewRow) => React.ReactNode;
};

/** Campos que ya viven dentro de la columna «Cliente». */
const IN_CLIENT_COLUMN: ImportFieldKey[] = ['name'];

const COLUMN_WIDTH: Partial<Record<ImportFieldKey, number>> = {
  contactName: 150,
  phone: 130,
  email: 190,
  address: 220,
  rfc: 130,
  customerType: 150,
  zone: 130,
  branch: 130,
  creditLimit: 120,
  creditDays: 110,
  mapsUrl: 220,
  notes: 220,
};

const RIGHT_ALIGNED: ImportFieldKey[] = ['creditLimit', 'creditDays'];

/** Lo que va en la celda: el valor ya normalizado y, si no lo hay, el del archivo. */
function cellText(row: PreviewRow, key: ImportFieldKey): string {
  const clean = row.row;
  if (clean) {
    if (key === 'customerType') return clean.customerType;
    if (key === 'zone') return clean.zone ?? '';
    if (key === 'creditLimit') return formatCurrency(clean.creditLimit);
    if (key === 'creditDays') return clean.creditDays ? `${clean.creditDays} días` : '';
    const value = clean[key as keyof typeof clean];
    if (typeof value === 'string') return value;
    if (value === null) return row.values[key];
  }
  return row.values[key];
}

type Loaded = { name: string; sheetName: string | null; rows: string[][] };

/** Lo que reporta el servidor más lo que la vista previa dejó fuera. */
type Done = ImportOutcome & { failed: number; removed: number };

export function CustomerImportForm({
  customerTypes,
  zones,
  existing,
  canCreateCatalogs,
}: {
  customerTypes: CatalogItem[];
  zones: CatalogItem[];
  /** Clientes ya dados de alta, para marcar los repetidos sin ir al servidor. */
  existing: ExistingCustomer[];
  canCreateCatalogs: boolean;
}) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);

  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [hasHeader, setHasHeader] = React.useState(true);
  const [mapping, setMapping] = React.useState<ImportMapping>(EMPTY_MAPPING);
  const [defaultTypeId, setDefaultTypeId] = React.useState(customerTypes[0]?.id ?? '');
  const [filter, setFilter] = React.useState<RowStatus | 'todos'>('todos');
  const [dragging, setDragging] = React.useState(false);
  const [alert, setAlert] = React.useState<ActionAlertState>({ status: 'success' });
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<Done | null>(null);

  const body = React.useMemo(() => {
    if (!loaded) return [];
    return hasHeader ? loaded.rows.slice(1) : loaded.rows;
  }, [loaded, hasHeader]);

  const headers = (loaded && hasHeader ? loaded.rows[0] : []) ?? [];
  const columnCount = Math.max(0, ...(loaded?.rows ?? []).map((r) => r.length));

  const preview = React.useMemo(() => {
    if (!loaded) return null;
    return buildPreview(body, {
      mapping,
      defaultTypeId,
      customerTypes,
      zones,
      existing,
      canCreateCatalogs,
      firstLine: hasHeader ? 2 : 1,
    });
  }, [
    loaded,
    body,
    mapping,
    defaultTypeId,
    customerTypes,
    zones,
    existing,
    canCreateCatalogs,
    hasHeader,
  ]);

  // Renglones quitados a mano (por número de renglón del archivo): siguen a la
  // vista, tachados, pero fuera de las cuentas y de lo que se importa.
  const [removed, setRemoved] = React.useState<Set<number>>(new Set());
  const [picking, setPicking] = React.useState(false);
  const [picked, setPicked] = React.useState<Set<number>>(new Set());

  const rows = preview?.rows ?? [];
  const kept = rows.filter((r) => !removed.has(r.line));
  const ready = kept.filter((r) => r.row);
  const counts = {
    nuevo: kept.filter((r) => r.status === 'nuevo').length,
    duplicado: kept.filter((r) => r.status === 'duplicado').length,
    error: kept.filter((r) => r.status === 'error').length,
  };
  const shown = rows.filter((r) => filter === 'todos' || r.status === filter);

  /** Regresa a la importación un renglón que habías quitado. */
  const restore = React.useCallback((line: number) => {
    setRemoved((s) => {
      const next = new Set(s);
      next.delete(line);
      return next;
    });
  }, []);

  /**
   * Las fijas más una columna por campo mapeado. El estado va en tercer lugar,
   * antes de los datos, para que se lea sin deslizar la tabla aunque el archivo
   * traiga muchas columnas.
   */
  const columns: Column[] = React.useMemo(() => {
    const out: Column[] = [
      {
        key: 'line',
        label: '#',
        width: 44,
        align: 'right',
        cell: (r) => <span className="text-text-tertiary text-xs tabular-nums">{r.line}</span>,
      },
      {
        key: 'client',
        label: 'Cliente',
        width: 240,
        cell: (r) => <ClientCell row={r} />,
      },
      {
        key: 'status',
        label: 'Estado',
        width: 168,
        cell: (r) =>
          removed.has(r.line) ? (
            <span className="flex items-center gap-2">
              <StatusPill tone="neutral">Quitado</StatusPill>
              <button
                type="button"
                onClick={() => restore(r.line)}
                className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus cursor-pointer rounded-sm text-xs transition-colors outline-none"
              >
                Restaurar
              </button>
            </span>
          ) : (
            <StatusPill tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusPill>
          ),
      },
    ];
    for (const field of IMPORT_FIELDS) {
      if (IN_CLIENT_COLUMN.includes(field.key) || mapping[field.key] === null) continue;
      out.push({
        key: field.key,
        label: field.label,
        width: COLUMN_WIDTH[field.key] ?? 150,
        align: RIGHT_ALIGNED.includes(field.key) ? 'right' : undefined,
        cell: (r) => cellText(r, field.key) || <span className="text-text-tertiary">—</span>,
      });
    }
    return out;
  }, [mapping, removed, restore]);

  const gridTemplate = `${picking ? '32px ' : ''}${columns.map((c) => `${c.width}px`).join(' ')} minmax(0,1fr)`;
  const allPicked = shown.length > 0 && shown.every((r) => picked.has(r.line));

  function togglePick(line: number, on: boolean) {
    setPicked((s) => {
      const next = new Set(s);
      if (on) next.add(line);
      else next.delete(line);
      return next;
    });
  }

  function pickAll(on: boolean) {
    setPicked((s) => {
      const next = new Set(s);
      for (const r of shown) {
        if (on) next.add(r.line);
        else next.delete(r.line);
      }
      return next;
    });
  }

  function removePicked() {
    setRemoved((s) => new Set([...s, ...picked]));
    setPicked(new Set());
    setPicking(false);
  }

  async function load(file: File) {
    setAlert({ status: 'success' });
    setDone(null);
    try {
      const table = await readSheet(file);
      const rows = table.rows.filter((r) => r.some((c) => c.trim() !== ''));
      if (rows.length === 0) {
        setAlert({ status: 'error', message: 'El archivo no trae ningún renglón con datos.' });
        return;
      }
      if (rows.length > IMPORT_MAX_ROWS) {
        setAlert({
          status: 'error',
          message: `El archivo trae ${rows.length} renglones y el tope es ${IMPORT_MAX_ROWS}. Pártelo en varios archivos.`,
        });
        return;
      }
      const first = rows[0] ?? [];
      const header = looksLikeHeader(first);
      setHasHeader(header);
      setMapping(header ? guessMapping(first) : EMPTY_MAPPING);
      setFilter('todos');
      setRemoved(new Set());
      setPicked(new Set());
      setPicking(false);
      setLoaded({ name: file.name, sheetName: table.sheetName, rows });
    } catch (e) {
      setAlert({
        status: 'error',
        message:
          e instanceof SheetReadError
            ? e.message
            : 'No se pudo leer el archivo. Revisa que sea un Excel o un CSV.',
      });
    }
  }

  function changeHeader(value: boolean) {
    setHasHeader(value);
    if (!loaded) return;
    setMapping(value ? guessMapping(loaded.rows[0] ?? []) : EMPTY_MAPPING);
  }

  function assign(key: keyof ImportMapping, column: string) {
    setMapping((m) => ({ ...m, [key]: column === 'none' ? null : Number(column) }));
  }

  async function submit() {
    if (ready.length === 0 || !preview) return;
    setBusy(true);
    setAlert({ status: 'success' });
    // Los repetidos, los que traen error y los que quitaste a mano ni se
    // mandan: el resumen los cuenta aquí, para que cuadren con el archivo.
    const total: Done = {
      created: 0,
      skipped: kept
        .filter((r) => r.status === 'duplicado')
        .map((r) => ({ name: r.name, folio: r.duplicateOf?.folio ?? '' })),
      failed: counts.error,
      removed: removed.size,
      createdTypes: [],
      createdZones: [],
    };
    for (let i = 0; i < ready.length; i += IMPORT_CHUNK) {
      const chunk = ready.slice(i, i + IMPORT_CHUNK).map((r) => r.row!);
      const res = await importCustomersAction(chunk);
      if (!res.ok) {
        setBusy(false);
        setAlert({ status: 'error', message: res.error });
        if (total.created > 0) setDone(total);
        return;
      }
      total.created += res.data.created;
      total.skipped.push(...res.data.skipped);
      total.createdTypes.push(...res.data.createdTypes);
      total.createdZones.push(...res.data.createdZones);
    }
    setBusy(false);
    setDone(total);
    toast.success(
      total.created === 1 ? 'Se importó 1 cliente' : `Se importaron ${total.created} clientes`,
    );
    router.refresh();
  }

  const primaryLabel = busy
    ? 'Importando…'
    : ready.length === 0
      ? 'Importar'
      : ready.length === 1
        ? 'Importar 1 cliente'
        : `Importar ${ready.length} clientes`;

  return (
    <>
      <header className="bg-background sticky top-0 z-20 grid h-12 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b px-3 sm:px-4">
        <div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/clientes">
              <ArrowLeft className="size-3.5" strokeWidth={1.5} />
              Volver
            </Link>
          </Button>
        </div>
        <h1 className="text-foreground text-sm font-semibold">Importar clientes</h1>
        <div className="flex items-center justify-end gap-2">
          {done ? (
            <Button size="sm" asChild>
              <Link href="/clientes">Ver clientes</Link>
            </Button>
          ) : (
            <>
              <Button variant="outline" size="sm" asChild className="hidden sm:inline-flex">
                <Link href="/clientes">Cancelar</Link>
              </Button>
              <Button size="sm" onClick={submit} disabled={busy || ready.length === 0}>
                {primaryLabel}
              </Button>
            </>
          )}
        </div>
      </header>

      <main className="animate-in fade-in-0 slide-in-from-bottom-1 mx-auto w-full max-w-[960px] px-4 pt-8 pb-24 duration-300 ease-out motion-reduce:animate-none sm:px-6 sm:pt-10">
        <div className="space-y-6">
          <ActionErrorAlert state={alert} />

          {done ? (
            <Summary outcome={done} />
          ) : (
            <>
              <SettingsCard
                title="Archivo"
                description="Un renglón por cliente. Sirve el Excel (.xlsx) o un CSV; el negocio es lo único que no puede faltar."
                footer="¿No tienes el formato? Descarga la plantilla con las columnas que se reconocen solas."
                footerAction={
                  <Button variant="outline" size="sm" onClick={downloadTemplate}>
                    <Download className="size-3.5" strokeWidth={1.5} />
                    Descargar plantilla
                  </Button>
                }
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept={ACCEPT}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void load(file);
                    e.target.value = '';
                  }}
                />
                {loaded ? (
                  <div className="border-border-subtle flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3">
                    <FileSpreadsheet
                      aria-hidden
                      className="text-text-tertiary size-5 shrink-0"
                      strokeWidth={1.5}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-text-primary truncate text-sm font-semibold">
                        {loaded.name}
                      </p>
                      <p className="text-text-tertiary text-xs tabular-nums">
                        {loaded.sheetName ? `${loaded.sheetName} · ` : ''}
                        {body.length} {body.length === 1 ? 'renglón' : 'renglones'} · {columnCount}{' '}
                        {columnCount === 1 ? 'columna' : 'columnas'}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
                      Cambiar archivo
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void load(file);
                    }}
                    className={cn(
                      'border-border-default text-text-secondary hover:text-text-primary hover:bg-bg-elevated flex min-h-32 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 text-sm transition-colors duration-150 outline-none focus-visible:border-ring/50 focus-visible:shadow-focus',
                      dragging && 'border-ring/50 bg-bg-elevated',
                    )}
                  >
                    <Upload className="text-text-tertiary size-5" strokeWidth={1.5} />
                    Arrastra aquí el archivo o elígelo
                    <span className="text-text-tertiary text-xs">Excel (.xlsx) o CSV</span>
                  </button>
                )}
              </SettingsCard>

              {loaded && (
                <SettingsCard
                  title="Columnas"
                  description="Ya reconocí las que pude por su encabezado. Revisa que cada campo apunte a la columna correcta; lo que dejes en «No importar» no se guarda."
                >
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <Switch
                      checked={hasHeader}
                      onCheckedChange={changeHeader}
                      aria-label="El primer renglón son encabezados"
                    />
                    El primer renglón son los encabezados
                  </label>

                  <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                    {IMPORT_FIELDS.map((field) => (
                      <Field
                        key={field.key}
                        label={field.label}
                        required={field.required}
                        htmlFor={`map-${field.key}`}
                      >
                        <Select
                          value={mapping[field.key] === null ? 'none' : String(mapping[field.key])}
                          onValueChange={(v) => assign(field.key, v)}
                        >
                          <SelectTrigger id={`map-${field.key}`} className="w-full">
                            <SelectValue placeholder="No importar" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No importar</SelectItem>
                            {Array.from({ length: columnCount }, (_, i) => (
                              <SelectItem key={i} value={String(i)}>
                                {columnLabel(i, headers[i])}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                    ))}
                  </div>

                  <div>
                    <SubLabel>Para los que no traigan tipo de cliente</SubLabel>
                    <Select value={defaultTypeId} onValueChange={setDefaultTypeId}>
                      <SelectTrigger className="w-full sm:max-w-80">
                        <SelectValue placeholder="Elige un tipo" />
                      </SelectTrigger>
                      <SelectContent>
                        {customerTypes.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </SettingsCard>
              )}

              {loaded && preview && (
                <SettingsCard
                  title="Revisión"
                  description="Así van a quedar. Los que ya existen se omiten para no duplicar tu captura; los que traen error no se importan hasta que corrijas el archivo."
                  footer={
                    preview.newTypes.length + preview.newZones.length > 0
                      ? catalogNote(preview.newTypes, preview.newZones)
                      : undefined
                  }
                >
                  <div className="grid grid-cols-3 gap-3">
                    <KpiTile
                      label="Nuevos"
                      value={counts.nuevo}
                      detail={
                        removed.size > 0
                          ? `${removed.size} ${removed.size === 1 ? 'quitado' : 'quitados'} a mano`
                          : undefined
                      }
                      onClick={() => setFilter(filter === 'nuevo' ? 'todos' : 'nuevo')}
                      active={filter === 'nuevo'}
                    />
                    <KpiTile
                      label="Ya existen"
                      value={counts.duplicado}
                      onClick={() => setFilter(filter === 'duplicado' ? 'todos' : 'duplicado')}
                      active={filter === 'duplicado'}
                    />
                    <KpiTile
                      label="Con error"
                      value={counts.error}
                      valueClassName={counts.error > 0 ? 'text-destructive' : undefined}
                      onClick={() => setFilter(filter === 'error' ? 'todos' : 'error')}
                      active={filter === 'error'}
                    />
                  </div>

                  {/* Quitar renglones: las casillas solo aparecen al pedirlo. */}
                  <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
                    {picking ? (
                      <>
                        <span className="text-text-secondary text-sm tabular-nums">
                          {picked.size === 0
                            ? 'Marca los renglones que no quieres importar'
                            : `${picked.size} ${picked.size === 1 ? 'renglón marcado' : 'renglones marcados'}`}
                        </span>
                        <span className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setPicking(false);
                              setPicked(new Set());
                            }}
                          >
                            Cancelar
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={picked.size === 0}
                            onClick={removePicked}
                          >
                            <Trash2 className="size-3.5" strokeWidth={1.5} />
                            Quitar {picked.size > 0 ? picked.size : ''}
                          </Button>
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-text-tertiary text-xs tabular-nums">
                          {removed.size > 0
                            ? `${removed.size} ${removed.size === 1 ? 'renglón quitado' : 'renglones quitados'}; puedes regresarlos con «Restaurar»`
                            : ''}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={shown.length === 0}
                          onClick={() => setPicking(true)}
                        >
                          <Trash2 className="size-3.5" strokeWidth={1.5} />
                          Quitar renglones
                        </Button>
                      </>
                    )}
                  </div>

                  {shown.length === 0 ? (
                    <EmptyState
                      className="min-h-[180px]"
                      title="Nada que mostrar"
                      description="Con este filtro no queda ningún renglón."
                    />
                  ) : (
                    <div className="-mx-2 overflow-x-auto">
                      <div className="w-max min-w-full">
                        <div
                          className="text-text-tertiary border-border-subtle grid items-center gap-x-3 border-b px-2 pb-2 text-xs"
                          style={{ gridTemplateColumns: gridTemplate }}
                        >
                          {picking && (
                            <Checkbox
                              checked={allPicked}
                              onCheckedChange={(v) => pickAll(v === true)}
                              aria-label="Marcar todos los renglones a la vista"
                            />
                          )}
                          {columns.map((c) => (
                            <span
                              key={c.key}
                              className={cn('truncate', c.align === 'right' && 'text-right')}
                            >
                              {c.label}
                            </span>
                          ))}
                          <span />
                        </div>
                        <ul className="divide-border-subtle divide-y">
                          {shown.slice(0, 200).map((row) => (
                            <PreviewLine
                              key={row.line}
                              row={row}
                              columns={columns}
                              gridTemplate={gridTemplate}
                              removed={removed.has(row.line)}
                              picking={picking}
                              picked={picked.has(row.line)}
                              onPick={(v) => togglePick(row.line, v)}
                            />
                          ))}
                        </ul>
                      </div>
                      {shown.length > 200 && (
                        <p className="text-text-tertiary px-2 pt-3 text-xs tabular-nums">
                          Se muestran los primeros 200 de {shown.length}; se importan todos.
                        </p>
                      )}
                    </div>
                  )}
                </SettingsCard>
              )}
            </>
          )}
        </div>
      </main>
    </>
  );
}

/** Columna «Cliente»: el negocio y, debajo, por qué no entra o qué se le quitó. */
function ClientCell({ row }: { row: PreviewRow }) {
  const detail =
    row.errors.length > 0
      ? row.errors.join(' · ')
      : row.duplicateOf
        ? `Ya está como ${row.duplicateOf.folio} · ${row.duplicateOf.name}`
        : row.warnings.length > 0
          ? row.warnings.join(' · ')
          : null;
  return (
    <span className="block min-w-0">
      <span className="text-text-primary block truncate text-sm font-semibold">{row.name}</span>
      {detail && (
        <span
          className={cn(
            'block truncate text-xs',
            row.errors.length > 0 ? 'text-destructive' : 'text-text-tertiary',
          )}
        >
          {detail}
        </span>
      )}
    </span>
  );
}

/**
 * Renglón de la vista previa. Con el modo de quitar encendido sale su casilla;
 * ya quitado se queda a la vista, tachado y con «Restaurar», como los
 * movimientos anulados de Caja.
 */
function PreviewLine({
  row,
  columns,
  gridTemplate,
  removed,
  picking,
  picked,
  onPick,
}: {
  row: PreviewRow;
  columns: Column[];
  gridTemplate: string;
  removed: boolean;
  picking: boolean;
  picked: boolean;
  onPick: (value: boolean) => void;
}) {
  return (
    <li
      className={cn('grid items-center gap-x-3 px-2 py-2.5', removed && 'opacity-60')}
      style={{ gridTemplateColumns: gridTemplate }}
    >
      {picking && (
        <Checkbox
          checked={picked}
          onCheckedChange={(v) => onPick(v === true)}
          aria-label={`Quitar el renglón ${row.line}, ${row.name}`}
        />
      )}
      {columns.map((c) => (
        <span
          key={c.key}
          className={cn(
            'text-text-secondary block min-w-0 truncate text-sm',
            c.align === 'right' && 'text-right tabular-nums',
            removed && c.key !== 'status' && 'line-through',
          )}
        >
          {c.cell(row)}
        </span>
      ))}
    </li>
  );
}

/** Resumen final: qué entró, qué se omitió y qué catálogos nacieron. */
function Summary({ outcome }: { outcome: Done }) {
  const catalogs = [...outcome.createdTypes, ...outcome.createdZones];
  return (
    <SettingsCard
      title={
        outcome.created === 1 ? 'Se importó 1 cliente' : `Se importaron ${outcome.created} clientes`
      }
      description="Ya están en la lista de clientes, activos y con su folio."
    >
      <ul className="space-y-2 text-sm">
        <li className="text-text-secondary flex items-start gap-2">
          <Check className="text-success mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          <span className="tabular-nums">
            {outcome.created} {outcome.created === 1 ? 'cliente nuevo' : 'clientes nuevos'}
          </span>
        </li>
        {outcome.removed > 0 && (
          <li className="text-text-secondary flex items-start gap-2">
            <Trash2 className="text-text-tertiary mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
            <span className="tabular-nums">
              {outcome.removed} {outcome.removed === 1 ? 'renglón quitado' : 'renglones quitados'} a
              mano
            </span>
          </li>
        )}
        {outcome.failed > 0 && (
          <li className="text-text-secondary flex items-start gap-2">
            <TriangleAlert className="text-destructive mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
            <span className="tabular-nums">
              {outcome.failed} {outcome.failed === 1 ? 'renglón' : 'renglones'} con error que no se
              {outcome.failed === 1 ? ' importó' : ' importaron'}
            </span>
          </li>
        )}
        {outcome.skipped.length > 0 && (
          <li className="text-text-secondary flex items-start gap-2">
            <TriangleAlert
              className="text-text-tertiary mt-0.5 size-4 shrink-0"
              strokeWidth={1.5}
            />
            <span>
              <span className="tabular-nums">{outcome.skipped.length}</span> ya existían y se
              omitieron:{' '}
              <span className="text-text-tertiary">
                {outcome.skipped
                  .slice(0, 8)
                  .map((s) => (s.folio ? `${s.name} (${s.folio})` : s.name))
                  .join(', ')}
                {outcome.skipped.length > 8 && `, y ${outcome.skipped.length - 8} más`}
              </span>
            </span>
          </li>
        )}
        {catalogs.length > 0 && (
          <li className="text-text-secondary flex items-start gap-2">
            <Check className="text-success mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
            <span>Se agregaron al catálogo: {catalogs.join(', ')}</span>
          </li>
        )}
      </ul>
    </SettingsCard>
  );
}

function columnLabel(index: number, header: string | undefined): string {
  const letter = letters(index);
  return header?.trim() ? `${letter} · ${header.trim()}` : `Columna ${letter}`;
}

function letters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rest = (n - 1) % 26;
    out = String.fromCharCode(65 + rest) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function catalogNote(types: string[], zones: string[]): string {
  const parts: string[] = [];
  if (types.length > 0) {
    parts.push(
      `${types.length === 1 ? 'un tipo de cliente' : `${types.length} tipos de cliente`} (${types.join(', ')})`,
    );
  }
  if (zones.length > 0) {
    parts.push(
      `${zones.length === 1 ? 'una zona' : `${zones.length} zonas`} (${zones.join(', ')})`,
    );
  }
  return `Al importar se agregan al catálogo ${parts.join(' y ')}.`;
}

/** Plantilla .csv con los encabezados que se reconocen solos y un ejemplo. */
function downloadTemplate() {
  const example: Record<string, string> = {
    Negocio: 'Abarrotes María',
    Encargado: 'María Pérez',
    Teléfono: '9991234567',
    Correo: 'maria@ejemplo.com',
    Dirección: 'Calle 60 #123 x 45',
    RFC: '',
    'Tipo de cliente': 'Público en general',
    Zona: 'Centro',
    Sucursal: '',
    'Límite de crédito': '5000',
    'Días de crédito': '15',
    'Ubicación (Maps)': '',
    Observaciones: 'Paga los viernes',
  };
  const header = IMPORT_FIELDS.map((f) => f.label);
  const row = header.map((h) => example[h] ?? '');
  const csv = [header, row].map((cells) => cells.map(quote).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'plantilla-clientes.csv';
  link.click();
  URL.revokeObjectURL(url);
}

function quote(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
