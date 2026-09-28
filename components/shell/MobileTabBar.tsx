'use client';

/**
 * Barra inferior de celular (docs/01-sistema.md §8, Alex 27/09/2026): cápsula
 * flotante de vidrio con los primeros destinos del menú, el «+» al centro y
 * «Más», que abre el menú lateral completo. Solo por debajo de `md`; arriba
 * manda el sidebar y el encabezado de la vista.
 *
 * En celular el encabezado no se renderiza, así que esta barra es la única
 * navegación de la pantalla y el «+» su única puerta: abre una hoja que es
 * **buscar y crear** en un solo lugar —el buscador global arriba (el mismo
 * motor del ⌘K de escritorio, `components/shell/GlobalSearch`) y, mientras no
 * haya texto, las acciones de crear que el rol puede usar, con la del módulo
 * en pantalla primero—. Es también la única primaria azul: las listas esconden
 * la suya (`TableToolbar actionInBar`) y el Inicio su fila de accesos rápidos.
 *
 * Capas: la barra va en `z-30`, por DEBAJO de la ficha de pantalla completa de
 * M2 (`z-40`), que tiene que pasarle por encima al deslizarse, y las dos por
 * debajo de modales y drawers (`z-50`). En escritorio el `z-30` no choca con el
 * encabezado de la vista porque nunca coinciden (uno es `md:hidden`, el otro
 * `hidden md:flex`).
 *
 * Va FUERA de `ModuleTransition`: su `slide-in-from-bottom-1` crea un contexto
 * de transformación y un `fixed` dentro dejaría de anclarse al viewport. Una
 * vista que ya manda en el borde de abajo —Mi ruta, y los formularios M7, que
 * viven en otro layout— llama a `useClaimMobileBar()` y la barra se quita
 * mientras esté montada.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Ellipsis, Plus } from 'lucide-react';

import { usePermissions } from '@/components/providers/PermissionsProvider';
import {
  GlobalSearchGroups,
  SEARCH_PERMISSIONS,
  useGlobalSearch,
} from '@/components/shell/GlobalSearch';
import { LiquidGlassRefraction } from '@/components/shell/LiquidGlassRefraction';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useSidebar } from '@/components/ui/sidebar';
import { flatNavItems, quickActionsFor, type NavItem } from '@/lib/navigation';
import { cn } from '@/lib/utils';

/** Cuántos destinos caben junto al «+» y «Más» sin bajar de 64 px por ranura. */
const MAX_DESTINATIONS = 3;

const ClaimContext = React.createContext<{
  claimed: number;
  claim: (on: boolean) => void;
}>({ claimed: 0, claim: () => {} });

export function MobileBarProvider({ children }: { children: React.ReactNode }) {
  const [claimed, setClaimed] = React.useState(0);
  const claim = React.useCallback((on: boolean) => {
    setClaimed((n) => n + (on ? 1 : -1));
  }, []);
  const value = React.useMemo(() => ({ claimed, claim }), [claimed, claim]);
  return <ClaimContext.Provider value={value}>{children}</ClaimContext.Provider>;
}

/**
 * Retira la barra mientras `active` esté encendido: la usan la vista que pone
 * su propia primaria fija abajo (Mi ruta) y la ficha de pantalla completa de
 * celular, que manda en toda la pantalla mientras está abierta. Así solo hay
 * una barra y un azul.
 */
export function useClaimMobileBar(active = true): void {
  const { claim } = React.useContext(ClaimContext);
  React.useEffect(() => {
    if (!active) return;
    claim(true);
    return () => claim(false);
  }, [claim, active]);
}

function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

const SLOT_CLASS =
  'flex h-full min-w-16 flex-1 flex-col items-center justify-center gap-1 rounded-full transition-colors duration-150 focus-visible:shadow-focus focus-visible:outline-hidden';

/** Ranura de la barra: un destino (Link) o «Más» (abre el menú lateral). */
function Slot({
  item,
  active = false,
  onClick,
}: {
  item: Pick<NavItem, 'label' | 'icon'> & { href?: Route };
  active?: boolean;
  onClick?: () => void;
}) {
  const Icon = item.icon;
  const body = (
    <>
      <Icon className="size-5" strokeWidth={1.5} aria-hidden />
      <span className="max-w-full truncate text-xs leading-none">{item.label}</span>
    </>
  );
  const className = cn(SLOT_CLASS, active ? 'text-primary' : 'text-muted-foreground');
  if (!item.href) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {body}
      </button>
    );
  }
  return (
    <Link href={item.href} aria-current={active ? 'page' : undefined} className={className}>
      {body}
    </Link>
  );
}

