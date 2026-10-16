'use client';

/**
 * Encabezado de la tabla de M1 · `TableToolbar` DENTRO de la tarjeta: título +
 * la única primaria Yema, buscador con lupa y `Kbd` F (atajo real cuando
 * `shortcut`), «Filtros» en popover con dos `FilterSelect` y el conteo de los
 * aplicados, chips de lo aplicado y el selector de vistas con la pastilla de
 * vidrio.
 */

import { Plus } from 'lucide-react';

import { FilterSelect, type FilterOption } from '@/components/shared/FilterSelect';
import { TableToolbar } from '@/components/shared/TableToolbar';
import { Button } from '@/components/ui/button';
import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';

import { ORDER_KIND_META, PEOPLE, type OrderKind } from './data';
import type { OrderFilters, Pipeline } from './useOrderFilters';

const KIND_OPTIONS: FilterOption[] = (Object.keys(ORDER_KIND_META) as OrderKind[]).map((k) => ({
  value: k,
  label: ORDER_KIND_META[k].label,
}));

const PEOPLE_OPTIONS: FilterOption[] = PEOPLE.map((p) => ({
  value: p.id,
  label: p.name,
  avatar: { name: p.name },
}));

export function OrdersToolbar({
  filters,
  shortcut = false,
  actionLabel = 'Nueva orden',
}: {
  filters: OrderFilters;
  /** Registra el atajo de teclado «F» que enfoca el buscador. */
  shortcut?: boolean;
  actionLabel?: string;
}) {
  const pipelineOptions: SegmentedOption<Pipeline>[] = [
    { value: 'todas', label: `Todas · ${filters.counts.todas}` },
    { value: 'abiertas', label: `Abiertas · ${filters.counts.abiertas}` },
    { value: 'cerradas', label: `Cerradas · ${filters.counts.cerradas}` },
  ];

  const applied = [
    {
      key: 'responsable',
      label: 'Responsable',
      text: PEOPLE_OPTIONS.find((o) => o.value === filters.assignee)?.label,
      clear: () => filters.setAssignee(undefined),
    },
    {
      key: 'tipo',
      label: 'Tipo',
      text: KIND_OPTIONS.find((o) => o.value === filters.kind)?.label,
      clear: () => filters.setKind(undefined),
    },
  ];

  return (
    <TableToolbar
      title="Órdenes"
      action={
        <Button size="sm">
          <Plus className="size-3.5" strokeWidth={1.5} />
          {actionLabel}
        </Button>
      }
      search={{
        value: filters.query,
        onChange: filters.setQuery,
        placeholder: 'Buscar orden, cliente o folio…',
        ariaLabel: 'Buscar órdenes',
        shortcut,
      }}
      filtersTitle="Filtros de órdenes"
      filters={
        <>
          <FilterSelect
            label="Responsable"
            allLabel="Todos"
            options={PEOPLE_OPTIONS}
            value={filters.assignee}
            onChange={filters.setAssignee}
          />
          <FilterSelect
            label="Tipo"
            allLabel="Todos"
            options={KIND_OPTIONS}
            value={filters.kind}
            onChange={filters.setKind}
          />
        </>
      }
      applied={applied}
      views={
        <SegmentedControl
          variant="glass"
          className="w-max"
          aria-label="Pipeline"
          options={pipelineOptions}
          value={filters.pipeline}
          onChange={filters.setPipeline}
        />
      }
    />
  );
}
