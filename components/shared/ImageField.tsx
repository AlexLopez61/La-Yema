'use client';

/**
 * Campo de foto de un formulario (productos, presentaciones, clientes y
 * usuarios): miniatura, «Elegir foto» / «Cambiar» y «Quitar». La imagen se
 * reduce en el navegador (`compressImage`) para caber en el límite de las
 * Server Actions y viaja en el FormData; la acción la sube al bucket y guarda
 * solo la ruta.
 *
 * `useImageField` lleva el estado (elegida, quitada, error) y `appendTo` deja
 * en el FormData el archivo y la bandera `removeImage`, así cada formulario
 * solo decide dónde se dibuja.
 */

import * as React from 'react';
import { Camera, ImageOff, type LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { compressImage, type CompressOptions } from '@/lib/utils/image';
import { cn } from '@/lib/utils';

/** Las Server Actions aceptan 1 MB por petición; la foto reducida pesa ~200 KB. */
const MAX_BYTES = 950 * 1024;
const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export type ImageFieldState = {
  /** Lo que se muestra: la foto elegida, la guardada o nada. */
  src: string | null;
  file: Blob | null;
  removed: boolean;
  error: string | null;
  compressing: boolean;
  pick: (file: File) => Promise<void>;
  clear: () => void;
  /** Deja el archivo en `key` y, si se quitó, `removeKey=1`. */
  appendTo: (formData: FormData, key?: string, removeKey?: string) => void;
};

export function useImageField(
  current: string | null,
  { square, maxSide }: Pick<CompressOptions, 'square' | 'maxSide'> = {},
): ImageFieldState {
  const [file, setFile] = React.useState<Blob | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [removed, setRemoved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [compressing, setCompressing] = React.useState(false);

  // Solo se revocan las vistas previas locales (blob:); la URL firmada no.
  React.useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const pick = React.useCallback(
    async (chosen: File) => {
      setCompressing(true);
      setError(null);
      const blob = await compressImage(chosen, { square, maxSide });
      setCompressing(false);
      if (!TYPES.has(blob.type)) {
        setError('La imagen debe ser JPG, PNG o WebP.');
        return;
      }
      if (blob.size > MAX_BYTES) {
        setError('La imagen pesa demasiado. Intenta con otra.');
        return;
      }
      setFile(blob);
      setRemoved(false);
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(blob);
      });
    },
    [square, maxSide],
  );

  const clear = React.useCallback(() => {
    setFile(null);
    setRemoved(true);
    setError(null);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
  }, []);

  const appendTo = React.useCallback(
    (formData: FormData, key = 'image', removeKey = 'removeImage') => {
      if (file) formData.set(key, new File([file], 'imagen.jpg', { type: file.type }));
      else if (removed) formData.set(removeKey, '1');
    },
    [file, removed],
  );

  return {
    src: preview ?? (removed ? null : current),
    file,
    removed,
    error,
    compressing,
    pick,
    clear,
    appendTo,
  };
}

export function ImageField({
  field,
  alt,
  icon: Icon,
  label = 'Foto',
  hint,
  size = 'lg',
  round = false,
  className,
}: {
  field: ImageFieldState;
  /** Texto alternativo de la miniatura («Foto de Huevo blanco»). */
  alt: string;
  /** Icono de reserva mientras no hay foto. */
  icon: LucideIcon;
  label?: string;
  hint?: string;
  size?: 'lg' | 'md';
  /** Miniatura circular, como se verá el avatar de una persona. */
  round?: boolean;
  className?: string;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const box = size === 'lg' ? 'size-32' : 'size-20';

  return (
    <div className={cn('flex items-start gap-4', className)}>
      <div
        className={cn(
          'bg-bg-elevated text-text-tertiary grid shrink-0 place-items-center overflow-hidden',
          round ? 'rounded-full' : 'rounded-2xl',
          box,
        )}
      >
        {field.src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={field.src} alt={alt} className="size-full object-cover" />
        ) : (
          <Icon aria-hidden className={size === 'lg' ? 'size-10' : 'size-7'} strokeWidth={1.5} />
        )}
      </div>

      <div className="min-w-0 space-y-1.5">
        <p className="text-text-primary text-sm font-semibold">{label}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={field.compressing}
            onClick={() => inputRef.current?.click()}
          >
            <Camera className="size-3.5" strokeWidth={1.5} />
            {field.compressing ? 'Preparando…' : field.src ? 'Cambiar' : 'Elegir foto'}
          </Button>
          {field.src && (
            <Button type="button" variant="ghost" size="sm" onClick={field.clear}>
              <ImageOff className="size-3.5" strokeWidth={1.5} />
              Quitar
            </Button>
          )}
        </div>
        {field.error ? (
          <p className="text-danger-text text-sm" role="alert">
            {field.error}
          </p>
        ) : (
          hint && <p className="text-text-tertiary text-xs">{hint}</p>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Se limpia para poder volver a elegir el mismo archivo.
          e.target.value = '';
          if (file) void field.pick(file);
        }}
      />
    </div>
  );
}
