/**
 * Lee lo que hace falta de un XML de CFDI (3.3 o 4.0): serie y folio, fecha,
 * total, forma y método de pago, emisor, receptor y el folio fiscal del
 * timbre. Con expresiones regulares y sin DOMParser, para que el mismo código
 * corra en el navegador (llena el formulario al elegir el archivo) y en el
 * servidor (revisa que el XML sea el de la factura que se registra), como
 * `lib/import/sheet.ts`.
 */

import { normalizeFiscalUuid } from '@/lib/invoices/sat';

export type ParsedCfdi = {
  version: string | null;
  /** TipoDeComprobante: I ingreso, E egreso, P pago, T traslado, N nómina. */
  type: string | null;
  series: string | null;
  number: string | null;
  /** Fecha del comprobante tal como viene (hora local del emisor). */
  issuedAt: string | null;
  /** YYYY-MM-DD. */
  issuedOn: string | null;
  subtotal: number | null;
  total: number | null;
  currency: string | null;
  paymentForm: string | null;
  paymentMethod: string | null;
  issuer: { rfc: string | null; name: string | null };
  receiver: {
    rfc: string | null;
    name: string | null;
    cfdiUse: string | null;
    postalCode: string | null;
    regime: string | null;
  };
  /** Folio fiscal (UUID del timbre), en mayúsculas; null si no está timbrado. */
  fiscalUuid: string | null;
  stampedAt: string | null;
};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decode(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      return String.fromCodePoint(parseInt(code.slice(2), 16));
    }
    if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10));
    return ENTITIES[code.toLowerCase()] ?? all;
  });
}

/** Atributos de la etiqueta de apertura del primer elemento con ese nombre (con o sin prefijo). */
function attributesOf(xml: string, localName: string): Record<string, string> | null {
  const tag = new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${localName}(?=[\\s/>])([^>]*)>`, 'i');
  const match = tag.exec(xml);
  if (!match) return null;
  const out: Record<string, string> = {};
  const attr = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (const m of match[1]!.matchAll(attr)) {
    const name = m[1]!.includes(':') ? m[1]!.split(':').pop()! : m[1]!;
    out[name] = decode((m[2] ?? m[3] ?? '').trim());
  }
  return out;
}

const text = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

function money(v: string | undefined): number | null {
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** null si el texto no es un CFDI (no trae un `Comprobante`). */
export function parseCfdiXml(xml: string): ParsedCfdi | null {
  const clean = xml.replace(/^﻿/, '').replace(/<!--[\s\S]*?-->/g, '');
  const comprobante = attributesOf(clean, 'Comprobante');
  if (!comprobante) return null;
  const issuer = attributesOf(clean, 'Emisor') ?? {};
  const receiver = attributesOf(clean, 'Receptor') ?? {};
  const stamp = attributesOf(clean, 'TimbreFiscalDigital') ?? {};

  const issuedAt = text(comprobante.Fecha ?? comprobante.fecha);
  const issuedOn = issuedAt && /^\d{4}-\d{2}-\d{2}/.test(issuedAt) ? issuedAt.slice(0, 10) : null;
  const uuid = normalizeFiscalUuid(stamp.UUID);

  return {
    version: text(comprobante.Version ?? comprobante.version),
    type: text(comprobante.TipoDeComprobante)?.toUpperCase() ?? null,
    series: text(comprobante.Serie),
    number: text(comprobante.Folio),
    issuedAt,
    issuedOn,
    subtotal: money(comprobante.SubTotal),
    total: money(comprobante.Total),
    currency: text(comprobante.Moneda),
    paymentForm: text(comprobante.FormaPago),
    paymentMethod: text(comprobante.MetodoPago)?.toUpperCase() ?? null,
    issuer: { rfc: text(issuer.Rfc)?.toUpperCase() ?? null, name: text(issuer.Nombre) },
    receiver: {
      rfc: text(receiver.Rfc)?.toUpperCase() ?? null,
      name: text(receiver.Nombre),
      cfdiUse: text(receiver.UsoCFDI)?.toUpperCase() ?? null,
      postalCode: text(receiver.DomicilioFiscalReceptor),
      regime: text(receiver.RegimenFiscalReceptor),
    },
    fiscalUuid: uuid || null,
    stampedAt: text(stamp.FechaTimbrado),
  };
}
