'use client';

import * as React from 'react';

import { useUserPhoto } from '@/components/providers/UserPhotosProvider';
import { Avatar } from '@/components/ui/avatar';

/**
 * Avatar de una persona del equipo: su foto de perfil si tiene una
 * (`UserPhotosProvider`) y, si no, sus iniciales. Circular, como el kit pide
 * para personas.
 */
export function UserAvatar({
  user,
  size = 32,
  className,
}: {
  user: { id: string | null; fullName: string };
  size?: number;
  className?: string;
}) {
  const src = useUserPhoto(user.id);
  return <Avatar name={user.fullName} src={src} size={size} className={className} />;
}
