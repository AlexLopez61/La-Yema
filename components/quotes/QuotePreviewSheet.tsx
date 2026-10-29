'use client';

/**
 * M6 · Vista previa de una cotización mientras se arma: el mismo documento que
 * recibe el cliente en su link (`QuoteDocument`), con lo que lleva el
 * formulario en ese momento. No guarda nada; el folio sale al crearla.
 */

import { CalendarClock } from 'lucide-react';

import { QuoteDocument, type QuoteDocumentData } from '@/components/quotes/QuoteDocument';
import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatDate } from '@/lib/i18n/formatters';

export function QuotePreviewSheet({
  open,
  onOpenChange,
  quote,
  validUntil,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quote: QuoteDocumentData;
  /** YYYY-MM-DD; vacío mientras no se elija. */
  validUntil: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 sm:max-w-2xl">
        <SheetHeader className="border-b px-6 py-4 pr-12">
          <SheetTitle className="text-base font-semibold">Vista previa</SheetTitle>
          <SheetDescription>
            Así la verá el cliente en su link; el PDF lleva lo mismo.
          </SheetDescription>
        </SheetHeader>
        <div className="bg-background min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto w-full max-w-[760px] space-y-4">
            <QuoteDocument
              quote={quote}
              badge={<Badge tone="neutral">Vista previa</Badge>}
              notice={
                <div className="bg-bg-base text-text-secondary flex items-center gap-2 px-5 py-2.5 text-sm sm:px-6">
                  <CalendarClock className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                  <span>
                    {validUntil
                      ? `Esta cotización vence el ${formatDate(validUntil)}.`
                      : 'Elige hasta cuándo es válida.'}
                  </span>
                </div>
              }
            />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
