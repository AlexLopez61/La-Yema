'use client';

/**
 * El paso que vuelve una cotización en pedido: Entrega · Pago, el mismo en
 * «Convertir en pedido» de una cotización guardada (`ConvertQuoteModal`) y en
 * «Generar pedido» al terminar la captura (`QuoteForm`, Alex 04/11/2026: la
 * cotización y el pedido comparten el formulario y al final se elige). Va en
 * un `NajaModal` md con dos `StepCard`; aquí solo se pinta: el estado, las
 * validaciones y el envío son de quien lo usa.
 *
 * La entrega sale de la bodega elegida (selector solo si hay varias) el día que se elige y la
 * camioneta solo reparte lo vendido. El repartidor lo asigna la oficina en
 * Entregas › Por asignar (0034) o, con `entregas.despachar`, aquí mismo si ya
 * se sabe (`assign`, Alex 10/11/2026). El pago: a domicilio llega «Al entregar»
 * (lo cobra el repartidor, Alex 04/11/2026), con «A crédito» y «Ya pagó» como
 * alternativas; en mostrador, De contado · A crédito sin nada preseleccionado.
 * `shortages` avisa lo que no alcanza en esa bodega antes de confirmar; el
 * servidor lo vuelve a revisar.
 */

import * as React from 'react';
import { TriangleAlert } from 'lucide-react';

import type { InitialDeliveryAddress } from '@/components/customers/AddressPicker';
import {
  DeliveryFields,
  type DeliveryAssign,
  type DeliveryDraft,
  type DeliveryErrors,
} from '@/components/sales/DeliveryFields';
import { SalePaymentFields, type SalePayment } from '@/components/sales/SalePayment';
import { ActionErrorAlert, type ActionAlertState } from '@/components/shared/ActionErrorAlert';
import { Field } from '@/components/shared/SettingsCard';
import { StepCard } from '@/components/shared/StepCard';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { WarehouseRow } from '@/lib/inventory/model';
import { creditConfirmText, type CreditConfirm } from '@/lib/sales/model';

/**
 * Texto de la primaria del paso. Desde `sm`, el que nombra el dinero («Generar
 * pedido · se cobra al entregar», «Recibir $X y dejar $Y a crédito»); en
 * celular solo la acción, porque el largo no cabe junto a «Cancelar» y el pie
 * de `NajaModal` no se parte: se salía por la izquierda. El dinero ya se lee
 * en la tarjeta Pago, justo arriba.
 */
export function OrderSubmitLabel({ action, label }: { action: string; label: string }) {
  if (action === label) return <>{label}</>;
  return (
    <>
      <span className="sm:hidden">{action}</span>
      <span className="hidden sm:inline">{label}</span>
    </>
  );
}

export function OrderCheckoutFields({
  formId,
  onSubmit,
  bodegas,
  warehouseId,
  onWarehouseChange,
  warehouseError,
  delivery,
  onDeliveryChange,
  deliveryErrors,
  canDeliver,
  today,
  customerId,
  zones,
  canEditAddresses,
  initialAddress = null,
  assign,
  payment,
  creditConfirm,
  shortages = [],
  alert,
}: {
  formId: string;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  /** Bodegas activas: de ahí sale lo vendido. */
  bodegas: WarehouseRow[];
  warehouseId: string;
  onWarehouseChange: (id: string) => void;
  warehouseError?: string;
  delivery: DeliveryDraft;
  /** Cambia la entrega y limpia el error de ese campo. */
  onDeliveryChange: (patch: Partial<DeliveryDraft>, clear: keyof DeliveryErrors) => void;
  deliveryErrors: DeliveryErrors;
  /** Hay camionetas activas: se puede entregar a domicilio. */
  canDeliver: boolean;
  today: string;
  customerId: string;
  /** Zonas activas, para una dirección nueva. */
  zones: { id: string; name: string }[];
  canEditAddresses: boolean;
  /** Dirección que ya traía el documento, solo para su cliente. */
  initialAddress?: { customerId: string; address: InitialDeliveryAddress } | null;
  /** Quién lo entrega, si ya se sabe (solo con `entregas.despachar`). */
  assign?: DeliveryAssign;
  payment: SalePayment;
  /** El servidor pidió confirmar el crédito con este pago. */
  creditConfirm: CreditConfirm | null;
  /** Lo que no alcanza en la bodega elegida, ya en palabras. */
  shortages?: string[];
  alert: ActionAlertState;
}) {
  const origin = bodegas.find((w) => w.id === warehouseId);

  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
      {bodegas.length === 0 && (
        <p role="alert" className="text-warning-text text-sm">
          No hay bodegas activas. Configura una antes de registrar la venta.
        </p>
      )}
      <StepCard step={1} title="Entrega" hint="Sale de la bodega al vender">
        {bodegas.length > 1 && (
          <Field label="Bodega" required error={warehouseError}>
            <Select value={warehouseId} onValueChange={onWarehouseChange}>
              <SelectTrigger className="w-full" aria-label="Bodega">
                <SelectValue placeholder="Elige la bodega" />
              </SelectTrigger>
              <SelectContent>
                {bodegas.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        {shortages.length > 0 && (
          <div
            role="alert"
            className="bg-destructive-soft text-destructive-soft-foreground rounded-md px-3 py-2 text-sm"
          >
            <p className="font-semibold">No alcanza en {origin?.name ?? 'la bodega'}:</p>
            <ul className="mt-0.5 tabular-nums">
              {shortages.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        )}
        <DeliveryFields
          draft={delivery}
          onChange={onDeliveryChange}
          errors={deliveryErrors}
          required
          canDeliver={canDeliver}
          today={today}
          customerId={customerId}
          zones={zones}
          canEditAddresses={canEditAddresses}
          initialAddress={initialAddress}
          assign={assign}
        />
      </StepCard>

      <StepCard
        step={2}
        title="Pago"
        hint={
          delivery.kind === 'domicilio'
            ? 'A domicilio lo cobra el repartidor'
            : 'Nada viene marcado de antemano'
        }
      >
        <SalePaymentFields payment={payment} />
      </StepCard>

      {creditConfirm && (
        <div
          role="alert"
          className="border-warning/40 bg-warning-subtle text-warning-text flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          <p className="tabular-nums">
            {creditConfirmText(creditConfirm)} Confirma para registrarla de todos modos.
          </p>
        </div>
      )}

      <ActionErrorAlert state={alert} />
    </form>
  );
}
