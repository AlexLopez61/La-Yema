# Doña Huevos

Sistema administrativo de Doña Huevos (antes La Yema): ventas, cotizaciones, clientes, inventario, cobranza y caja. El nombre cambió solo en lo que se ve; el repositorio, el paquete, los proyectos de Supabase y Vercel, las tablas, los buckets y las llaves de `localStorage` conservan `la-yema`.

Construido sobre el **KIT Estilo NAJA UI/UX** (Next.js 15, React 19, TypeScript, Tailwind v4, shadcn/ui) con Supabase (Postgres, Auth, RLS) y desplegado en Vercel. El plan por fases vive en `PLAN.md`; el sistema de diseño en `CLAUDE.md`, `docs/01-sistema.md` y `docs/02-moldes.md`.

## Empezar

```bash
pnpm install
cp .env.example .env.local   # URL, clave pública y service_role del proyecto dev
pnpm dev                     # http://localhost:3000
```

- `/login` — acceso con correo y contraseña. No hay registro público.
- `/` — inicio con las entradas a cada módulo (según permisos).
- `/configuracion` — usuarios, roles y permisos, catálogos y actividad.
- `/design-system` — catálogo del sistema de diseño (referencia del kit, sin sesión).
- `/api/health` — comprobación del despliegue: `{ ok, supabase }`.

## Supabase

1. Crea el proyecto en [supabase.com](https://supabase.com). En Project settings › API keys copia la URL, la clave pública y la `service_role` a `.env.local`.
2. Enlaza el proyecto local y aplica las migraciones de `supabase/migrations`:

   ```bash
   supabase login
   supabase link --project-ref <ref>
   pnpm db:push
   ```

3. Crea el primer usuario en Authentication › Users (correo y contraseña, «auto confirm»). El trigger crea su perfil: el **primer** usuario del sistema es Administrador; los siguientes nacen como Empleado salvo que se creen desde la app con otro rol.
4. Cuando cambie el esquema, regenera los tipos: `pnpm db:types` (escribe `types/database.ts`).

Clientes en `lib/supabase/`:

| Archivo         | Dónde se usa                                                                            |
| --------------- | --------------------------------------------------------------------------------------- |
| `client.ts`     | Componentes de cliente (`'use client'`)                                                 |
| `server.ts`     | Server Components, Server Actions y Route Handlers (sesión del usuario, RLS aplica)     |
| `admin.ts`      | Solo Server Actions que usan la Admin API de auth (alta de usuarios, contraseñas)       |
| `middleware.ts` | Refresco de sesión y guard de autenticación por petición; lo monta `middleware.ts` raíz |

## Acceso y permisos

- Roles con **nivel** (1 = más alto) y matriz de permisos `modulo.accion` (`lib/permissions.ts` refleja la semilla de `0002_access.sql`).
- Un usuario solo gestiona usuarios y roles de nivel inferior al suyo, y solo asigna permisos que él mismo tiene. Nunca se queda el sistema sin un Administrador activo.
- En servidor: `requirePermission(key)` en cada Server Action, `requirePagePermission(...)` en cada página, RLS por permiso en cada tabla y RPCs `SECURITY DEFINER` para escrituras multi-tabla. En cliente: `useCan(key)` para no renderizar lo que el rol no puede hacer.

## Comandos

```bash
pnpm dev          # servidor de desarrollo
pnpm build        # build de producción
pnpm typecheck    # tsc --noEmit
pnpm lint         # eslint
pnpm format       # prettier
pnpm db:push      # aplica migraciones al proyecto enlazado
pnpm db:types     # regenera types/database.ts
```

## Estructura

| Carpeta                                                           | Qué                                                                         |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `app/(dashboard)/`                                                | Shell con sidebar: inicio, un `page.tsx` por módulo y `configuracion/`      |
| `app/login/` · `app/logout/`                                      | Acceso y cierre de sesión                                                   |
| `app/api/`                                                        | Route Handlers (`health`)                                                   |
| `components/ui/` · `shared/` · `patterns/` · `modals/` · `shell/` | Sistema de diseño del kit                                                   |
| `components/<modulo>/`                                            | Componentes propios de cada módulo (`access/`, `catalogs/`, `activity/`, …) |
| `lib/auth/`                                                       | Sesión, `requirePermission`, acciones de login y traducción de errores RPC  |
| `lib/<modulo>/`                                                   | Queries, esquemas Zod y Server Actions de cada módulo                       |
| `lib/navigation.ts`                                               | Menú del sidebar filtrado por permiso                                       |
| `supabase/`                                                       | Configuración y migraciones                                                 |
| `types/database.ts`                                               | Tipos generados del esquema                                                 |
| `docs/`                                                           | `01-sistema.md` (tokens y reglas) y `02-moldes.md` (recetas de pantalla)    |
