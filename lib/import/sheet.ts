/**
 * Lector de hojas de cálculo para las importaciones, sin dependencias nuevas.
 *
 * Un .xlsx es un ZIP de XML: aquí se abre el ZIP a mano (directorio central +
 * `DecompressionStream('deflate-raw')`, que traen Chrome, Safari y Node 18) y
 * se leen `sharedStrings.xml` y la primera hoja con expresiones regulares,
 * porque el XML que escribe Excel es regular y así el módulo corre igual en el
 * navegador y en una prueba de Node. También abre .csv (coma o punto y coma,
 * UTF-8 o el Latin-1 que sigue exportando Excel en Windows).
 *
 * Devuelve la hoja como matriz de texto: el significado de cada columna lo
 * decide quien importa, no el lector.
 */

export type SheetTable = {
  /** Renglones tal cual, ya recortados a la última columna con dato. */
  rows: string[][];
  /** Nombre de la hoja leída (.csv no tiene). */
  sheetName: string | null;
};

export class SheetReadError extends Error {}

const XLSX_EXT = /\.xlsx$/i;
const CSV_EXT = /\.(csv|txt)$/i;

/** Abre .xlsx o .csv y devuelve la primera hoja. */
export async function readSheet(file: File): Promise<SheetTable> {
  if (XLSX_EXT.test(file.name)) return readXlsx(await file.arrayBuffer());
  if (CSV_EXT.test(file.name))
    return { rows: parseCsv(decodeText(await file.arrayBuffer())), sheetName: null };
  if (/\.xls$/i.test(file.name)) {
    throw new SheetReadError(
      'El formato .xls es el de Excel 97. Ábrelo en Excel y guárdalo como .xlsx (o como CSV).',
    );
  }
  throw new SheetReadError('Sube un archivo .xlsx o .csv.');
}

// ---------------------------------------------------------------------------
// ZIP
// ---------------------------------------------------------------------------

type ZipEntry = { name: string; method: number; size: number; offset: number };

/** Directorio central del ZIP: nombre, método y dónde empieza cada archivo. */
function readZipDirectory(buffer: ArrayBuffer, view: DataView): ZipEntry[] {
  // El EOCD vive al final, después de un comentario de hasta 64 KB.
  const limit = Math.max(0, view.byteLength - 0xffff - 22);
  let eocd = -1;
  for (let i = view.byteLength - 22; i >= limit; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new SheetReadError('El archivo no es un .xlsx válido (no se pudo abrir).');

  const count = view.getUint16(eocd + 10, true);
  let at = view.getUint32(eocd + 16, true);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    entries.push({
      name: utf8(buffer, at + 46, nameLength),
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Contenido de una entrada del ZIP, ya inflado y decodificado como UTF-8. */
async function readZipEntry(
  buffer: ArrayBuffer,
  view: DataView,
  entry: ZipEntry | undefined,
): Promise<string> {
  if (!entry) return '';
  if (entry.size === 0xffffffff) {
    throw new SheetReadError('El archivo es demasiado grande para abrirlo aquí (ZIP64).');
  }
  // El encabezado local repite el nombre y el «extra», que pueden medir
  // distinto que en el directorio central: el dato empieza después de los dos.
  const nameLength = view.getUint16(entry.offset + 26, true);
  const extraLength = view.getUint16(entry.offset + 28, true);
  const start = entry.offset + 30 + nameLength + extraLength;
  const raw = new Uint8Array(buffer, start, entry.size);
  if (entry.method === 0) return new TextDecoder().decode(raw);
  if (entry.method !== 8)
    throw new SheetReadError('El .xlsx usa una compresión que no se puede abrir.');
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

function utf8(buffer: ArrayBuffer, at: number, length: number): string {
  return new TextDecoder().decode(new Uint8Array(buffer, at, length));
}

// ---------------------------------------------------------------------------
// XLSX
// ---------------------------------------------------------------------------

export async function readXlsx(buffer: ArrayBuffer): Promise<SheetTable> {
  const view = new DataView(buffer);
  const entries = readZipDirectory(buffer, view);
  const find = (name: string) => entries.find((e) => e.name === name);

  const workbook = await readZipEntry(buffer, view, find('xl/workbook.xml'));
  const rels = await readZipEntry(buffer, view, find('xl/_rels/workbook.xml.rels'));
  const first = firstSheet(workbook, rels);
  const sheetEntry =
    find(first.path) ??
    // Sin relaciones utilizables, la primera hoja del paquete.
    entries.find((e) => /^xl\/worksheets\/sheet\d*\.xml$/.test(e.name));
  if (!sheetEntry) throw new SheetReadError('El archivo no trae ninguna hoja.');

  const shared = sharedStrings(await readZipEntry(buffer, view, find('xl/sharedStrings.xml')));
  const rows = sheetRows(await readZipEntry(buffer, view, sheetEntry), shared);
  return { rows, sheetName: first.name };
}

/** Primera hoja del libro: su nombre y la ruta de su XML. */
function firstSheet(workbook: string, rels: string): { name: string | null; path: string } {
  const sheet = /<sheet\b[^>]*\/?>/.exec(workbook)?.[0] ?? '';
  const name = attr(sheet, 'name');
  const rid = attr(sheet, 'r:id');
  if (rid) {
    const re = new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*>`);
    const target = attr(re.exec(rels)?.[0] ?? '', 'Target');
    if (target) {
      const clean = target.replace(/^\/?xl\//, '').replace(/^\//, '');
      return { name, path: `xl/${clean}` };
    }
  }
  return { name, path: 'xl/worksheets/sheet1.xml' };
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`${name}="([^"]*)"`).exec(tag);
  return m?.[1] === undefined ? null : unescapeXml(m[1]);
}

/** Texto de cada `<si>` (concatena los `<t>` de un texto con formatos). */
function sharedStrings(xml: string): string[] {
  if (!xml) return [];
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, inner]) => textOf(inner ?? ''));
}

function textOf(fragment: string): string {
  // `rPh` es la lectura fonética del japonés: su texto no es el del valor.
  const clean = fragment.replace(/<rPh[\s\S]*?<\/rPh>/g, '');
  return [...clean.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
    .map(([, t]) => unescapeXml(t ?? ''))
    .join('');
}

/** Renglones de la hoja, respetando columnas vacías y saltos de renglón. */
function sheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const [, open, inner] of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const at = Number(attr(open ?? '', 'r') ?? '0');
    const cells: string[] = [];
    for (const [, cellOpen, cellInner] of (inner ?? '').matchAll(
      /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g,
    )) {
      const index = columnIndex(attr(cellOpen ?? '', 'r'));
      const value = cellValue(cellOpen ?? '', cellInner ?? '', shared);
      const column = index >= 0 ? index : cells.length;
      while (cells.length < column) cells.push('');
      cells[column] = value;
    }
    // Un renglón `r="7"` después del 4 deja tres vacíos en medio.
    if (at > 0) while (rows.length < at - 1) rows.push([]);
    rows.push(trimEnd(cells));
  }
  return rows;
}

