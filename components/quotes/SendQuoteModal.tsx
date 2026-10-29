'use client';

/**
 * M8 · Enviar una cotización. El mensaje llega escrito con el link al final
 * (se puede cambiar) y el celular es el del cliente (se puede cambiar por otro
 * contacto). La primaria abre WhatsApp con todo listo; también se puede copiar
 * el link, ver el PDF o, en el teléfono, usar la hoja de compartir del
 * sistema. Desde el link el cliente la ve, descarga el PDF y la acepta.
 * Mandarla la marca como enviada (`onSent`).
 */

import * as React from 'react';
import { Copy, FileText, MessageCircle, Send, Share2 } from 'lucide-react';
import { toast } from 'sonner';

import { Field, StepCard } from '@/components/shared/StepCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NajaModal } from '@/components/ui/naja-modal';
import { Textarea } from '@/components/ui/textarea';
import { COMPANY } from '@/lib/company';
import { formatPhone, phoneDigits } from '@/lib/customers/phone';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import type { QuoteRow } from '@/lib/quotes/model';

const FORM_ID = 'send-quote-form';

/** Link público de la cotización (`/c/<token>`), con el dominio en el que se está. */
export function publicQuoteUrl(quote: Pick<QuoteRow, 'publicToken'>): string {
  return `${window.location.origin}/c/${quote.publicToken}`;
}

/** El mensaje de WhatsApp: saluda al encargado por su nombre y cierra con el link. */
export function quoteMessage(quote: QuoteRow, url: string): string {
  const firstName = quote.customer.contactName?.trim().split(/\s+/)[0];
  return [
    `Hola ${firstName || quote.customer.name}, te comparto la cotización ${quote.folio} de ${COMPANY.name} por ${formatCurrency(quote.total)}, válida hasta el ${formatDate(quote.validUntil)}.`,
    `Aquí la puedes ver y aceptar: ${url}`,
  ].join('\n\n');
}

export function SendQuoteModal({
  quote,
  onOpenChange,
  onSent,
}: {
  /** null = cerrado. */
  quote: QuoteRow | null;
  onOpenChange: (open: boolean) => void;
  /** Se mandó (WhatsApp, link copiado o compartida): la marca como enviada. */
  onSent: (quote: QuoteRow) => void;
}) {
  return (
    <NajaModal
      open={quote !== null}
      onOpenChange={onOpenChange}
      size="md"
      headerAlign="center"
      footerMuted
      icon={Send}
      title="Enviar cotización"
      description={
        quote
          ? `${quote.folio} · ${quote.customer.name} · ${formatCurrency(quote.total)}`
          : undefined
      }
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
          <Button type="submit" form={FORM_ID}>
            <MessageCircle className="size-3.5" strokeWidth={1.5} />
            Abrir WhatsApp
          </Button>
        </>
      }
    >
      {quote && (
        <SendForm
          key={quote.id}
          quote={quote}
          onSent={() => onSent(quote)}
          onDone={() => onOpenChange(false)}
        />
      )}
    </NajaModal>
  );
}

function SendForm({
  quote,
  onSent,
  onDone,
}: {
  quote: QuoteRow;
  onSent: () => void;
  onDone: () => void;
}) {
  const [url] = React.useState(() => publicQuoteUrl(quote));
  const [message, setMessage] = React.useState(() => quoteMessage(quote, url));
  const [phone, setPhone] = React.useState(() => formatPhone(quote.customer.phone));
  const [phoneError, setPhoneError] = React.useState<string | undefined>();
  const [canShare] = React.useState(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function',
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const digits = phoneDigits(phone);
    if (digits.length !== 10) {
      setPhoneError('Escribe un celular de 10 dígitos');
      return;
    }
    // Se abre antes de cualquier `await`: si no, el navegador lo toma como ventana emergente.
    window.open(
      `https://wa.me/52${digits}?text=${encodeURIComponent(message)}`,
      '_blank',
      'noopener,noreferrer',
    );
    onSent();
    toast.success(`Se abrió WhatsApp con la cotización ${quote.folio}`);
    onDone();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link de la cotización copiado');
      onSent();
    } catch {
      toast.error('No se pudo copiar el link');
    }
  }

  async function share() {
    try {
      await navigator.share({ title: `Cotización ${quote.folio}`, text: message });
      onSent();
      onDone();
    } catch (error) {
      // El usuario cerró la hoja de compartir: no es un error.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      toast.error('No se pudo compartir; copia el link');
    }
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4">
      <StepCard title="Mensaje" hint="El link va al final: desde ahí el cliente la ve y la acepta">
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          aria-label="Mensaje"
          className="bg-bg-base min-h-32"
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void copyLink()}>
            <Copy className="size-3.5" strokeWidth={1.5} />
            Copiar link
          </Button>
          <Button type="button" variant="outline" size="sm" asChild>
            <a href={`/api/quotes/${quote.id}/pdf`} target="_blank" rel="noreferrer">
              <FileText className="size-3.5" strokeWidth={1.5} />
              Ver PDF
            </a>
          </Button>
          {canShare && (
            <Button type="button" variant="outline" size="sm" onClick={() => void share()}>
              <Share2 className="size-3.5" strokeWidth={1.5} />
              Más opciones
            </Button>
          )}
        </div>
      </StepCard>
      <StepCard title="WhatsApp">
        <Field
          label="Celular"
          required
          hint={quote.customer.phone ? undefined : 'Este cliente no tiene teléfono guardado'}
          error={phoneError}
        >
          <Input
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setPhoneError(undefined);
            }}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="999 123 4567"
            aria-label="Celular"
            aria-invalid={Boolean(phoneError)}
            className="bg-bg-base tabular-nums"
          />
        </Field>
      </StepCard>
    </form>
  );
}