export function MobileTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const permissions = usePermissions();
  const { setOpenMobile } = useSidebar();
  const { claimed } = React.useContext(ClaimContext);
  const barRef = React.useRef<HTMLElement>(null);
  const [open, setOpen] = React.useState(false);
  const [typing, setTyping] = React.useState(false);
  const search = useGlobalSearch();
  const { reset } = search;

  const destinations = React.useMemo(
    () => flatNavItems(permissions).slice(0, MAX_DESTINATIONS),
    [permissions],
  );
  const actions = React.useMemo(
    () => quickActionsFor(permissions, pathname),
    [permissions, pathname],
  );
  const canSearch = SEARCH_PERMISSIONS.some((key) => permissions.has(key));

  const close = React.useCallback(() => {
    setOpen(false);
    setTyping(false);
    reset();
  }, [reset]);

  const go = React.useCallback(
    (href: string) => {
      close();
      router.push(href as Route);
    },
    [close, router],
  );

  if (destinations.length === 0) return null;

  // Reclamada por una vista que manda en el borde de abajo: no se desmonta, se
  // desvanece (Alex 28/09/2026). Quitarla del árbol la hacía aparecer y
  // desaparecer de golpe, y además rehacía el filtro de refracción del vidrio
  // cada vez. Mientras está apagada no recibe toques ni la ve el lector.
  const hidden = claimed > 0;

  // Sin nada que buscar ni que crear, el «+» no tendría qué abrir.
  const showPlus = canSearch || actions.length > 0;
  // El «+» parte los destinos por la mitad: [d0, d1, +, d2, Más].
  const split = showPlus ? Math.ceil(destinations.length / 2) : destinations.length;
  const label = canSearch ? 'Buscar o crear' : 'Crear';
  // Mientras no haya texto que buscar, la hoja ofrece qué crear.
  const showActions = actions.length > 0 && search.tooShort;
  // Con el buscador en uso la hoja se hace alta y no vuelve a encogerse entre
  // teclazos: encogerse y crecer con cada letra sería un brinco.
  const searching = canSearch && (typing || !search.tooShort);

  return (
    <>
      <nav
        ref={barRef}
        aria-label="Navegación"
        aria-hidden={hidden || undefined}
        inert={hidden}
        className={cn(
          'liquid-glass fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-30 flex h-16 items-center justify-around gap-1 rounded-full px-2 [--glass-blur:8px] md:hidden print:hidden',
          'transition-opacity duration-300 ease-out motion-reduce:transition-none',
          hidden ? 'pointer-events-none opacity-0' : 'opacity-100',
        )}
      >
        <LiquidGlassRefraction targetRef={barRef} filterId="liquid-glass-tabbar" />
        {destinations.slice(0, split).map((item) => (
          <Slot key={item.href} item={item} active={isActive(pathname, item.href)} />
        ))}
        {showPlus && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={label}
            className="bg-primary text-primary-foreground shadow-xs focus-visible:shadow-focus flex size-12 shrink-0 items-center justify-center rounded-full transition-[filter] duration-150 hover:brightness-110 focus-visible:outline-hidden"
          >
            <Plus className="size-6" strokeWidth={1.75} aria-hidden />
          </button>
        )}
        {destinations.slice(split).map((item) => (
          <Slot key={item.href} item={item} active={isActive(pathname, item.href)} />
        ))}
        <Slot item={{ label: 'Más', icon: Ellipsis }} onClick={() => setOpenMobile(true)} />
      </nav>

      <Sheet open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          // Abre a la medida de lo que ofrece y crece al tocar el buscador: el
          // teclado del teléfono no empuja una hoja `fixed` en iOS, la tapa, así
          // que la hoja se hace alta justo cuando el teclado sube y el campo
          // —que va arriba del todo— queda muy por encima de él.
          className={cn(
            'max-h-[85svh] gap-0 p-0 transition-[min-height] duration-300 ease-out',
            searching && 'min-h-[70svh]',
          )}
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          // Abrir el «+» para registrar algo no debe levantar el teclado.
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{label}</SheetTitle>
            <SheetDescription>
              {canSearch
                ? 'Busca un cliente por nombre o teléfono, o una venta por folio, o elige qué registrar.'
                : 'Elige qué registrar.'}
            </SheetDescription>
          </SheetHeader>

          <Command shouldFilter={false} label={label} className="bg-transparent">
            {canSearch && (
              <CommandInput
                value={search.query}
                onValueChange={search.setQuery}
                onFocus={() => setTyping(true)}
                placeholder="Buscar clientes o ventas…"
              />
            )}
            <CommandList
              aria-busy={search.loading}
              className={cn(
                'max-h-[60svh] transition-opacity duration-150',
                search.loading && search.hasResults && 'opacity-60',
              )}
            >
              {showActions ? (
                <CommandGroup heading="Crear">
                  {actions.map((action) => (
                    <CommandItem
                      key={action.href}
                      value={action.label}
                      onSelect={() => go(action.href)}
                      className="h-11 text-base"
                    >
                      <action.icon strokeWidth={1.5} />
                      {action.label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : (
                <>
                  <CommandEmpty className="text-muted-foreground px-6 py-6 text-center text-sm">
                    {search.message}
                  </CommandEmpty>
                  <GlobalSearchGroups results={search.results} onGo={go} />
                </>
              )}
            </CommandList>
          </Command>
        </SheetContent>
      </Sheet>
    </>
  );
}