function cellValue(open: string, inner: string, shared: string[]): string {
  const type = attr(open, 't');
  if (type === 'inlineStr') return textOf(inner);
  const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
  if (v === undefined) return type === 'str' ? textOf(inner) : '';
  const value = unescapeXml(v);
  if (type === 's') return shared[Number(value)] ?? '';
  if (type === 'b') return value === '1' ? 'VERDADERO' : 'FALSO';
  if (type === 'e') return '';
  return value;
}

/** «B» → 1, «AA» → 26. -1 si la celda no dice su columna. */
function columnIndex(ref: string | null): number {
  const letters = /^([A-Z]+)/.exec(ref ?? '')?.[1];
  if (!letters) return -1;
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, '&');
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** UTF-8, y si sale basura (Excel de Windows todavía exporta Latin-1), 1252. */
function decodeText(buffer: ArrayBuffer): string {
  const utf = new TextDecoder('utf-8').decode(buffer);
  if (!utf.includes('�')) return utf;
  return new TextDecoder('windows-1252').decode(buffer);
}

/** CSV con comillas, saltos dentro de celda y separador automático. */
export function parseCsv(text: string): string[][] {
  const body = text.replace(/^﻿/, '');
  const separator = guessSeparator(body);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"') {
        if (body[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === separator) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && body[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(trimEnd(row));
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length > 0) {
    row.push(cell);
    rows.push(trimEnd(row));
  }
  return rows;
}

/** El separador es el que más aparece fuera de comillas en el encabezado. */
function guessSeparator(text: string): string {
  const head = text.slice(0, 4000).split(/\r?\n/)[0] ?? '';
  const outside = head.replace(/"[^"]*"/g, '');
  const counts = [',', ';', '\t'].map((s) => [s, outside.split(s).length - 1] as const);
  const [separator, hits] = counts.sort((a, b) => b[1] - a[1])[0] ?? [',', 0];
  return hits > 0 ? separator : ',';
}

/** Quita las columnas vacías del final, que Excel exporta de sobra. */
function trimEnd(cells: string[]): string[] {
  const out = [...cells];
  while (out.length > 0 && (out[out.length - 1] ?? '').trim() === '') out.pop();
  return out;
}
