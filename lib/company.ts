/**
 * Datos de la empresa que se imprimen en documentos para clientes (PDF de
 * cotización, página pública). Completar teléfono y dirección con los datos
 * reales de Doña Huevos antes de la entrega; vacío = no se imprime.
 */
export const COMPANY = {
  name: 'Doña Huevos',
  phone: '',
  address: '',
  email: '',
} as const;

export function companyContactLines(): string[] {
  return [COMPANY.phone, COMPANY.email, COMPANY.address].filter((line) => line.length > 0);
}
