'use client';

import { SegmentedControl, type SegmentedOption } from '@/components/ui/segmented-control';

export type ActiveVista = 'activos' | 'inactivos' | 'todos';
export const ACTIVE_VISTAS: ActiveVista[] = ['activos', 'inactivos', 'todos'];

export function parseActiveVista(value: string | null): ActiveVista {
  return ACTIVE_VISTAS.includes(value as ActiveVista) ? (value as ActiveVista) : 'activos';
}

/** Filtra por `isActive` según la vista; «todos» no filtra. */
export function matchesActiveVista(vista: ActiveVista, isActive: boolean): boolean {
  return vista === 'todos' ? true : isActive === (vista === 'activos');
}

/** Selector Activos · Inactivos · Todos con conteos (toolbar M1). */
export function ActiveFilter({
  vista,
  counts,
  onChange,
}: {
  vista: ActiveVista;
  counts: Record<ActiveVista, number>;
  onChange: (vista: ActiveVista) => void;
}) {
  const options: SegmentedOption<ActiveVista>[] = [
    { value: 'activos', label: `Activos · ${counts.activos}` },
    { value: 'inactivos', label: `Inactivos · ${counts.inactivos}` },
    { value: 'todos', label: `Todos · ${counts.todos}` },
  ];
  return (
    <SegmentedControl
      variant="switch"
      className="w-auto"
      aria-label="Vista"
      options={options}
      value={vista}
      onChange={onChange}
    />
  );
}
