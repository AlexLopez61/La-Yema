/**
 * Importar clientes desde una hoja de cálculo: qué columna es cada campo, cómo
 * se normaliza cada celda y qué le pasa a cada renglón antes de guardar.
 *
 * Lo comparte la vista previa del navegador con la Server Action, para que lo
 * que se ve en pantalla sea exactamente lo que se guarda (el servidor vuelve a
 * revisar duplicados y permisos contra la base, que es la que manda).
 *
 * Decisiones de Alex (29/09/2026): un cliente que ya existe se OMITE (nunca se
 * pisa lo capturado a mano) y una zona o un tipo que no están en el catálogo se
 * CREAN al importar (quien importa necesita además `configuracion.catalogos`).
 */

import { z } from 'zod';

import { phoneDigits, searchable } from '@/lib/customers/phone';
import { rfcField } from '@/lib/customers/schemas';
import {
  nonNegativeNumber,
  optionalEmail,
  optionalPhone,
  optionalText,
  optionalUrl,
} from '@/lib/forms';

/** Cuántos renglones se mandan por llamada (cada grupo es una transacción). */
export const IMPORT_CHUNK = 500;
/** Tope de renglones por archivo: más que eso conviene partirlo. */
export const IMPORT_MAX_ROWS = 5000;

export type ImportFieldKey =
  | 'name'
  | 'contactName'
  | 'phone'
  | 'email'
  | 'address'
  | 'rfc'
  | 'customerType'
  | 'zone'
  | 'branch'
  | 'creditLimit'
  | 'creditDays'
  | 'mapsUrl'
  | 'notes';

export type ImportField = {
  key: ImportFieldKey;
  label: string;
  /** Solo el negocio es obligatorio; lo demás puede no venir en el archivo. */
  required: boolean;
  /**
   * Encabezados que se reconocen solos (sin acentos ni mayúsculas), EN ORDEN
   * DE PRIORIDAD: si el archivo trae «Negocio» y «Nombre», el cliente es el
   * negocio y la persona es el encargado (0022).
   */
  aliases: string[];
};

export const IMPORT_FIELDS: ImportField[] = [
  {
    key: 'name',
    label: 'Negocio',
    required: true,
    aliases: [
      'negocio',
      'razon social',
      'nombre comercial',
      'empresa',
      'tienda',
      'establecimiento',
      'cliente',
      'nombre del cliente',
      'nombre',
    ],
  },
  {
    key: 'contactName',
    label: 'Encargado',
    required: false,
    aliases: ['encargado', 'contacto', 'responsable', 'propietario', 'dueno', 'persona'],
  },
  {
    key: 'phone',
    label: 'Teléfono',
    required: false,
    aliases: ['telefono', 'tel', 'celular', 'movil', 'whatsapp', 'numero', 'telefono celular'],
  },
  {
    key: 'email',
    label: 'Correo',
    required: false,
    aliases: ['correo', 'email', 'e mail', 'correo electronico'],
  },
  {
    key: 'address',
    label: 'Dirección',
    required: false,
    aliases: ['direccion', 'domicilio', 'calle', 'direccion completa', 'colonia'],
  },
  { key: 'rfc', label: 'RFC', required: false, aliases: ['rfc'] },
  {
    key: 'customerType',
    label: 'Tipo de cliente',
    required: false,
    aliases: ['tipo', 'tipo de cliente', 'categoria', 'clasificacion', 'giro'],
  },
  {
    key: 'zone',
    label: 'Zona',
    required: false,
    aliases: ['zona', 'ruta', 'sector', 'reparto', 'zona de reparto'],
  },
  { key: 'branch', label: 'Sucursal', required: false, aliases: ['sucursal'] },
  {
    key: 'creditLimit',
    label: 'Límite de crédito',
    required: false,
    aliases: ['limite de credito', 'limite credito', 'credito', 'limite', 'linea de credito'],
  },
  {
    key: 'creditDays',
    label: 'Días de crédito',
    required: false,
    aliases: ['dias de credito', 'dias credito', 'plazo', 'dias', 'plazo de pago'],
  },
  {
    key: 'mapsUrl',
    label: 'Ubicación (Maps)',
    required: false,
    aliases: ['maps', 'google maps', 'ubicacion', 'mapa', 'liga', 'link', 'link de maps'],
  },
  {
    key: 'notes',
    label: 'Observaciones',
    required: false,
    aliases: ['observaciones', 'notas', 'nota', 'comentarios', 'referencias'],
  },
];

