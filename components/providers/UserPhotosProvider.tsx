'use client';

import * as React from 'react';

/**
 * Fotos de perfil de los usuarios (id → URL firmada), provistas una vez desde
 * el layout del dashboard: el menú, Usuarios, la actividad y las fichas pintan
 * a cada persona con su foto sin pedirla cada uno. Fuera del provider (o sin
 * foto) se ven las iniciales.
 */
const UserPhotosContext = React.createContext<Readonly<Record<string, string>>>({});

export function UserPhotosProvider({
  photos,
  children,
}: {
  photos: Readonly<Record<string, string>>;
  children: React.ReactNode;
}) {
  return <UserPhotosContext.Provider value={photos}>{children}</UserPhotosContext.Provider>;
}

/** Todas las fotos (id → URL), para listas que pintan a varias personas. */
export function useUserPhotos(): Readonly<Record<string, string>> {
  return React.useContext(UserPhotosContext);
}

/** URL de la foto del usuario, o `undefined` si no tiene. */
export function useUserPhoto(userId: string | null | undefined): string | undefined {
  const photos = useUserPhotos();
  return userId ? photos[userId] : undefined;
}
