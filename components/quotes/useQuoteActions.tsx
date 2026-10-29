'use client';

/**
 * Las acciones de la ficha de una cotización, iguales en Cotizaciones y en
 * Pedidos (donde llegan las que el cliente ya aceptó): enviar (WhatsApp, link
 * o PDF), copiar el link, convertir en pedido (`ConvertQuoteModal`, con
 * `ventas.crear`), marcar como perdida y reabrir. Devuelve los handlers y los
 * modales, que la vista monta una sola vez.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { usePermissions } from '@/components/providers/PermissionsProvider';
import { ConvertQuoteModal } from '@/components/quotes/ConvertQuoteModal';
import { LostQuoteModal } from '@/components/quotes/LostQuoteModal';
import { publicQuoteUrl, SendQuoteModal } from '@/components/quotes/SendQuoteModal';
import type { WarehouseRow } from '@/lib/inventory/model';
import { markQuoteSentAction, reopenQuoteAction } from '@/lib/quotes/actions';
import type { QuoteRow } from '@/lib/quotes/model';
import type { NoteCustomerCredit } from '@/lib/sales/model';

export type QuoteActionHandlers = {
  onSend: (quote: QuoteRow) => void;
  onCopyLink: (quote: QuoteRow) => void;
  onConvert: (quote: QuoteRow) => void;
  onMarkLost: (quote: QuoteRow) => void;
  onReopen: (quote: QuoteRow) => void;
};

export function useQuoteActions({
  warehouses,
  defaultWarehouseId,
  credit,
  zones,
}: {
  /** Almacenes activos, para convertirla en pedido (con `ventas.crear`). */
  warehouses: WarehouseRow[];
  defaultWarehouseId: string | null;
  credit: Record<string, NoteCustomerCredit>;
  /** Zonas activas, para una dirección nueva al convertirla. */
  zones: { id: string; name: string }[];
}): QuoteActionHandlers & { modals: React.ReactNode } {
  const router = useRouter();
  const permissions = usePermissions();
  const canMarkSent =
    permissions.has('cotizaciones.crear') || permissions.has('cotizaciones.editar');
  const [sendTarget, setSendTarget] = React.useState<QuoteRow | null>(null);
  const [convertTarget, setConvertTarget] = React.useState<QuoteRow | null>(null);
  const [lostTarget, setLostTarget] = React.useState<QuoteRow | null>(null);

  /** Mandarla por cualquier vía la pasa de borrador a enviada. */
  async function markSent(quote: QuoteRow) {
    if (!canMarkSent || quote.status !== 'borrador') return;
    const res = await markQuoteSentAction(quote.id);
    if (res.ok) router.refresh();
  }

  async function copyLink(quote: QuoteRow) {
    try {
      await navigator.clipboard.writeText(publicQuoteUrl(quote));
      toast.success('Link de la cotización copiado');
      void markSent(quote);
    } catch {
      toast.error('No se pudo copiar el link');
    }
  }

  async function reopen(quote: QuoteRow) {
    const res = await reopenQuoteAction(quote.id);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${quote.folio} reabierta`);
    router.refresh();
  }

  const modals = (
    <>
      <SendQuoteModal
        quote={sendTarget}
        onOpenChange={(o) => {
          if (!o) setSendTarget(null);
        }}
        onSent={(quote) => void markSent(quote)}
      />
      <ConvertQuoteModal
        quote={convertTarget}
        warehouses={warehouses}
        defaultWarehouseId={defaultWarehouseId}
        credit={convertTarget ? credit[convertTarget.customer.id] : undefined}
        canExceedCredit={permissions.has('ventas.exceder_credito')}
        zones={zones}
        onOpenChange={(o) => {
          if (!o) setConvertTarget(null);
        }}
      />
      <LostQuoteModal
        quote={
          lostTarget
            ? { id: lostTarget.id, folio: lostTarget.folio, customerName: lostTarget.customer.name }
            : null
        }
        onOpenChange={(o) => {
          if (!o) setLostTarget(null);
        }}
      />
    </>
  );

  return {
    onSend: setSendTarget,
    onCopyLink: (quote) => void copyLink(quote),
    onConvert: setConvertTarget,
    onMarkLost: setLostTarget,
    onReopen: (quote) => void reopen(quote),
    modals,
  };
}