/** Columna del archivo para cada campo; null = ese campo no se importa. */
export type ImportMapping = Record<ImportFieldKey, number | null>;

export const EMPTY_MAPPING: ImportMapping = Object.fromEntries(
  IMPORT_FIELDS.map((f) => [f.key, null]),
) as ImportMapping;

/** Encabezado comparable: sin acentos, sin signos y con espacios sencillos. */
function normalizeHeader(value: string): string {
  return searchable(value)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Adivina qué columna es cada campo por el encabezado: primero los que
 * coinciden exacto con un alias, después los que lo contienen. Una columna no
 * se usa dos veces, así «Teléfono» no se lleva también «Teléfono 2».
 *
 * Los alias se prueban EN SU ORDEN, no en el de las columnas: con «Nombre» en
 * la A y «Negocio» en la B, el negocio (alias más específico) gana la B y
 * «Nombre» queda libre para el encargado.
 */
export function guessMapping(headers: string[]): ImportMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: ImportMapping = { ...EMPTY_MAPPING };
  const used = new Set<number>();

  const take = (key: ImportFieldKey, index: number) => {
    mapping[key] = index;
    used.add(index);
  };

  for (const field of IMPORT_FIELDS) {
    for (const alias of field.aliases) {
      const index = normalized.findIndex((h, i) => !used.has(i) && h === alias);
      if (index >= 0) {
        take(field.key, index);
        break;
      }
    }
  }
  for (const field of IMPORT_FIELDS) {
    if (mapping[field.key] !== null) continue;
    const index = normalized.findIndex(
      (h, i) => !used.has(i) && h && field.aliases.some((a) => h.includes(a)),
    );
    if (index >= 0) take(field.key, index);
  }
  return mapping;
}

/** ¿El primer renglón son encabezados? Lo es si reconocemos al menos uno. */
export function looksLikeHeader(row: string[]): boolean {
  const mapping = guessMapping(row);
  return Object.values(mapping).some((v) => v !== null);
}

// ---------------------------------------------------------------------------
// Normalización de celdas
// ---------------------------------------------------------------------------

/** «$1,500.00» → 1500. Cadena vacía → 0. NaN si no es un número. */
export function parseAmount(value: string): number {
  const clean = value
    .replace(/[\s$]/g, '')
    .replace(/[^\d.,-]/g, '')
    .replace(/,(?=\d{3}\b)/g, '');
  if (!clean) return 0;
  // Si quedó una coma decimal («1500,50»), pasa a punto.
  return Number(clean.replace(',', '.'));
}

const importRowSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El negocio necesita al menos 2 caracteres')
    .max(120, 'El negocio pasa de 120 caracteres'),
  contactName: optionalText(120, 'Encargado'),
  address: optionalText(200, 'Dirección'),
  branch: optionalText(80, 'Sucursal'),
  notes: optionalText(500, 'Observaciones'),
  creditLimit: nonNegativeNumber('Límite de crédito'),
  creditDays: z.coerce
    .number({ message: 'Días de crédito: escribe un número' })
    .int('Días de crédito: debe ser un entero')
    .min(0, 'Días de crédito: no puede ser negativo')
    .max(365, 'Días de crédito: máximo 365'),
});

/** Los campos que, si vienen mal, se tiran con aviso en vez de tumbar el alta. */
const softFields = [
  { key: 'phone' as const, schema: optionalPhone, message: 'el teléfono no es válido' },
  { key: 'email' as const, schema: optionalEmail, message: 'el correo no es válido' },
  { key: 'rfc' as const, schema: rfcField, message: 'el RFC no es válido' },
  { key: 'mapsUrl' as const, schema: optionalUrl, message: 'el enlace de Maps no es una liga' },
];

export type CatalogRef = { id: string; name: string };

/** Cliente ya dado de alta, para no repetirlo. */
export type ExistingCustomer = {
  id: string;
  folio: string;
  name: string;
  contactName: string | null;
  phone: string | null;
};

/** Lo que se manda a guardar por cada cliente (tipo y zona por NOMBRE). */
export type ImportRow = {
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  rfc: string | null;
  customerType: string;
  zone: string | null;
  branch: string | null;
  creditLimit: number;
  creditDays: number;
  mapsUrl: string | null;
  notes: string | null;
};

export type RowStatus = 'nuevo' | 'duplicado' | 'error';

