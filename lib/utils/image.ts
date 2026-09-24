/**
 * Fotos tomadas con el celular: se reducen en el navegador antes de subirlas
 * (una foto de cámara pesa 3–5 MB; así queda en ~200 KB y cabe en el límite
 * de 1 MB de las Server Actions, junto con la firma).
 */

const DEFAULT_MAX_SIDE = 1280;
const DEFAULT_QUALITY = 0.8;
const DEFAULT_MAX_BYTES = 900 * 1024;

/**
 * JPEG con el lado mayor ≤ `maxSide`; si aún pesa más de `maxBytes`, baja
 * tamaño y calidad. Si el navegador no puede, devuelve el archivo tal cual.
 */
export async function compressImage(
  file: Blob,
  { maxSide = DEFAULT_MAX_SIDE, quality = DEFAULT_QUALITY, maxBytes = DEFAULT_MAX_BYTES } = {},
): Promise<Blob> {
  if (typeof window === 'undefined' || !file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    let side = maxSide;
    let q = quality;
    let best: Blob = file;
    for (let attempt = 0; attempt < 4; attempt++) {
      const blob = await encode(bitmap, side, q);
      if (blob && blob.size < best.size) best = blob;
      if (best.size <= maxBytes) break;
      side = Math.round(side * 0.8);
      q = Math.max(0.5, q - 0.1);
    }
    bitmap.close();
    return best;
  } catch {
    return file;
  }
}

async function encode(bitmap: ImageBitmap, maxSide: number, quality: number): Promise<Blob | null> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}
