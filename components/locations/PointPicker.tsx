'use client';

/**
 * Las cuatro maneras de conseguir el punto de una dirección, en orden de lo que
 * pasa de verdad en La Yema:
 *
 *   1. El GPS con el que el repartidor entregó (si lo hay): un toque.
 *   2. Pegar lo que compartió el cliente por WhatsApp, incluido el link corto
 *      `maps.app.goo.gl` que antes se guardaba y nunca aparecía en el mapa (lo
 *      resuelve el servidor).
 *   3. Buscar la dirección escrita (OpenStreetMap).
 *   4. Estar ahí y usar «mi ubicación».
 *
 * Marcar el punto tocando el mapa lo maneja la vista; aquí solo se anuncia.
 */

import { Check, Crosshair, Link2, LocateFixed, MapPin, Search, Truck, X } from 'lucide-react';
import * as React from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { resolveMapLinkAction, searchPlacesAction } from '@/lib/locations/actions';
import {
  formatPoint,
  sourceLabel,
  type Coordinates,
  type LocationSource,
  type PlaceResult,
} from '@/lib/locations/model';
import { formatDate } from '@/lib/i18n/formatters';

export type PointSuggestion = { point: Coordinates; at: string; folio: string };

export function PointPicker({
  point,
  source,
  suggestion,
  disabled = false,
  onPoint,
}: {
  point: Coordinates | null;
  source: LocationSource | null;
  suggestion?: PointSuggestion | null;
  disabled?: boolean;
  onPoint: (point: Coordinates | null, source: LocationSource) => void;
}) {
  const [link, setLink] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [results, setResults] = React.useState<PlaceResult[] | null>(null);
  const [mode, setMode] = React.useState<'link' | 'buscar' | null>(null);
  const [busy, setBusy] = React.useState<'link' | 'buscar' | 'gps' | null>(null);
  const [error, setError] = React.useState('');

  function apply(next: Coordinates, from: LocationSource) {
    onPoint(next, from);
    setError('');
    setLink('');
    setResults(null);
    setQuery('');
    setMode(null);
  }

  async function applyLink() {
    if (!link.trim()) return;
    setBusy('link');
    setError('');
    const result = await resolveMapLinkAction(link);
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    apply(result.data.point, 'link');
  }

  // Sin <form>: este bloque vive DENTRO del formulario del editor y un form
  // anidado es HTML inválido (rompía la hidratación y el Enter guardaba la
  // dirección en vez de buscar).
  async function search() {
    if (query.trim().length < 4) {
      setError('Escribe al menos cuatro letras de la dirección.');
      return;
    }
    setBusy('buscar');
    setError('');
    const result = await searchPlacesAction(query);
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setResults(result.data.results);
  }

  async function useMyLocation() {
    setBusy('gps');
    setError('');
    const { currentPosition } = await import('@/lib/utils/geolocation');
    const position = await currentPosition();
    setBusy(null);
    if (!position) {
      setError('No pudimos obtener tu ubicación. Permite el acceso o marca el punto en el mapa.');
      return;
    }
    apply({ lat: position.lat, lng: position.lng }, 'gps');
  }

  return (
    <div className="space-y-3">
      <div className="bg-muted flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5">
        <p className="text-sm">
          {point ? (
            <>
              <MapPin aria-hidden className="text-soft-foreground mr-1.5 inline size-3.5" />
              <span className="tabular-nums">{formatPoint(point)}</span>
              <span className="text-muted-foreground"> · {sourceLabel(source)}</span>
            </>
          ) : (
            <span className="text-muted-foreground">
              Sin punto. Toca el mapa o usa una de estas opciones.
            </span>
          )}
        </p>
        {point && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => onPoint(null, 'mapa')}
          >
            <X aria-hidden className="size-3.5" />
            Quitar
          </Button>
        )}
      </div>

      {suggestion && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => apply(suggestion.point, 'entrega')}
          className="bg-info-dot/10 hover:bg-info-dot/15 focus-visible:shadow-focus flex w-full cursor-pointer items-start gap-2.5 rounded-xl p-3 text-left outline-none transition-colors"
        >
          <Truck aria-hidden className="text-info-text mt-0.5 size-4 shrink-0" />
          <span className="text-sm">
            <span className="font-medium">Aquí entregó el repartidor</span>
            <span className="text-muted-foreground block text-xs">
              {suggestion.folio} · {formatDate(suggestion.at)} · toca para usar esta ubicación
            </span>
          </span>
          <Check aria-hidden className="text-info-text ml-auto size-4 shrink-0" />
        </button>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-pressed={mode === 'link'}
          onClick={() => {
            setMode(mode === 'link' ? null : 'link');
            setError('');
          }}
        >
          <Link2 aria-hidden className="size-3.5" />
          Pegar link
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          aria-pressed={mode === 'buscar'}
          onClick={() => {
            setMode(mode === 'buscar' ? null : 'buscar');
            setError('');
          }}
        >
          <Search aria-hidden className="size-3.5" />
          Buscar dirección
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || busy === 'gps'}
          onClick={useMyLocation}
        >
          <LocateFixed aria-hidden className="size-3.5" />
          {busy === 'gps' ? 'Obteniendo…' : 'Mi ubicación'}
        </Button>
      </div>

      {mode === 'link' && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-2">
            <Input
              autoFocus
              aria-label="Link de Google Maps o coordenadas"
              className="min-w-40 flex-1"
              placeholder="https://maps.app.goo.gl/… o 19.4326, -99.1332"
              value={link}
              disabled={disabled || busy === 'link'}
              onChange={(event) => setLink(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void applyLink();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={disabled || busy === 'link' || !link.trim()}
              onClick={applyLink}
            >
              {busy === 'link' ? 'Abriendo…' : 'Usar punto'}
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            Sirve el link corto que comparte el teléfono: lo abrimos para sacar el punto.
          </p>
        </div>
      )}

      {mode === 'buscar' && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Input
              autoFocus
              aria-label="Dirección a buscar"
              className="min-w-40 flex-1"
              placeholder="Av. Juárez 120, Salamanca"
              value={query}
              disabled={disabled || busy === 'buscar'}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void search();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={disabled || busy === 'buscar'}
              onClick={search}
            >
              {busy === 'buscar' ? 'Buscando…' : 'Buscar'}
            </Button>
          </div>
          {results?.length === 0 && (
            <p className="text-muted-foreground text-xs">
              No encontramos esa dirección. Prueba con la calle y la ciudad, o marca el punto en el
              mapa.
            </p>
          )}
          {results && results.length > 0 && (
            <ul aria-label="Resultados de la búsqueda" className="space-y-1">
              {results.map((place) => (
                <li key={`${place.point.lat},${place.point.lng}`}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => apply(place.point, 'busqueda')}
                    className="hover:bg-muted focus-visible:shadow-focus flex w-full cursor-pointer items-start gap-2 rounded-lg p-2 text-left outline-none transition-colors"
                  >
                    <Crosshair aria-hidden className="text-muted-foreground mt-0.5 size-3.5" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{place.name}</span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {place.detail}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-muted-foreground text-xs">Búsqueda de OpenStreetMap.</p>
        </div>
      )}

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
