'use client';

/**
 * M0 · Tabs de módulo (`?tab=`), variante line con subrayado
 * deslizante. Recibe las pestañas visibles según permisos y el contenido de
 * cada una (server components pasados como children).
 */

import * as React from 'react';

import { PageContainer } from '@/components/patterns/PageContainer';
import { useShallowSearchParam } from '@/components/shared/useShallowSearchParam';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export type ModuleTab = { value: string; label: string; visible: boolean };

export function ModuleTabs({
  tabs,
  panels,
  hideSingleTab = false,
}: {
  tabs: ModuleTab[];
  panels: Record<string, React.ReactNode>;
  /** Con una sola pestaña visible, no dibuja la fila (p. ej. «Mi ruta» del Repartidor). */
  hideSingleTab?: boolean;
}) {
  const visible = tabs.filter((t) => t.visible);
  const [tabParam, setTabParam] = useShallowSearchParam('tab');
  const fallback = visible[0]?.value ?? '';
  const tab = visible.some((t) => t.value === tabParam) ? (tabParam as string) : fallback;

  return (
    <PageContainer className="flex h-full min-h-0 flex-col">
      <Tabs
        value={tab}
        onValueChange={(v) =>
          setTabParam(v === fallback ? null : v, { clear: ['ver', 'q', 'vista'] })
        }
        className="min-h-0 flex-1"
      >
        {!(hideSingleTab && visible.length === 1) && (
          <TabsList variant="line">
            {visible.map((t) => (
              <TabsTrigger key={t.value} value={t.value}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        )}
        {visible.map((t) => (
          <TabsContent key={t.value} value={t.value} className="min-h-0">
            {panels[t.value]}
          </TabsContent>
        ))}
      </Tabs>
    </PageContainer>
  );
}
