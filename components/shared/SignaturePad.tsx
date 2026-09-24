'use client';

/**
 * Panel de firma con el dedo o el mouse (pointer events). En pantalla dibuja
 * con el color del texto del tema; al exportar redibuja los trazos en tinta
 * oscura sobre fondo transparente para que la firma se lea en el PDF impreso.
 */

import * as React from 'react';
import { Eraser } from 'lucide-react';

import { cn } from '@/lib/utils';

type Point = { x: number; y: number };

export type SignaturePadHandle = {
  /** PNG de la firma, o null si está vacía. */
  toBlob: () => Promise<Blob | null>;
  clear: () => void;
};

/** Tinta del documento impreso (fuera del sistema de tokens, como el PDF). */
const PRINT_INK = '#171717';

export function SignaturePad({
  ref,
  onChange,
  invalid = false,
  className,
}: {
  ref?: React.Ref<SignaturePadHandle>;
  onChange?: (hasInk: boolean) => void;
  invalid?: boolean;
  className?: string;
}) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const strokes = React.useRef<Point[][]>([]);
  const drawing = React.useRef(false);
  const [hasInk, setHasInk] = React.useState(false);

  const redraw = React.useCallback(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.strokeStyle = getComputedStyle(el).color;
    paint(ctx, strokes.current);
  }, []);

  // El lienzo mide lo que mide su caja (y se redibuja al cambiar de tamaño).
  React.useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      const rect = el.getBoundingClientRect();
      el.width = Math.round(rect.width * ratio);
      el.height = Math.round(rect.height * ratio);
      redraw();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [redraw]);

  const update = React.useCallback(
    (next: boolean) => {
      setHasInk(next);
      onChange?.(next);
    },
    [onChange],
  );

  const clear = React.useCallback(() => {
    strokes.current = [];
    redraw();
    update(false);
  }, [redraw, update]);

  React.useImperativeHandle(
    ref,
    () => ({
      clear,
      toBlob: async () => {
        const el = canvas.current;
        if (!el || strokes.current.length === 0) return null;
        const out = document.createElement('canvas');
        const rect = el.getBoundingClientRect();
        out.width = Math.round(rect.width * 2);
        out.height = Math.round(rect.height * 2);
        const ctx = out.getContext('2d');
        if (!ctx) return null;
        ctx.scale(2, 2);
        ctx.strokeStyle = PRINT_INK;
        paint(ctx, strokes.current);
        return new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
      },
    }),
    [clear],
  );

  function pointFrom(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  return (
    <div className={cn('space-y-2', className)}>
      <div
        className={cn(
          'bg-bg-base relative h-44 overflow-hidden rounded-lg border border-dashed transition-colors duration-150',
          invalid ? 'border-danger' : 'border-border-default',
        )}
      >
        <canvas
          ref={canvas}
          aria-label="Firma de quien recibe"
          role="img"
          className="text-text-primary absolute inset-0 size-full cursor-crosshair touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drawing.current = true;
            strokes.current.push([pointFrom(e)]);
            redraw();
          }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            strokes.current[strokes.current.length - 1]!.push(pointFrom(e));
            redraw();
          }}
          onPointerUp={() => {
            if (!drawing.current) return;
            drawing.current = false;
            if (!hasInk) update(true);
          }}
          onPointerCancel={() => {
            drawing.current = false;
          }}
        />
        {!hasInk && (
          <span className="text-text-disabled pointer-events-none absolute inset-x-0 bottom-9 text-center text-sm">
            Firme aquí
          </span>
        )}
        <span
          aria-hidden
          className="border-border-default pointer-events-none absolute inset-x-6 bottom-8 border-b"
        />
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={clear}
          className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus inline-flex cursor-pointer items-center gap-1.5 rounded-sm text-sm outline-none"
        >
          <Eraser className="size-3.5" strokeWidth={1.5} />
          Borrar firma
        </button>
      </div>
    </div>
  );
}

function paint(ctx: CanvasRenderingContext2D, strokes: Point[][]) {
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    ctx.beginPath();
    ctx.moveTo(stroke[0]!.x, stroke[0]!.y);
    if (stroke.length === 1) ctx.lineTo(stroke[0]!.x + 0.1, stroke[0]!.y + 0.1);
    for (let i = 1; i < stroke.length; i++) ctx.lineTo(stroke[i]!.x, stroke[i]!.y);
    ctx.stroke();
  }
}
