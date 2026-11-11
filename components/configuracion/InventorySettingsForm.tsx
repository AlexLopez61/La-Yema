'use client';

/**
 * Configuración › Inventario (M10, 0039, Alex 11/11/2026): prender o apagar el
 * control de inventario. Una `SettingsCard` con un switch; «Guardar cambios»
 * aparece cuando cambió y pide confirmar, porque cambia la app para todos.
 *
 * Prendido: cada venta descuenta la bodega y no deja vender lo que no hay.
 * Apagado: Inventario se queda en «Productos» (el catálogo), las ventas y las
 * compras ya no mueven existencias y nadie ve existencias ni movimientos. Al
 * prenderlo otra vez la existencia es la que había al apagarlo.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Package } from 'lucide-react';
import { toast } from 'sonner';

import { ConfirmActionModal } from '@/components/shared/ConfirmActionModal';
import { SettingsCard } from '@/components/shared/SettingsCard';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { saveInventorySettingsAction } from '@/lib/inventory/actions';

export function InventorySettingsForm({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const switchId = React.useId();
  const [value, setValue] = React.useState(enabled);
  const [confirming, setConfirming] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const dirty = value !== enabled;

  async function save() {
    setPending(true);
    const res = await saveInventorySettingsAction(value);
    setPending(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setConfirming(false);
    toast.success(value ? 'Control de inventario prendido' : 'Control de inventario apagado');
    router.refresh();
  }

  return (
    <>
      <SettingsCard
        title="Control de inventario"
        description="Lo aplica toda la app, para todos los usuarios."
        footer={
          value
            ? 'Cada venta descuenta la bodega de donde sale.'
            : 'Las ventas y las compras no mueven existencias.'
        }
        footerAction={
          dirty ? (
            <Button size="sm" onClick={() => setConfirming(true)} disabled={pending}>
              Guardar cambios
            </Button>
          ) : (
            <span className="text-text-tertiary text-sm">Sin cambios</span>
          )
        }
      >
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <Label htmlFor={switchId} className="text-text-primary text-sm font-semibold">
              Contar inventario
            </Label>
            <p className="text-text-tertiary mt-0.5 text-sm">
              Prendido, cada venta descuenta la bodega y no deja vender lo que no hay. Apagado, se
              esconden las existencias y los movimientos: Inventario se queda con los productos y
              nada mueve existencias.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-text-secondary w-16 text-right text-sm">
              {value ? 'Prendido' : 'Apagado'}
            </span>
            <Switch id={switchId} checked={value} onCheckedChange={setValue} />
          </div>
        </div>
      </SettingsCard>

      <ConfirmActionModal
        open={confirming}
        onOpenChange={(open) => {
          if (!pending) setConfirming(open);
        }}
        icon={Package}
        tone="brand"
        title={value ? '¿Prender el control de inventario?' : '¿Apagar el control de inventario?'}
        description={
          value
            ? 'Desde ahora cada venta descuenta la bodega y no se podrá vender lo que no hay.'
            : 'Desde ahora las ventas no revisan ni descuentan existencias, las compras no las suman y el inventario se esconde del menú.'
        }
        detail={
          value ? (
            <p>
              La existencia es la que había al apagarlo: lo que se vendió y compró mientras tanto no
              la movió. Haz un conteo y ajústala en Inventario.
            </p>
          ) : (
            <p>
              Los productos siguen en el menú como «Productos». Lo que ya se vendió contando
              inventario se sigue deshaciendo bien si se cancela.
            </p>
          )
        }
        confirmLabel={value ? 'Prender' : 'Apagar'}
        busyLabel="Guardando…"
        busy={pending}
        onConfirm={save}
      />
    </>
  );
}
