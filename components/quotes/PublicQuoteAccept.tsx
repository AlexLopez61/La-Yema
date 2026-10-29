'use client';

/**
 * Página pública · «Aceptar cotización»: el cliente dice que sí desde su link,
 * con un comentario opcional (`accept_public_quote`, 0028). No vende ni cobra:
 * la cotización llega a Pedidos › Por confirmar y la oficina la confirma con
 * la forma de pago y la entrega. Al aceptarla la página se vuelve a cargar y
 * dice que ya se recibió.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CircleCheck } from 'lucide-react';
import { toast } from 'sonner';

import { DETAIL_CARD_CLASS } from '@/components/shared/DetailCard';
import { Field } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { NajaModal } from '@/components/ui/naja-modal';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency } from '@/lib/i18n/formatters';
import { acceptPublicQuoteAction } from '@/lib/quotes/publicActions';
import { cn } from '@/lib/utils';

export function PublicQuoteAccept({
  token,
  folio,
  total,
  companyName,
}: {
  token: string;
  folio: string;
  total: number;
  companyName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [notes, setNotes] = React.useState('');
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function accept() {
    setPending(true);
    setError(null);
    const res = await acceptPublicQuoteAction({ token, notes: notes.trim() || undefined });
    setPending(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOpen(false);
    toast.success(
      res.data.status === 'confirmada'
        ? 'Este pedido ya estaba confirmado'
        : `¡Listo! ${companyName} ya recibió tu aceptación`,
    );
    router.refresh();
  }

  return (
    <section className={cn(DETAIL_CARD_CLASS, 'space-y-3 p-5 sm:p-6')}>
      <div>
        <h2 className="text-text-primary text-sm font-semibold">¿Te parece bien?</h2>
        <p className="text-text-secondary mt-1 text-sm">
          Acéptala aquí y {companyName} te contacta para confirmar la entrega y el pago. Todavía no
          se cobra nada.
        </p>
      </div>
      <Button type="button" className="w-full sm:w-auto" onClick={() => setOpen(true)}>
        <CircleCheck className="size-3.5" strokeWidth={1.5} />
        Aceptar cotización
      </Button>

      <NajaModal
        open={open}
        onOpenChange={(o) => {
          if (!pending) setOpen(o);
        }}
        dismissable={!pending}
        size="md"
        headerAlign="center"
        footerMuted
        icon={CircleCheck}
        title="¿Aceptas la cotización?"
        description={`${folio} por ${formatCurrency(total)}. ${companyName} te contacta para confirmar la entrega y el pago.`}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Todavía no
            </Button>
            <Button type="button" disabled={pending} onClick={() => void accept()}>
              {pending ? 'Enviando…' : 'Sí, la acepto'}
            </Button>
          </>
        }
      >
        <Field
          label="Comentario"
          htmlFor="accept-notes"
          hint="Opcional: cuándo la necesitas, a quién se entrega…"
          error={error ?? undefined}
        >
          <Textarea
            id="accept-notes"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setError(null);
            }}
            maxLength={500}
            placeholder="Ej. Entréguenla el jueves en la mañana"
            aria-invalid={Boolean(error)}
            className="bg-bg-base min-h-24"
          />
        </Field>
      </NajaModal>
    </section>
  );
}