export type PreviewRow = {
  /** Renglón del archivo tal como lo numera Excel (con el encabezado). */
  line: number;
  status: RowStatus;
  /** Negocio y encargado para pintar el renglón aunque falle. */
  name: string;
  contactName: string;
  /** Las celdas del archivo, por campo: la tabla muestra esto cuando el
   *  renglón no llegó a normalizarse. */
  values: Record<ImportFieldKey, string>;
  /** Datos listos para guardar; null cuando el renglón no se puede importar. */
  row: ImportRow | null;
  errors: string[];
  warnings: string[];
  /** Cliente que ya existía (por teléfono, o por el nombre del negocio). */
  duplicateOf: { folio: string; name: string } | null;
  /** Catálogos que habría que crear para este renglón. */
  newType: string | null;
  newZone: string | null;
};

export type PreviewOptions = {
  mapping: ImportMapping;
  /** Tipo que se pone a los que no traen tipo en el archivo. */
  defaultTypeId: string;
  customerTypes: CatalogRef[];
  zones: CatalogRef[];
  existing: ExistingCustomer[];
  /** Sin `configuracion.catalogos` no se pueden crear zonas ni tipos. */
  canCreateCatalogs: boolean;
  /** Número del primer renglón en el archivo (2 cuando hay encabezado). */
  firstLine?: number;
};

export type Preview = {
  rows: PreviewRow[];
  /** Nombres de catálogo que la importación va a dar de alta. */
  newTypes: string[];
  newZones: string[];
  counts: Record<RowStatus, number>;
};

function cell(raw: string[], index: number | null): string {
  if (index === null) return '';
  return (raw[index] ?? '').toString().trim();
}

/** Llave para comparar clientes: el teléfono manda; si no hay, el negocio. */
function dedupeKey(name: string, phone: string | null): string {
  const digits = phoneDigits(phone);
  if (digits.length >= 7) return `tel:${digits}`;
  return `nom:${searchable(name)}`;
}

/**
 * Revisa el archivo entero: normaliza cada renglón, marca los que ya existen
 * (en la base o repetidos dentro del mismo archivo) y junta los catálogos por
 * crear. No guarda nada.
 */
