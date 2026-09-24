import { cn } from '@/lib/utils';

/** Estado activo / inactivo como «punto + texto» (columna de estado de M1). */
export function ActiveStatusDot({ active, className }: { active: boolean; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs',
        active ? 'text-success-text' : 'text-text-tertiary',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          active ? 'bg-success-dot' : 'bg-text-tertiary',
        )}
      />
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}
