'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

import { DETAIL_CARD_CLASS, IconCircle } from '@/components/shared/DetailCard';
import type { NavItem } from '@/lib/navigation';
import { cn } from '@/lib/utils';

/**
 * Entrada a un módulo o sección: card de nivel 3 clicable completa (sube a
 * `shadow-lg` en hover, foco con glow), icono en círculo, título y descripción.
 */
export function ModuleCard({ entry, className }: { entry: NavItem; className?: string }) {
  return (
    <Link
      href={entry.href}
      className={cn(
        DETAIL_CARD_CLASS,
        'group flex h-full flex-col gap-4 p-5 outline-none transition-shadow duration-150 hover:shadow-lg focus-visible:shadow-focus motion-reduce:transition-none',
        className,
      )}
    >
      <span className="flex items-start justify-between gap-3">
        <IconCircle icon={entry.icon} />
        <ArrowUpRight
          aria-hidden
          className="text-text-tertiary group-hover:text-text-primary size-4 shrink-0 transition-colors duration-150"
          strokeWidth={1.5}
        />
      </span>
      <span className="min-w-0">
        <span className="text-text-primary block text-sm font-semibold">{entry.label}</span>
        {entry.description && (
          <span className="text-text-tertiary mt-0.5 block text-xs">{entry.description}</span>
        )}
      </span>
    </Link>
  );
}