export function buildPreview(rows: string[][], options: PreviewOptions): Preview {
  const { mapping, customerTypes, zones, existing, canCreateCatalogs } = options;
  const typeByName = new Map(customerTypes.map((t) => [searchable(t.name), t]));
  const zoneByName = new Map(zones.map((z) => [searchable(z.name), z]));
  const defaultType = customerTypes.find((t) => t.id === options.defaultTypeId) ?? customerTypes[0];

  const seen = new Map<string, ExistingCustomer>();
  for (const c of existing) seen.set(dedupeKey(c.name, c.phone), c);

  const newTypes = new Map<string, string>();
  const newZones = new Map<string, string>();
  const out: PreviewRow[] = [];

  rows.forEach((raw, i) => {
    const line = (options.firstLine ?? 1) + i;
    if (raw.every((v) => (v ?? '').toString().trim() === '')) return;

    const values = Object.fromEntries(
      IMPORT_FIELDS.map((f) => [f.key, cell(raw, mapping[f.key])]),
    ) as Record<ImportFieldKey, string>;

    const errors: string[] = [];
    const warnings: string[] = [];

    // Un cliente sin negocio capturado se llama como su encargado, igual que
    // quedaron los clientes viejos al intercambiar las columnas en la 0022.
    const fallbackName = !values.name && Boolean(values.contactName);
    if (fallbackName) warnings.push('sin negocio: se usa el nombre del encargado');

    const parsed = importRowSchema.safeParse({
      name: fallbackName ? values.contactName : values.name,
      contactName: fallbackName ? '' : values.contactName,
      address: values.address,
      branch: values.branch,
      notes: values.notes,
      creditLimit: values.creditLimit === '' ? 0 : parseAmount(values.creditLimit),
      creditDays: values.creditDays === '' ? 0 : parseAmount(values.creditDays),
    });
    if (!parsed.success) for (const issue of parsed.error.issues) errors.push(issue.message);

    // Teléfono, correo, RFC y Maps: si vienen mal se dejan fuera con aviso, en
    // vez de perder al cliente entero por un dato secundario.
    const soft: Record<'phone' | 'email' | 'rfc' | 'mapsUrl', string | null> = {
      phone: null,
      email: null,
      rfc: null,
      mapsUrl: null,
    };
    for (const field of softFields) {
      const value = values[field.key];
      const result = field.schema.safeParse(value);
      if (result.success) soft[field.key] = (result.data as string | undefined) ?? null;
      else if (value) warnings.push(`${field.message}: se importa sin él`);
    }

    // Tipo de cliente y zona por nombre; lo que no exista se crea (si se puede).
    let typeName = defaultType?.name ?? '';
    let newType: string | null = null;
    if (values.customerType) {
      const match = typeByName.get(searchable(values.customerType));
      if (match) typeName = match.name;
      else if (canCreateCatalogs) {
        typeName = values.customerType;
        newType = values.customerType;
        newTypes.set(searchable(values.customerType), values.customerType);
      } else {
        errors.push(`El tipo «${values.customerType}» no está en el catálogo`);
      }
    } else if (!defaultType) {
      errors.push('No hay ningún tipo de cliente en el catálogo');
    }

    let zoneName: string | null = null;
    let newZone: string | null = null;
    if (values.zone) {
      const match = zoneByName.get(searchable(values.zone));
      if (match) zoneName = match.name;
      else if (canCreateCatalogs) {
        zoneName = values.zone;
        newZone = values.zone;
        newZones.set(searchable(values.zone), values.zone);
      } else {
        errors.push(`La zona «${values.zone}» no está en el catálogo`);
      }
    }

    const name = parsed.success ? parsed.data.name : values.name;
    const contactName = parsed.success ? (parsed.data.contactName ?? null) : null;
    const key = dedupeKey(name, soft.phone);
    const duplicate = errors.length === 0 ? (seen.get(key) ?? null) : null;

    const row: ImportRow | null =
      parsed.success && errors.length === 0 && !duplicate
        ? {
            name: parsed.data.name,
            contactName: parsed.data.contactName ?? null,
            phone: soft.phone,
            email: soft.email,
            address: parsed.data.address ?? null,
            rfc: soft.rfc,
            customerType: typeName,
            zone: zoneName,
            branch: parsed.data.branch ?? null,
            creditLimit: parsed.data.creditLimit,
            creditDays: parsed.data.creditDays,
            mapsUrl: soft.mapsUrl,
            notes: parsed.data.notes ?? null,
          }
        : null;

    if (row)
      seen.set(key, {
        id: '',
        folio: '',
        name: row.name,
        contactName: row.contactName,
        phone: row.phone,
      });

    out.push({
      line,
      status: errors.length > 0 ? 'error' : duplicate ? 'duplicado' : 'nuevo',
      name: name || '(sin negocio)',
      contactName: fallbackName ? '' : values.contactName,
      values,
      row,
      errors,
      warnings,
      duplicateOf: duplicate ? { folio: duplicate.folio, name: duplicate.name } : null,
      newType,
      newZone,
    });
  });

  // Un catálogo solo se crea si al final queda algún renglón que lo use.
  const usedTypes = new Set(out.filter((r) => r.row).map((r) => searchable(r.row!.customerType)));
  const usedZones = new Set(
    out.filter((r) => r.row?.zone).map((r) => searchable(r.row!.zone as string)),
  );

  return {
    rows: out,
    newTypes: [...newTypes].filter(([k]) => usedTypes.has(k)).map(([, v]) => v),
    newZones: [...newZones].filter(([k]) => usedZones.has(k)).map(([, v]) => v),
    counts: {
      nuevo: out.filter((r) => r.status === 'nuevo').length,
      duplicado: out.filter((r) => r.status === 'duplicado').length,
      error: out.filter((r) => r.status === 'error').length,
    },
  };
}

// ---------------------------------------------------------------------------
// Payload de la Server Action
// ---------------------------------------------------------------------------

export const importRowPayloadSchema = z.object({
  name: z.string().trim().min(2).max(120),
  contactName: z.string().trim().max(120).nullable(),
  phone: z.string().trim().max(20).nullable(),
  email: z.string().trim().max(160).nullable(),
  address: z.string().trim().max(200).nullable(),
  rfc: z.string().trim().max(13).nullable(),
  customerType: z.string().trim().min(2).max(60),
  zone: z.string().trim().min(2).max(60).nullable(),
  branch: z.string().trim().max(80).nullable(),
  creditLimit: z.number().min(0),
  creditDays: z.number().int().min(0).max(365),
  mapsUrl: z.string().trim().max(500).nullable(),
  notes: z.string().trim().max(500).nullable(),
});

export const importCustomersSchema = z.array(importRowPayloadSchema).min(1).max(IMPORT_CHUNK);

/** Lo que la Server Action reporta de cada grupo que guarda. */
export type ImportOutcome = {
  created: number;
  /** Los que el servidor encontró ya dados de alta (carrera con otra captura). */
  skipped: { name: string; folio: string }[];
  createdTypes: string[];
  createdZones: string[];
};
