'use client';

/**
 * Tab «Direcciones» de la ficha del cliente: su libreta de direcciones de
 * entrega (la principal primero, con zona, referencias y Maps). Con
 * `clientes.editar`: agregar, editar, hacer principal y archivar.
 */

import * as React from 'react';
import { MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { AddressModal } from '@/components/customers/AddressModal';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  archiveCustomerAddressAction,
  listCustomerAddressesAction,
  saveCustomerAddressAction,
} from '@/lib/customers/addressActions';
import type { CustomerAddress } from '@/lib/customers/addresses';

export function CustomerAddressesTab({
  customerId,
  zones,
  canEdit,
  onChanged,
}: {
  customerId: string;
  zones: { id: string; name: string }[];
  canEdit: boolean;
  /** La principal cambió: la ficha vuelve a leer la dirección y zona del cliente. */
  onChanged: () => void;
}) {
  const [addresses, setAddresses] = React.useState<CustomerAddress[] | null>(null);
  const [modal, setModal] = React.useState<{ open: boolean; address: CustomerAddress | null }>({
    open: false,
    address: null,
  });
  const [archiving, setArchiving] = React.useState<CustomerAddress | null>(null);
  const [busy, setBusy] = React.useState(false);

  const [version, setVersion] = React.useState(0);
  const reload = () => setVersion((v) => v + 1);

  React.useEffect(() => {
    let cancelled = false;
    void listCustomerAddressesAction(customerId).then((res) => {
      if (!cancelled) setAddresses(res.ok ? res.data : []);
    });
    return () => {
      cancelled = true;
    };
  }, [customerId, version]);

  async function makeDefault(a: CustomerAddress) {
    setBusy(true);
    const res = await saveCustomerAddressAction({
      id: a.id,
      customerId,
      label: a.label,
      address: a.address ?? '',
      postalCode: a.postalCode ?? '',
      references: a.references ?? '',
      location: a.location ?? '',
      zoneId: a.zone?.id ?? '',
      isDefault: true,
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`«${a.label}» es ahora la principal`);
    reload();
    onChanged();
  }

  if (addresses === null) {
    return <p className="text-text-tertiary p-4 text-sm">Cargando direcciones…</p>;
  }

  return (
    <div>
      {addresses.length === 0 ? (
        <EmptyState
          className="min-h-[220px]"
          icon={<MapPin size={24} strokeWidth={1.5} />}
          title="Sin direcciones"
          description="Las direcciones se llenan solas en las entregas a domicilio."
          action={
            canEdit ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModal({ open: true, address: null })}
              >
                <Plus className="size-3.5" strokeWidth={1.5} />
                Agregar dirección
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className="divide-border-subtle divide-y">
            {addresses.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <span className="min-w-0 space-y-0.5">
                  <span className="flex items-center gap-2">
                    <span className="text-text-primary text-sm font-semibold">{a.label}</span>
                    {a.isDefault && a.label !== 'Principal' && <Badge tone="info">Principal</Badge>}
                  </span>
                  <span className="text-text-secondary block text-sm">
                    {a.address ?? 'Solo ubicación en Maps'}
                    {a.postalCode && (
                      <span className="text-text-tertiary tabular-nums">
                        {' '}
                        · C.P. {a.postalCode}
                      </span>
                    )}
                  </span>
                  {a.references && (
                    <span className="text-text-tertiary block text-xs">{a.references}</span>
                  )}
                  <span className="text-text-tertiary flex flex-wrap items-center gap-x-3 text-xs">
                    <span>{a.zone ? `Zona ${a.zone.name}` : 'Sin zona'}</span>
                    {a.location && (
                      <a
                        href={a.location}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        <MapPin className="size-3.5" strokeWidth={1.5} />
                        Abrir en Maps
                      </a>
                    )}
                  </span>
                </span>
                {canEdit && (
                  <span className="flex shrink-0 items-center gap-0.5">
                    {!a.isDefault && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={busy}
                        aria-label={`Hacer principal «${a.label}»`}
                        onClick={() => makeDefault(a)}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <Star className="size-4" strokeWidth={1.5} />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Editar «${a.label}»`}
                      onClick={() => setModal({ open: true, address: a })}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Pencil className="size-4" strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Archivar «${a.label}»`}
                      onClick={() => setArchiving(a)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Trash2 className="size-4" strokeWidth={1.5} />
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {canEdit && (
            <div className="border-border-subtle border-t px-4 py-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModal({ open: true, address: null })}
              >
                <Plus className="size-3.5" strokeWidth={1.5} />
                Agregar dirección
              </Button>
            </div>
          )}
        </>
      )}

      <AddressModal
        open={modal.open}
        customerId={customerId}
        address={modal.address}
        zones={zones}
        onOpenChange={(o) => setModal((m) => ({ ...m, open: o }))}
        onSaved={async () => {
          reload();
          onChanged();
        }}
      />
      <ConfirmActionModal
        open={archiving !== null}
        icon={Trash2}
        title={archiving ? `¿Archivar «${archiving.label}»?` : ''}
        description={
          archiving?.isDefault
            ? 'Es la principal: pasará a serlo la dirección más reciente que quede.'
            : 'Deja de ofrecerse en las entregas. Las ventas que ya la usaron la conservan.'
        }
        confirmLabel="Archivar"
        busyLabel="Archivando…"
        busy={busy}
        onOpenChange={(o) => {
          if (!o && !busy) setArchiving(null);
        }}
        onConfirm={async () => {
          if (!archiving) return;
          setBusy(true);
          const res = await archiveCustomerAddressAction(archiving.id);
          setBusy(false);
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success(`«${archiving.label}» archivada`);
          setArchiving(null);
          reload();
          onChanged();
        }}
      />
    </div>
  );
}
