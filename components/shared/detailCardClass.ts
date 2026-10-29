/**
 * Contenedor de vista (nivel 3 de la escala de elevación): fondo `card`,
 * `rounded-2xl`, sin borde ni sombra en los dos temas.
 *
 * Vive fuera de `DetailCard.tsx` porque ese archivo es `'use client'`: una
 * página de servidor que importaba la constante de ahí recibía una referencia
 * de cliente en lugar del texto, `cn` la descartaba y la tarjeta se quedaba sin
 * fondo (la página pública de la cotización, 28/10/2026).
 */
export const DETAIL_CARD_CLASS = 'bg-card rounded-2xl shadow-none';
