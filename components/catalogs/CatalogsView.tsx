'use client';

/**
 * Configuración › Catálogos · M10: `PageHeader` con migaja y una
 * `SettingsCard` por catálogo (tabla compacta + «Agregar» en el footer).
 * Altas y ediciones en M8 (`CatalogItemModal`). Sin borrado: solo
 * desactivar / reactivar.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { CatalogCard } from '@/components/catalogs/CatalogCard';
import { CatalogItemModal } from '@/components/catalogs/CatalogItemModal';
import { PageContainer } from '@/components/patterns/PageContainer';
import { PageHeader } from '@/components/patterns/PageHeader';
import { setCatalogItemActiveAction } from '@/lib/catalogs/actions';
import {
  CATALOG_KINDS,
  type CatalogItem,
  type CatalogKind,
  type Catalogs,
} from '@/lib/catalogs/catalogs';

export function CatalogsView({ catalogs }: { catalogs: Catalogs }) {
  const router = useRouter();
  const [modal, setModal] = React.useState<{ kind: CatalogKind; item: CatalogItem | null } | null>(
    null,
  );
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function toggleActive(kind: CatalogKind, item: CatalogItem) {
    setBusyId(item.id);
    const res = await setCatalogItemActiveAction(kind, item.id, !item.isActive);
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(item.isActive ? `«${item.name}» desactivado` : `«${item.name}» reactivado`);
    router.refresh();
  }

  return (
    <PageContainer>
      <PageHeader
        breadcrumb={[{ label: 'Configuración', href: '/configuracion' }, { label: 'Catálogos' }]}
        title="Catálogos"
        description="Listas cerradas que usan el resto de los módulos. Nada se borra: lo que ya no aplica se desactiva."
      />

      <div className="space-y-6">
        {CATALOG_KINDS.map((kind) => (
          <CatalogCard
            key={kind}
            kind={kind}
            items={catalogs[kind]}
            busyId={busyId}
            onAdd={() => setModal({ kind, item: null })}
            onEdit={(item) => setModal({ kind, item })}
            onToggleActive={(item) => void toggleActive(kind, item)}
          />
        ))}
      </div>

      <CatalogItemModal
        target={modal}
        onOpenChange={(o) => {
          if (!o) setModal(null);
        }}
        onSaved={() => router.refresh()}
      />
    </PageContainer>
  );
}
