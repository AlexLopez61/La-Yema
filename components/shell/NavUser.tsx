'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useTheme } from 'next-themes';
import { Camera, LogOut, Monitor, Moon, MoreVertical, Sun, User as UserIcon } from 'lucide-react';

import { ProfilePhotoModal } from '@/components/access/ProfilePhotoModal';
import { Avatar } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';

export type NavUserProfile = {
  /** Con id, el menú ofrece cambiar la foto de perfil. */
  id?: string;
  name: string | null;
  email: string;
  /** Etiqueta legible del rol («Administrador», «Empleado»). */
  roleLabel?: string | null;
  avatarUrl?: string | null;
};

const THEMES = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
] as const;

/**
 * Pie del sidebar: avatar + nombre + rol, con menú de perfil (foto), selector
 * de tema (claro por defecto) y cierre de sesión. `onLogout` recibe la Server
 * Action.
 */
export function NavUser({
  user,
  profileHref,
  onLogout,
}: {
  user: NavUserProfile;
  profileHref?: Route;
  onLogout?: () => void | Promise<void>;
}) {
  const { isMobile } = useSidebar();
  const { theme, setTheme } = useTheme();
  // Hidratación segura sin efecto: false en SSR/primer render, true tras montar.
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const displayName = user.name ?? user.email;
  const avatarName = user.name ?? user.email;
  const [photoOpen, setPhotoOpen] = React.useState(false);

  function handleThemeChange(next: string) {
    if (typeof document.startViewTransition === 'function') {
      document.documentElement.setAttribute('data-theme-transitioning', '');
      const t = document.startViewTransition(() => setTheme(next));
      t.finished.finally(() => {
        document.documentElement.removeAttribute('data-theme-transitioning');
      });
    } else {
      setTheme(next);
    }
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Avatar
                className="h-8 w-8"
                size={32}
                name={avatarName}
                src={user.avatarUrl ?? undefined}
              />
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">{displayName}</span>
                <span className="text-muted-foreground truncate text-xs">
                  {user.roleLabel ?? user.email}
                </span>
              </div>
              <MoreVertical className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            side={isMobile ? 'bottom' : 'right'}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar
                  className="h-8 w-8"
                  size={32}
                  name={avatarName}
                  src={user.avatarUrl ?? undefined}
                />
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">{displayName}</span>
                  <span className="text-muted-foreground truncate text-xs">{user.email}</span>
                </div>
              </div>
            </DropdownMenuLabel>
            {(profileHref || user.id) && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  {profileHref && (
                    <DropdownMenuItem asChild>
                      <Link href={profileHref}>
                        <UserIcon />
                        Mi perfil
                      </Link>
                    </DropdownMenuItem>
                  )}
                  {user.id && (
                    <DropdownMenuItem onSelect={() => setPhotoOpen(true)}>
                      <Camera />
                      {user.avatarUrl ? 'Cambiar foto' : 'Agregar foto'}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuGroup>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
              Tema
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={mounted ? (theme ?? 'light') : undefined}
              onValueChange={handleThemeChange}
            >
              {THEMES.map((t) => (
                <DropdownMenuRadioItem key={t.value} value={t.value}>
                  <t.icon className="size-4" strokeWidth={1.5} />
                  {t.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            {onLogout && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => void onLogout()}>
                  <LogOut />
                  Cerrar sesión
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {user.id && (
          <ProfilePhotoModal
            user={photoOpen ? { id: user.id, fullName: displayName } : null}
            onOpenChange={setPhotoOpen}
          />
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
