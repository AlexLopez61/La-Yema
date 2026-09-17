import type { Metadata } from 'next';
import { ModuleGrid } from '@/components/inicio/ModuleGrid';
import { PageContainer } from '@/components/patterns/PageContainer';

export const metadata: Metadata = { title: 'Inicio' };

/**
 * Inicio · forma inicial del cockpit (M5). Mientras no existan ventas ni
 * cobranza no hay KPIs que mostrar, así que la página abre con las entradas a
 * cada módulo. Cuando haya datos, esta rejilla se sustituye por las cards
 * hero, los `KpiTile` y las listas densas del molde (docs/02-moldes.md §M5).
 */
export default function HomePage() {
  return (
    <PageContainer>
      <section
        aria-labelledby="inicio-modulos"
        className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300 motion-reduce:animate-none"
      >
        <div className="mb-4">
          <h2 id="inicio-modulos" className="text-text-primary text-sm font-semibold">
            Módulos
          </h2>
          <p className="text-text-tertiary mt-0.5 text-xs">
            Entra a cada área del sistema. Los resúmenes del negocio aparecerán aquí cuando haya
            actividad.
          </p>
        </div>
        <ModuleGrid />
      </section>
    </PageContainer>
  );
}
