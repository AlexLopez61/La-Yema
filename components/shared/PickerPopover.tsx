'use client';

/**
 * Combobox con buscador (cmdk): un campo que abre una lista con su buscador.
 *
 * En escritorio es un `Popover` anclado al campo. En celular (por debajo de
 * `md`) es una hoja propia (Alex, 11/11/2026). Con el teclado arriba un popover
 * ya no tenía dónde abrirse: Radix lo volteaba encima del campo, con el
 * buscador fuera de la pantalla, y al bajar el teclado la lista brincaba de
 * lugar justo cuando se iba a tocar una opción. La hoja va pegada arriba y mide
 * lo que de verdad se ve (`useVisualViewport`): con el teclado arriba se encoge
 * hasta él sin moverse de su lugar, así lo que se toca no brinca. No levanta el
 * teclado al abrir (como la hoja del «+» de la barra inferior): la lista ya se
 * ve completa y basta tocar una opción; tocar el buscador lo sube.
 *
 * Los hijos son el `Command` de siempre (`CommandInput` + `CommandList`, con
 * las clases de escritorio que ya traían): en la hoja la lista crece hasta el
 * borde de abajo con su propio scroll, el buscador y cada opción toman los
 * 44 px táctiles del kit y, con el teclado arriba, la lista deja aire al final
 * para que la última opción salga de abajo de la barra flotante de Safari.
 */

import * as React from 'react';
import { X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { useVisualViewport } from '@/hooks/use-visual-viewport';
import { cn } from '@/lib/utils';

const SHEET_COMMAND_CLASS = [
  '[&_[data-slot=command]]:min-h-0 [&_[data-slot=command]]:flex-1 [&_[data-slot=command]]:rounded-none [&_[data-slot=command]]:bg-transparent',
  '[&_[data-slot=command-input-wrapper]]:h-11 [&_[data-slot=command-input-wrapper]]:px-4',
  '[&_[data-slot=command-list]]:max-h-none [&_[data-slot=command-list]]:flex-1 [&_[data-slot=command-list]]:overscroll-contain',
  '[&_[data-slot=command-item]]:min-h-11',
].join(' ');

type PickerPopoverProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** El campo que abre la lista; se monta con `asChild`. */
  trigger: React.ReactElement;
  /** Título de la hoja en celular: «Agregar producto», «Elegir cliente». */
  title: string;
  /** Para lectores de pantalla, en la hoja. */
  description?: string;
  /** Clases del popover de escritorio (ancho y relleno). */
  className?: string;
  align?: 'start' | 'center' | 'end';
  onCloseAutoFocus?: (event: Event) => void;
  /** El `Command` con su buscador y su lista. */
  children: React.ReactNode;
};

export function PickerPopover({
  open,
  onOpenChange,
  trigger,
  title,
  description = 'Busca o toca una opción de la lista.',
  className,
  align = 'start',
  onCloseAutoFocus,
  children,
}: PickerPopoverProps) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <PickerSheetContent
          title={title}
          description={description}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          {children}
        </PickerSheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align} className={className} onCloseAutoFocus={onCloseAutoFocus}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

function PickerSheetContent({
  title,
  description,
  onCloseAutoFocus,
  children,
}: {
  title: string;
  description: string;
  onCloseAutoFocus?: (event: Event) => void;
  children: React.ReactNode;
}) {
  const viewport = useVisualViewport();
  const closeRef = React.useRef<HTMLButtonElement>(null);
  // Con el teclado arriba (y sin zoom de por medio) la hoja va del borde de
  // arriba de lo visible hasta el teclado; sin teclado la acomodan las clases.
  const fit = viewport !== null && viewport.keyboard && viewport.scale <= 1.01;

  return (
    <SheetContent
      side="bottom"
      showCloseButton={false}
      // Abrir la lista no sube el teclado: el foco entra a la hoja por «Cerrar»
      // y no por el buscador, que se toca si hace falta.
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        closeRef.current?.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      // El fondo del popover (nivel 4): la hoja es la misma lista de escritorio,
      // con su resaltado y sus miniaturas tal cual.
      className={cn(
        'bg-popover top-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] gap-0 p-0',
        SHEET_COMMAND_CLASS,
        fit && '[&_[data-slot=command-list]]:pb-14',
      )}
      style={
        fit
          ? { top: viewport.top + 8, bottom: 'auto', height: Math.max(viewport.height - 16, 160) }
          : undefined
      }
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 pr-1 pl-4">
        <SheetTitle className="truncate text-sm">{title}</SheetTitle>
        <SheetClose asChild>
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Cerrar"
            className="text-muted-foreground hover:text-foreground size-11"
          >
            <X className="size-4" strokeWidth={1.5} />
          </Button>
        </SheetClose>
      </div>
      <SheetDescription className="sr-only">{description}</SheetDescription>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </SheetContent>
  );
}
