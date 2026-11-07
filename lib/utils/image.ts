/**
 * Fotos tomadas con el celular: se reducen en el navegador antes de subirlas
 * (una foto de cámara pesa 3–5 MB; así queda en ~200 KB y cabe en el límite
 * de 1 MB de las Server Actions, junto con la firma).
 */

const DEFAULT_MAX_SIDE = 1280;
const DEFAULT_QUALITY = 0.8;
const DEFAULT_MAX_BYTES = 900 * 1024;

export type CompressOptions = {
  maxSide?: number;
  quality?: number;
  maxBytes?: number;
  /** Recorta el centro en cuadrado (fotos de perfil: el avatar es un círculo). */
  square?: boolean;
};

/**
 * JPEG con el lado mayor ≤ `maxSide`; si aún pesa más de `maxBytes`, baja
 * tamaño y calidad. Con `square` el resultado siempre es el recorte, aunque
 * pese más que el original. Si el navegador no puede, devuelve el archivo tal
 * cual.
 */
export async function compressImage(
  file: Blob,
  {
    maxSide = DEFAULT_MAX_SIDE,
    quality = DEFAULT_QUALITY,
    maxBytes = DEFAULT_MAX_BYTES,
    square = false,
  }: CompressOptions = {},
): Promise<Blob> {
  if (typeof window === 'undefined' || !file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    let side = maxSide;
    let q = quality;
    let best: Blob | null = square ? null : file;
    for (let attempt = 0; attempt < 4; attempt++) {
      const blob = await encode(bitmap, side, q, square);
      if (blob && (!best || blob.size < best.size)) best = blob;
      if (best && best.size <= maxBytes) break;
      side = Math.round(side * 0.8);
      q = Math.max(0.5, q - 0.1);
    }
    bitmap.close();
    return best ?? file;
  } catch {
    return file;
  }
}

async function encode(
  bitmap: ImageBitmap,
  maxSide: number,
  quality: number,
  square: boolean,
): Promise<Blob | null> {
  const width = square ? Math.min(bitmap.width, bitmap.height) : bitmap.width;
  const height = square ? width : bitmap.height;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(
    bitmap,
    (bitmap.width - width) / 2,
    (bitmap.height - height) / 2,
    width,
    height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}
