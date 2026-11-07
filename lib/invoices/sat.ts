/**
 * Catálogos del SAT que usa el módulo de Facturas (CFDI 4.0). La app no
 * timbra: los catálogos sirven para capturar los datos fiscales del cliente,
 * leer el XML de una factura y decir con palabras lo que trae.
 */

export type Persona = 'fisica' | 'moral';

/** Persona por el largo del RFC: 13 caracteres física, 12 moral. */
export function personaOfRfc(rfc: string | null | undefined): Persona | null {
  const clean = (rfc ?? '').trim().toUpperCase();
  if (/^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/.test(clean)) return 'fisica';
  if (/^[A-ZÑ&]{3}\d{6}[A-Z0-9]{3}$/.test(clean)) return 'moral';
  return null;
}

/** RFC genéricos: público en general y extranjeros. */
export const GENERIC_RFCS = ['XAXX010101000', 'XEXX010101000'] as const;

export function isGenericRfc(rfc: string | null | undefined): boolean {
  return (GENERIC_RFCS as readonly string[]).includes((rfc ?? '').trim().toUpperCase());
}

/** c_RegimenFiscal, con a qué persona aplica. */
export const TAX_REGIMES: ReadonlyArray<{
  code: string;
  label: string;
  fisica: boolean;
  moral: boolean;
}> = [
  { code: '601', label: 'General de Ley Personas Morales', fisica: false, moral: true },
  { code: '603', label: 'Personas Morales con Fines no Lucrativos', fisica: false, moral: true },
  {
    code: '605',
    label: 'Sueldos y Salarios e Ingresos Asimilados a Salarios',
    fisica: true,
    moral: false,
  },
  { code: '606', label: 'Arrendamiento', fisica: true, moral: false },
  {
    code: '607',
    label: 'Régimen de Enajenación o Adquisición de Bienes',
    fisica: true,
    moral: false,
  },
  { code: '608', label: 'Demás ingresos', fisica: true, moral: false },
  {
    code: '610',
    label: 'Residentes en el Extranjero sin Establecimiento Permanente en México',
    fisica: true,
    moral: true,
  },
  {
    code: '611',
    label: 'Ingresos por Dividendos (socios y accionistas)',
    fisica: true,
    moral: false,
  },
  {
    code: '612',
    label: 'Personas Físicas con Actividades Empresariales y Profesionales',
    fisica: true,
    moral: false,
  },
  { code: '614', label: 'Ingresos por intereses', fisica: true, moral: false },
  {
    code: '615',
    label: 'Régimen de los ingresos por obtención de premios',
    fisica: true,
    moral: false,
  },
  { code: '616', label: 'Sin obligaciones fiscales', fisica: true, moral: false },
  {
    code: '620',
    label: 'Sociedades Cooperativas de Producción que optan por diferir sus ingresos',
    fisica: false,
    moral: true,
  },
  { code: '621', label: 'Incorporación Fiscal', fisica: true, moral: false },
  {
    code: '622',
    label: 'Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras',
    fisica: false,
    moral: true,
  },
  { code: '623', label: 'Opcional para Grupos de Sociedades', fisica: false, moral: true },
  { code: '624', label: 'Coordinados', fisica: false, moral: true },
  {
    code: '625',
    label: 'Actividades Empresariales con ingresos a través de Plataformas Tecnológicas',
    fisica: true,
    moral: false,
  },
  { code: '626', label: 'Régimen Simplificado de Confianza', fisica: true, moral: true },
];

export function regimesFor(rfc: string | null | undefined) {
  const persona = personaOfRfc(rfc);
  if (!persona) return TAX_REGIMES;
  return TAX_REGIMES.filter((r) => r[persona]);
}

export function regimeLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  const found = TAX_REGIMES.find((r) => r.code === code);
  return found ? `${found.code} · ${found.label}` : code;
}

/**
 * c_UsoCFDI que tienen sentido al comprar huevo y miel. Los de inversiones y
 * deducciones personales no aplican a esta venta.
 */
export const CFDI_USES: ReadonlyArray<{ code: string; label: string; hint: string }> = [
  { code: 'G01', label: 'Adquisición de mercancías', hint: 'Lo revende: tiendas y abarrotes' },
  { code: 'G03', label: 'Gastos en general', hint: 'Lo usa en su negocio: restaurantes, cocinas' },
  { code: 'S01', label: 'Sin efectos fiscales', hint: 'No lo deduce' },
];

export function cfdiUseLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  const found = CFDI_USES.find((u) => u.code === code);
  return found ? `${found.code} · ${found.label}` : code;
}

/** c_FormaPago: las que se usan aquí más las que pueden venir en un XML. */
export const PAYMENT_FORMS: ReadonlyArray<{ code: string; label: string; common: boolean }> = [
  { code: '01', label: 'Efectivo', common: true },
  { code: '02', label: 'Cheque nominativo', common: false },
  { code: '03', label: 'Transferencia electrónica', common: true },
  { code: '04', label: 'Tarjeta de crédito', common: true },
  { code: '05', label: 'Monedero electrónico', common: false },
  { code: '06', label: 'Dinero electrónico', common: false },
  { code: '08', label: 'Vales de despensa', common: false },
  { code: '28', label: 'Tarjeta de débito', common: true },
  { code: '29', label: 'Tarjeta de servicios', common: false },
  { code: '30', label: 'Aplicación de anticipos', common: false },
  { code: '99', label: 'Por definir', common: true },
];

export function paymentFormLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  const found = PAYMENT_FORMS.find((f) => f.code === code);
  return found ? `${found.code} · ${found.label}` : code;
}

export type PaymentMethodCode = 'PUE' | 'PPD';

export const PAYMENT_METHOD_CODES: ReadonlyArray<{
  code: PaymentMethodCode;
  label: string;
  hint: string;
}> = [
  { code: 'PUE', label: 'PUE · Una sola exhibición', hint: 'Ya está pagada' },
  { code: 'PPD', label: 'PPD · En parcialidades o diferido', hint: 'Se paga después' },
];

export function isPaymentMethodCode(value: string | null | undefined): value is PaymentMethodCode {
  return value === 'PUE' || value === 'PPD';
}

/** Motivos de cancelación del SAT. */
export const CANCEL_REASONS = ['01', '02', '03', '04'] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

export const CANCEL_REASON_LABEL: Record<CancelReason, string> = {
  '01': 'Con errores, con relación (se sustituye por otra)',
  '02': 'Con errores, sin relación',
  '03': 'No se llevó a cabo la operación',
  '04': 'Operación nominativa en una factura global',
};

export function isCancelReason(value: string | null | undefined): value is CancelReason {
  return (CANCEL_REASONS as readonly string[]).includes(value ?? '');
}

/** El folio fiscal (UUID del timbre), siempre en mayúsculas. */
export const FISCAL_UUID_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;

export function normalizeFiscalUuid(value: string | null | undefined): string {
  return (value ?? '').trim().toUpperCase();
}
