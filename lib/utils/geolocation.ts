/**
 * Ubicación del teléfono al marcar una entrega. Es opcional: sin permiso, sin
 * GPS o fuera de HTTPS devuelve null y la operación sigue igual.
 */

export type Position = { lat: number; lng: number; accuracy?: number };

export function currentPosition(timeoutMs = 6000): Promise<Position | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = (value: Position | null) => resolve(value);
    const timer = window.setTimeout(() => done(null), timeoutMs + 500);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        window.clearTimeout(timer);
        done({
          lat: Math.round(pos.coords.latitude * 1e6) / 1e6,
          lng: Math.round(pos.coords.longitude * 1e6) / 1e6,
          accuracy: Math.round(pos.coords.accuracy),
        });
      },
      () => {
        window.clearTimeout(timer);
        done(null);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}
