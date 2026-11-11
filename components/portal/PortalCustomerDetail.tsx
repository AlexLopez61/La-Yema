'use client';

/**
 * Portal · ficha del cliente (M3, bajo demanda con `portal_customer`). Lo que
 * el vendedor necesita frente al cliente: cuánto debe y qué vence, sus
 * pedidos (de quien sea) con la entrega, sus direcciones y cómo contactarlo.
 * La primaria es «Nuevo pedido | ⌄» (Nueva cotización, Llamar, WhatsApp,
 * Cómo llegar). Si ya hay un pedido esperando confirmación, lo avisa arriba
 * para que no se levante dos veces.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import {
  ClipboardPen,
  ExternalLink,
  FilePlus2,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Plus,
} from 'lucide-react';

import { usePermissions } from '@/components/providers/PermissionsProvider';
import { IconCircle } from '@/components/shared/DetailCard';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
  PanelSubCard,
  PanelTile,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { DetailSkeleton } from '@/components/shared/DetailSkeleton';
import { PanelField } from '@/components/shared/PanelField';
import { StatusPill } from '@/components/shared/StatusPill';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { addressLine } from '@/lib/customers/addresses';
import { whatsappUrl } from '@/lib/deliveries/model';
import { formatCurrency, formatDate } from '@/lib/i18n/formatters';
import { googleMapsSearchUrl, mapsPlace, parseMapCoordinates } from '@/lib/locations/model';
import { officeOrderFormHref } from '@/lib/navigation';
import { deliveryPill, shortDate } from '@/lib/orders/model';
import { getPortalCustomerAction } from '@/lib/portal/actions';
import {
  portalOrderPill,
  type PortalCustomer,
  type PortalCustomerDetail as Detail,
} from '@/lib/portal/model';
import { cn } from '@/lib/utils';

type Loaded = { key: string } & (
  { status: 'ok'; detail: Detail } | { status: 'error'; error: string }
);

export function PortalCustomerDetail({
  customer,
  today,
  onClose,
}: {
  /** El renglón del directorio: con él se pinta el encabezado mientras carga. */
  customer: PortalCustomer;
  today: string;
  onClose: () => void;
}) {
  const headingId = React.useId();
  const permissions = usePermissions();
  // Se vuelve a cargar si el directorio cambió (un pedido nuevo, un abono).
  const key = [customer.id, customer.balance, customer.pendingOrders].join('|');
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [retry, setRetry] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    getPortalCustomerAction(customer.id)
      .then((res) => {
        if (cancelled) return;
        setLoaded(
          res.ok
            ? { key, status: 'ok', detail: res.data }
            : { key, status: 'error', error: res.error },
        );
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({ key, status: 'error', error: 'No pudimos cargar al cliente.' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key, customer.id, retry]);

  // Quien también es la oficina (el Vendedor admin) captura en la de la oficina,
  // donde puede cambiar precios; el Vendedor, en la del portal.
  const newOrder =
    officeOrderFormHref(permissions, { kind: 'pedido', cliente: customer.id }) ??
    (`/portal/nuevo?cliente=${customer.id}` as Route);
  const newQuote =
    officeOrderFormHref(permissions, { kind: 'cotizacion', cliente: customer.id }) ??
    (`/portal/nuevo?cliente=${customer.id}&tipo=cotizacion` as Route);
  const firstName = customer.contactName?.split(' ')[0];
  const whatsapp = whatsappUrl(
    customer.phone,
    `Hola${firstName ? ` ${firstName}` : ''}, le escribo de Doña Huevos.`,
  );
  const place = mapsPlace({
    point: parseMapCoordinates(customer.mapsUrl),
    address: customer.address,
  });
  const directions = customer.mapsUrl ?? (place ? googleMapsSearchUrl(place) : null);

  const menu: React.ReactNode[] = [
    <DropdownMenuItem key="quote" asChild>
      <Link href={newQuote}>
        <FilePlus2 />
        Nueva cotización
      </Link>
    </DropdownMenuItem>,
    customer.phone && (
      <DropdownMenuItem key="call" asChild>
        <a href={`tel:${customer.phone}`}>
          <Phone />
          Llamar
        </a>
      </DropdownMenuItem>
    ),
    whatsapp && (
      <DropdownMenuItem key="whatsapp" asChild>
        <a href={whatsapp} target="_blank" rel="noreferrer">
          <MessageCircle />
          WhatsApp
        </a>
      </DropdownMenuItem>
    ),
    directions && (
      <DropdownMenuItem key="directions" asChild>
        <a href={directions} target="_blank" rel="noreferrer">
          <Navigation />
          Cómo llegar
        </a>
      </DropdownMenuItem>
    ),
  ];

  const frameActions = (
    <SplitActionButton
      primary={
        <Link href={newOrder} className={SPLIT_ACTION_CLASS}>
          <Plus className="size-3.5" strokeWidth={1.5} />
          Nuevo pedido
        </Link>
      }
      menu={menu}
    />
  );

  const current = loaded && loaded.key.startsWith(`${customer.id}|`) ? loaded : null;
  if (!current) return <DetailSkeleton />;
  if (current.status === 'error') {
    return (
      <DetailPanelFrame onClose={onClose} actions={frameActions}>
        <div className="space-y-3 p-4">
          <p role="alert" className="text-destructive text-sm">
            {current.error}
          </p>
          <Button variant="outline" size="sm" onClick={() => setRetry((n) => n + 1)}>
            Reintentar
          </Button>
        </div>
      </DetailPanelFrame>
    );
  }

  const { detail } = current;
  const c = detail.customer;
  const hasCredit = c.creditLimit > 0;
  const available = Math.max(c.creditLimit - detail.balance, 0);
  const waiting = detail.orders.filter((o) => o.stage === 'pedido');

  return (
    <DetailPanelFrame headingId={headingId} onClose={onClose} actions={frameActions}>
      <PanelHero>
        <PanelHeroHead
          headingId={headingId}
          lead={<Avatar name={c.name} src={c.imageUrl ?? undefined} size={40} square />}
          title={c.name}
          subtitle={
            <>
              <span className="tabular-nums">{c.folio}</span>
              {c.contactName && ` · Encargado: ${c.contactName}`}
            </>
          }
          badges={
            <>
              <Badge tone="neutral">{c.typeName}</Badge>
              {c.zone && <Badge tone="neutral">{c.zone.name}</Badge>}
            </>
          }
        />
        <div className="space-y-4 p-4">
          {waiting.length > 0 && (
            <div className="bg-bg-overlay space-y-1 rounded-xl p-3">
              <p className="text-sm font-semibold">
                {waiting.length === 1
                  ? 'Ya tiene un pedido esperando a la oficina'
                  : `Ya tiene ${waiting.length} pedidos esperando a la oficina`}
              </p>
              <p className="text-text-secondary text-sm">
                {waiting
                  .map(
                    (o) =>
                      `${o.quote?.folio ?? ''} de ${o.createdByName ?? 'otro vendedor'} por ${formatCurrency(o.total)}`,
                  )
                  .join(' · ')}
                . Revísalo antes de levantar otro.
              </p>
            </div>
          )}
          <PanelTile
            label="Debe"
            value={detail.balance > 0 ? formatCurrency(detail.balance) : 'Al corriente'}
            valueClassName={detail.balance > 0 ? undefined : 'text-text-tertiary text-2xl'}
            sub={
              hasCredit
                ? `Crédito de ${formatCurrency(c.creditLimit)} a ${c.creditDays} ${c.creditDays === 1 ? 'día' : 'días'} · disponible ${formatCurrency(available)}`
                : 'Sin crédito: paga de contado o al entregar'
            }
          >
            {detail.overdue > 0 && (
              <p className="text-destructive text-sm font-semibold tabular-nums">
                Vencido {formatCurrency(detail.overdue)}
              </p>
            )}
          </PanelTile>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl/detail:grid-cols-3">
            <PanelField label="Teléfono">
              {c.phone ? (
                <a href={`tel:${c.phone}`} className="tabular-nums hover:underline">
                  {c.phone}
                </a>
              ) : (
                <span className="text-text-tertiary">—</span>
              )}
            </PanelField>
            <PanelField label="Última compra">
              {customer.lastSaleDate ? (
                <span className="tabular-nums">{formatDate(customer.lastSaleDate)}</span>
              ) : (
                <span className="text-text-tertiary">Todavía no compra</span>
              )}
            </PanelField>
            {c.email && (
              <PanelField label="Correo">
                <a href={`mailto:${c.email}`} className="break-all hover:underline">
                  {c.email}
                </a>
              </PanelField>
            )}
            {c.branch && <PanelField label="Sucursal">{c.branch}</PanelField>}
          </dl>
        </div>
        <PanelFoot>
          <span>Cliente desde el</span>
          <span className="text-text-secondary tabular-nums">{formatDate(c.createdAt)}</span>
        </PanelFoot>
      </PanelHero>

      {detail.receivables.length > 0 && (
        <PanelSubCard title="Lo que debe">
          <ul className="divide-border-subtle -mx-4 -mb-4 divide-y">
            {detail.receivables.map((r) => {
              const late = r.overdueAmount > 0;
              const due = r.nextDueDate ?? r.dueDate;
              return (
                <li key={r.saleId}>
                  <Link
                    href={`/portal/pedidos?ver=${r.quoteId ?? r.saleId}` as Route}
                    className="hover:bg-row-hover flex cursor-pointer items-start justify-between gap-3 px-4 py-2.5 transition-colors duration-150"
                  >
                    <span className="min-w-0">
                      <span className="text-text-primary block text-sm font-semibold">
                        <span className="tabular-nums">{r.folio}</span> · {formatDate(r.date)}
                      </span>
                      <span
                        className={cn(
                          'block text-xs tabular-nums',
                          late ? 'text-destructive' : 'text-text-tertiary',
                        )}
                      >
                        {late
                          ? `Atrasado ${r.daysLate} ${r.daysLate === 1 ? 'día' : 'días'} · vencido ${formatCurrency(r.overdueAmount)}`
                          : r.pendingPayment
                            ? 'Se cobra al entregar'
                            : due
                              ? `Vence el ${formatDate(due)}`
                              : 'Por cobrar'}
                      </span>
                    </span>
                    <span className="text-text-primary shrink-0 text-sm font-semibold tabular-nums">
                      {formatCurrency(r.balance)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </PanelSubCard>
      )}

      <PanelSubCard
        title="Pedidos"
        action={
          <Link
            href={newOrder}
            className="text-text-secondary hover:text-text-primary focus-visible:shadow-focus inline-flex items-center gap-1 rounded-sm text-xs transition-colors outline-none"
          >
            Nuevo
            <Plus className="size-3.5" strokeWidth={1.5} />
          </Link>
        }
      >
        {detail.orders.length === 0 ? (
          <p className="text-text-tertiary text-sm">
            Todavía no tiene pedidos. Levántale el primero.
          </p>
        ) : (
          <ul className="divide-border-subtle -mx-4 -mb-4 divide-y">
            {detail.orders.map((o) => {
              const pill = portalOrderPill(o);
              const delivery = deliveryPill(o, today);
              const closed = o.stage === 'perdida' || o.stage === 'cancelado';
              return (
                <li key={o.id}>
                  <Link
                    href={`/portal/pedidos?ver=${o.id}` as Route}
                    className="hover:bg-row-hover flex cursor-pointer items-start justify-between gap-3 px-4 py-2.5 transition-colors duration-150"
                  >
                    <span className="flex min-w-0 items-start gap-3">
                      <IconCircle icon={ClipboardPen} tone={pill.tone} />
                      <span className="min-w-0">
                        <span className="text-text-primary block truncate text-sm font-semibold">
                          <span className="tabular-nums">{o.sale?.folio ?? o.quote?.folio}</span>
                          {' · '}
                          {shortDate(o.date)}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
                          {delivery && (
                            <StatusPill tone={delivery.tone}>{delivery.label}</StatusPill>
                          )}
                        </span>
                        {o.createdByName && (
                          <span className="text-text-tertiary mt-1 block truncate text-xs">
                            Levantó {o.createdByName}
                          </span>
                        )}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'shrink-0 text-sm font-semibold tabular-nums',
                        closed ? 'text-text-tertiary line-through' : 'text-text-primary',
                      )}
                    >
                      {formatCurrency(o.total)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </PanelSubCard>

      <PanelSubCard title="Direcciones">
        {detail.addresses.length === 0 ? (
          <p className="text-text-tertiary text-sm">
            Sin dirección guardada. La que escribas en un pedido a domicilio se puede guardar.
          </p>
        ) : (
          <ul className="space-y-3">
            {detail.addresses.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 items-start gap-2">
                  <MapPin
                    className="text-text-tertiary mt-0.5 size-4 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <span className="text-text-primary block text-sm font-semibold">
                      {a.label}
                      {a.isDefault && (
                        <span className="text-text-tertiary text-xs font-normal"> · principal</span>
                      )}
                    </span>
                    <span className="text-text-secondary block text-sm">
                      {addressLine(a) || 'Solo ubicación en Maps'}
                    </span>
                    {a.references && (
                      <span className="text-text-tertiary block text-xs">{a.references}</span>
                    )}
                  </span>
                </span>
                {a.location && (
                  <a
                    href={a.location}
                    target="_blank"
                    rel="noreferrer"
                    className="text-link focus-visible:shadow-focus inline-flex shrink-0 items-center gap-1 rounded-sm text-xs outline-none hover:underline"
                  >
                    Maps
                    <ExternalLink className="size-3.5" strokeWidth={1.5} aria-hidden />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </PanelSubCard>
    </DetailPanelFrame>
  );
}
