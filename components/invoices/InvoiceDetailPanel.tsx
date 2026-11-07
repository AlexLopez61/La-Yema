'use client';

/**
 * M3 · Ficha de una factura registrada (Facturas): total con fecha, método y
 * forma de pago; folio fiscal para copiar; receptor; los pedidos que cubre
 * (con el total con que se facturó cada uno); sus archivos y, si se canceló,
 * el motivo. La primaria es «Ver PDF» (o «Subir PDF» si no lo tiene); con
 * `facturas.registrar` se cambian los archivos y se registra la cancelación.
 * Si un pedido se canceló o cambió de total después de facturarlo, la ficha
 * lo dice arriba con qué hacer.
 */

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Copy, FileCode2, FileText, FileX2, ReceiptText, Upload } from 'lucide-react';
import { toast } from 'sonner';

import { CopyValue } from '@/components/invoices/TaxSummary';
import { IconCircle } from '@/components/shared/DetailCard';
import {
  DetailPanelFrame,
  PanelFoot,
  PanelHero,
  PanelHeroHead,
  PanelSubCard,
  PanelTile,
  SPLIT_ACTION_CLASS,
  SplitActionButton,
} from '@/components/shared/DetailPanel';
import { PanelField } from '@/components/shared/PanelField';
import { UserAvatar } from '@/components/shared/UserAvatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/i18n/formatters';
import { setInvoiceFileAction } from '@/lib/invoices/actions';
import {
  attentionText,
  INVOICE_FILE_TYPES,
  invoiceFileProblem,
  type InvoiceFileKind,
  type InvoiceRow,
} from '@/lib/invoices/model';
import { CANCEL_REASON_LABEL, cfdiUseLabel, paymentFormLabel } from '@/lib/invoices/sat';
import { cn } from '@/lib/utils';

