'use client';

/**
 * Los datos fiscales del cliente tal como los pide quien hace la factura:
 * razón social, RFC, régimen, código postal y uso del CFDI, cada uno con su
 * botón de copiar (se pegan en el portal del SAT o en el sistema del
 * contador). Lo que falta se dice con palabras y, si se puede, «Completar».
 */

import * as React from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';

import { joinWords, taxDataMissing, type TaxData } from '@/lib/invoices/model';
import { cfdiUseLabel, regimeLabel } from '@/lib/invoices/sat';
import { cn } from '@/lib/utils';

export function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = React.useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('No se pudo copiar');
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copiar ${label}`}
      title={`Copiar ${label}`}
      className="text-muted-foreground hover:text-foreground focus-visible:shadow-focus inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 outline-none"
    >
      {copied ? (
        <Check className="text-success size-3.5" strokeWidth={1.5} />
      ) : (
        <Copy className="size-3.5" strokeWidth={1.5} />
      )}
    </button>
  );
}

function Row({
  label,
  value,
  copy,
  tabular,
}: {
  label: string;
  value: string | null;
  /** Lo que se copia (el código, sin la descripción). */
  copy?: string | null;
  tabular?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-2 py-1.5">
      <div className="min-w-0">
        <dt className="text-muted-foreground text-xs">{label}</dt>
        <dd
          className={cn(
            'text-sm break-words',
            value ? 'text-foreground' : 'text-subtle-foreground',
            tabular && 'tabular-nums',
          )}
        >
          {value ?? 'Sin capturar'}
        </dd>
      </div>
      {value && <CopyValue value={copy ?? value} label={label.toLowerCase()} />}
    </div>
  );
}

export function TaxSummary({
  tax,
  onComplete,
  className,
}: {
  tax: TaxData;
  /** «Completar» abre el modal de datos fiscales; sin él solo se avisa. */
  onComplete?: () => void;
  className?: string;
}) {
  const missing = taxDataMissing(tax);
  return (
    <div className={className}>
      <dl className="divide-border grid divide-y @xl/detail:grid-cols-2 @xl/detail:gap-x-6 @xl/detail:divide-y-0">
        <Row label="Razón social" value={tax.taxName} />
        <Row label="RFC" value={tax.rfc} tabular />
        <Row label="Régimen fiscal" value={regimeLabel(tax.taxRegime)} copy={tax.taxRegime} />
        <Row label="Código postal fiscal" value={tax.taxPostalCode} tabular />
        <Row label="Uso del CFDI" value={cfdiUseLabel(tax.cfdiUse)} copy={tax.cfdiUse} />
      </dl>
      {missing.length > 0 && (
        <p className="text-muted-foreground mt-2 text-xs">
          Falta: {joinWords(missing)}
          {onComplete && (
            <>
              {' · '}
              <button
                type="button"
                onClick={onComplete}
                className="text-foreground focus-visible:shadow-focus cursor-pointer rounded-sm underline underline-offset-2 outline-none"
              >
                Completar
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}

/** Una línea: «RAZÓN SOCIAL · RFC» o lo que falta. */
export function taxLine(tax: TaxData): string {
  const parts = [tax.taxName, tax.rfc].filter(Boolean);
  if (parts.length > 0) return parts.join(' · ');
  return 'Sin datos fiscales';
}
