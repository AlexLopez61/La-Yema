'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';

/**
 * Entrada al cambiar de módulo (primer segmento de la ruta). Filtros, tabs
 * y fichas del mismo módulo no la disparan. Sidebar y header quedan quietos.
 */
export function ModuleTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const moduleKey = pathname.split('/').filter(Boolean)[0] ?? 'inicio';
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    ref.current?.closest('[data-view-scroller]')?.scrollTo({ top: 0 });
  }, [moduleKey]);

  return (
    <div
      key={moduleKey}
      ref={ref}
      className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300 ease-out motion-reduce:animate-none"
    >
      {children}
    </div>
  );
}