export function InvoiceDetailPanel({
  invoice,
  canRegister,
  onClose,
  onCancel,
}: {
  invoice: InvoiceRow;
  /** `facturas.registrar`: archivos y cancelación. */
  canRegister: boolean;
  onClose: () => void;
  onCancel: () => void;
}) {
  const headingId = React.useId();
  const router = useRouter();
  const [uploading, setUploading] = React.useState<InvoiceFileKind | null>(null);
  const inputs = {
    pdf: React.useRef<HTMLInputElement>(null),
    xml: React.useRef<HTMLInputElement>(null),
  };
  const cancelled = invoice.status === 'cancelada';
  const attention = attentionText(invoice);
  const canChange = canRegister && !cancelled;

  async function upload(kind: InvoiceFileKind, file: File | null) {
    if (!file) return;
    const problem = invoiceFileProblem(kind, file);
    if (problem) {
      toast.error(problem);
      return;
    }
    const formData = new FormData();
    formData.set('id', invoice.id);
    formData.set('kind', kind);
    formData.set('file', file);
    setUploading(kind);
    const res = await setInvoiceFileAction(formData);
    setUploading(null);
    if (inputs[kind].current) inputs[kind].current.value = '';
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${INVOICE_FILE_TYPES[kind].label} de la factura ${invoice.label} guardado`);
    router.refresh();
  }

  async function copyUuid() {
    try {
      await navigator.clipboard.writeText(invoice.fiscalUuid);
      toast.success('Folio fiscal copiado');
    } catch {
      toast.error('No se pudo copiar');
    }
  }

  const menu: React.ReactNode[] = [];
  if (invoice.xmlPath) {
    menu.push(
      <DropdownMenuItem key="xml" asChild>
        <a href={`/api/invoices/${invoice.id}/xml`}>
          <FileCode2 />
          Descargar XML
        </a>
      </DropdownMenuItem>,
    );
  }
  menu.push(
    <DropdownMenuItem key="uuid" onSelect={() => void copyUuid()}>
      <Copy />
      Copiar folio fiscal
    </DropdownMenuItem>,
  );
  if (canChange) {
    menu.push(
      <DropdownMenuItem key="up-pdf" onSelect={() => inputs.pdf.current?.click()}>
        <Upload />
        {invoice.pdfPath ? 'Cambiar PDF' : 'Subir PDF'}
      </DropdownMenuItem>,
      <DropdownMenuItem key="up-xml" onSelect={() => inputs.xml.current?.click()}>
        <Upload />
        {invoice.xmlPath ? 'Cambiar XML' : 'Subir XML'}
      </DropdownMenuItem>,
      <DropdownMenuSeparator key="sep" />,
      <DropdownMenuItem key="cancel" variant="destructive" onSelect={onCancel}>
        <FileX2 />
        Registrar cancelación
      </DropdownMenuItem>,
    );
  }

  const primary = invoice.pdfPath ? (
    <a
      href={`/api/invoices/${invoice.id}/pdf`}
      target="_blank"
      rel="noreferrer"
      className={SPLIT_ACTION_CLASS}
    >
      <FileText className="size-3.5" strokeWidth={1.5} />
      Ver PDF
    </a>
  ) : canChange ? (
    <button
      type="button"
      className={SPLIT_ACTION_CLASS}
      disabled={uploading !== null}
      onClick={() => inputs.pdf.current?.click()}
    >
      <Upload className="size-3.5" strokeWidth={1.5} />
      {uploading === 'pdf' ? 'Subiendo…' : 'Subir PDF'}
    </button>
  ) : null;

  const tone = cancelled ? 'neutral' : attention ? 'danger' : 'success';

  return (
    <DetailPanelFrame
      headingId={headingId}
      onClose={onClose}
      actions={<SplitActionButton primary={primary} menu={menu} />}
    >
      <PanelHero>
        <PanelHeroHead
          headingId={headingId}
          lead={<IconCircle icon={ReceiptText} tone={tone} />}
          title={`Factura ${invoice.label}`}
          subtitle={invoice.customer.name}
          badges={
            <>
              <Badge tone={tone}>
                {cancelled ? 'Cancelada' : attention ? 'Por corregir' : 'Vigente'}
              </Badge>
              {invoice.paymentMethod && <Badge tone="neutral">{invoice.paymentMethod}</Badge>}
              <Badge tone="neutral">
                {invoice.sales.length === 1
                  ? invoice.sales[0]!.folio
                  : `${invoice.sales.length} pedidos`}
              </Badge>
            </>
          }
        />
        <div className="space-y-4 p-4">
          <PanelTile
            label="Total"
            value={formatCurrency(invoice.total)}
            valueClassName={cancelled ? 'text-muted-foreground line-through' : undefined}
            sub={[
              `Del ${formatDate(invoice.issuedOn)}`,
              invoice.paymentMethod,
              paymentFormLabel(invoice.paymentForm),
            ]
              .filter(Boolean)
              .join(' · ')}
          />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @3xl/detail:grid-cols-3">
            <PanelField label="Folio fiscal" className="col-span-2 @3xl/detail:col-span-3">
              <span className="inline-flex max-w-full items-center gap-1">
                <span className="truncate text-xs tabular-nums">{invoice.fiscalUuid}</span>
                <CopyValue value={invoice.fiscalUuid} label="folio fiscal" />
              </span>
            </PanelField>
            <PanelField label="Receptor" className="col-span-2">
              {[invoice.receiverName, invoice.receiverRfc].filter(Boolean).join(' · ') || (
                <span className="text-muted-foreground">—</span>
              )}
            </PanelField>
            <PanelField label="Uso del CFDI">
              {cfdiUseLabel(invoice.cfdiUse) ?? <span className="text-muted-foreground">—</span>}
            </PanelField>
          </dl>
        </div>
        <PanelFoot>
          <span>Registró</span>
          {invoice.user && <UserAvatar user={invoice.user} size={20} />}
          <span className="text-soft-foreground">{invoice.user?.fullName ?? 'Sistema'}</span>
          <span>·</span>
          <span className="tabular-nums">{formatDateTime(invoice.createdAt)}</span>
        </PanelFoot>
      </PanelHero>

      {attention && (
        <PanelSubCard title="No cuadra con su pedido">
          <p className="text-destructive text-sm">{attention}</p>
          {canChange && (
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onCancel}>
              <FileX2 className="size-3.5" strokeWidth={1.5} />
              Registrar cancelación
            </Button>
          )}
        </PanelSubCard>
      )}

      {cancelled && (
        <PanelSubCard title="Cancelación">
          <p className="text-soft-foreground text-sm">
            {invoice.cancelReason
              ? `${invoice.cancelReason} · ${CANCEL_REASON_LABEL[invoice.cancelReason]}`
              : 'Sin motivo registrado.'}
          </p>
          {invoice.cancelNotes && (
            <p className="text-soft-foreground mt-1 text-sm">{invoice.cancelNotes}</p>
          )}
          <p className="text-muted-foreground mt-1 text-xs tabular-nums">
            {invoice.cancelledAt && formatDateTime(invoice.cancelledAt)}
            {invoice.cancelledBy && ` · ${invoice.cancelledBy.fullName}`}
          </p>
        </PanelSubCard>
      )}

      <PanelSubCard
        title={invoice.sales.length === 1 ? 'Pedido' : `Pedidos · ${invoice.sales.length}`}
      >
        <ul className="divide-border -mx-4 -mb-4 divide-y">
          {invoice.sales.map((s) => {
            const changed = !s.cancelled && Math.abs(s.total - s.amount) > 0.005;
            return (
              <li key={s.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0">
                  <Link
                    href={`/pedidos?ver=${s.id}` as Route}
                    className="text-foreground text-sm font-semibold tabular-nums underline-offset-2 hover:underline"
                  >
                    {s.folio}
                  </Link>
                  <span className="text-muted-foreground block text-xs">
                    Del {formatDate(s.date)}
                    {s.cancelled && <span className="text-destructive"> · se canceló</span>}
                    {changed && (
                      <span className="text-destructive tabular-nums">
                        {' '}
                        · hoy es de {formatCurrency(s.total)}
                      </span>
                    )}
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 text-sm tabular-nums',
                    s.cancelled ? 'text-muted-foreground line-through' : 'text-foreground',
                  )}
                >
                  {formatCurrency(s.amount)}
                </span>
              </li>
            );
          })}
        </ul>
      </PanelSubCard>

      <PanelSubCard title="Archivos">
        <div className="flex flex-wrap items-center gap-2">
          {(['pdf', 'xml'] as const).map((kind) => {
            const path = kind === 'pdf' ? invoice.pdfPath : invoice.xmlPath;
            const Icon = kind === 'pdf' ? FileText : FileCode2;
            const label = INVOICE_FILE_TYPES[kind].label;
            if (path) {
              return (
                <Button key={kind} variant="outline" size="sm" asChild>
                  <a
                    href={`/api/invoices/${invoice.id}/${kind}`}
                    target={kind === 'pdf' ? '_blank' : undefined}
                    rel="noreferrer"
                  >
                    <Icon className="size-3.5" strokeWidth={1.5} />
                    {kind === 'pdf' ? 'Ver PDF' : 'Descargar XML'}
                  </a>
                </Button>
              );
            }
            return canChange ? (
              <Button
                key={kind}
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading !== null}
                onClick={() => inputs[kind].current?.click()}
              >
                <Upload className="size-3.5" strokeWidth={1.5} />
                {uploading === kind ? 'Subiendo…' : `Subir ${label}`}
              </Button>
            ) : (
              <span key={kind} className="text-muted-foreground text-sm">
                Sin {label}
              </span>
            );
          })}
        </div>
        {(['pdf', 'xml'] as const).map((kind) => (
          <input
            key={kind}
            ref={inputs[kind]}
            type="file"
            accept={kind === 'xml' ? '.xml,application/xml,text/xml' : '.pdf,application/pdf'}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => void upload(kind, e.target.files?.[0] ?? null)}
          />
        ))}
      </PanelSubCard>

      {invoice.notes && (
        <PanelSubCard title="Notas">
          <p className="text-soft-foreground text-sm whitespace-pre-line">{invoice.notes}</p>
        </PanelSubCard>
      )}
    </DetailPanelFrame>
  );
}
