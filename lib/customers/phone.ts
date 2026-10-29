/**
 * Teléfonos de clientes: se guardan como se capturan, pero se comparan por sus
 * dígitos (sin lada de país), así «999 123 4567», «+52 999-123-4567» y
 * «9991234567» son el mismo número.
 */

/** Solo dígitos, sin el 52 (o 521) de México al frente. */
export function phoneDigits(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('521')) return digits.slice(3);
  if (digits.length === 12 && digits.startsWith('52')) return digits.slice(2);
  return digits;
}

/** «999 123 4567» para 10 dígitos; si no, tal como viene. */
export function formatPhone(value: string | null | undefined): string {
  const digits = phoneDigits(value);
  if (digits.length === 10) return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  return value ?? '';
}

/** wa.me con el mensaje escrito; null si el teléfono no es de 10 dígitos. */
export function whatsappUrl(phone: string | null, text: string): string | null {
  const digits = phoneDigits(phone);
  if (digits.length !== 10) return null;
  return `https://wa.me/52${digits}?text=${encodeURIComponent(text)}`;
}

/** Minúsculas y sin acentos, para buscar por nombre. */
export function searchable(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** Lo escrito parece un teléfono: tres o más dígitos y nada más que dígitos y separadores. */
export function looksLikePhone(query: string): boolean {
  return /^[+\d\s().-]+$/.test(query.trim()) && query.replace(/\D/g, '').length >= 3;
}

/**
 * ¿El cliente coincide con lo escrito? Por teléfono (cualquier parte de los
 * dígitos, incluidos los últimos 4) o por el negocio, su encargado o el folio.
 */
export function customerMatches(
  query: string,
  c: { name: string; contactName: string | null; phone: string | null; folio: string },
): boolean {
  const q = query.trim();
  if (!q) return true;
  if (looksLikePhone(q)) {
    const digits = phoneDigits(q);
    return digits.length > 0 && phoneDigits(c.phone).includes(digits);
  }
  const needle = searchable(q);
  return `${searchable(c.name)} ${searchable(c.contactName)} ${searchable(c.folio)}`.includes(
    needle,
  );
}
