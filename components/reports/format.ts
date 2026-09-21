/**
 * Reportes · utilidades de texto compartidas por los paneles (no es un molde):
 * conteos con su sustantivo en singular o plural y porcentajes «62 %».
 */

import { formatNumber } from '@/lib/i18n/formatters';

/** «1 venta» · «12 ventas». */
export function countLabel(n: number, singular: string, plural: string): string {
  return `${formatNumber(n)} ${n === 1 ? singular : plural}`;
}

/** Parte del total como «62 %» (entero; 0 % si no hay total). */
export function percentOf(part: number, total: number): string {
  return `${total > 0 ? Math.round((part / total) * 100) : 0} %`;
}
