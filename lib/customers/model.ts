/**
 * Piezas de clientes compartidas por servidor y cliente (las consultas viven
 * en `queries.ts`, que es `server-only`).
 */

/** Bucket privado de la 0020: `cliente/<id>/imagen-<uuid>.jpg`. */
export const CUSTOMER_BUCKET = 'clientes';
