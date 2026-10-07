/**
 * PDF de cotización (`@react-pdf/renderer`, solo servidor). Imprime los
 * totales GUARDADOS en la base (los mismos de la pantalla y de la página
 * pública). Tipografía Helvetica estándar: solo caracteres Latin-1.
 *
 * Los colores son literales a propósito: es un documento impreso fuera del
 * sistema de tokens de la app (una sola tinta + gris).
 */

import { Document, Ellipse, Page, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';

import { COMPANY, companyContactLines } from '@/lib/company';
import { formatCurrency, formatDate, formatNumber } from '@/lib/i18n/formatters';
import { SALE_PAYMENT_METHOD_LABEL, type PrintableQuote } from '@/lib/quotes/model';

const INK = '#171717';
const GRAY = '#666666';
const LINE = '#e5e5e5';
const SOFT = '#fafafa';

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 9.5, fontFamily: 'Helvetica', color: INK, lineHeight: 1.4 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { fontSize: 18, fontFamily: 'Helvetica-Bold', letterSpacing: 0.5 },
  muted: { color: GRAY },
  docTitle: { fontSize: 11, fontFamily: 'Helvetica-Bold', textAlign: 'right' },
  folio: { fontSize: 14, fontFamily: 'Courier-Bold', textAlign: 'right', marginTop: 2 },
  block: { marginTop: 22, flexDirection: 'row', gap: 24 },
  col: { flex: 1 },
  label: { color: GRAY, fontSize: 8, marginBottom: 2 },
  strong: { fontFamily: 'Helvetica-Bold' },
  table: { marginTop: 22, borderTop: `1pt solid ${INK}` },
  th: {
    flexDirection: 'row',
    paddingVertical: 6,
    borderBottom: `0.5pt solid ${LINE}`,
    color: GRAY,
    fontSize: 8,
  },
  tr: { flexDirection: 'row', paddingVertical: 7, borderBottom: `0.5pt solid ${LINE}` },
  cDesc: { flex: 1, paddingRight: 8 },
  cQty: { width: 60, textAlign: 'right' },
  cPrice: { width: 78, textAlign: 'right' },
  cDisc: { width: 52, textAlign: 'right' },
  cSub: { width: 86, textAlign: 'right' },
  totals: { marginTop: 12, alignSelf: 'flex-end', width: 230 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  grand: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingTop: 7,
    borderTop: `1pt solid ${INK}`,
    fontSize: 13,
    fontFamily: 'Helvetica-Bold',
  },
  note: { marginTop: 20, padding: 10, backgroundColor: SOFT, borderRadius: 3 },
  footer: {
    position: 'absolute',
    left: 40,
    right: 40,
    bottom: 28,
    flexDirection: 'row',
    justifyContent: 'space-between',
    color: GRAY,
    fontSize: 8,
    borderTop: `0.5pt solid ${LINE}`,
    paddingTop: 8,
  },
});

export function QuotePdf({ quote }: { quote: PrintableQuote }) {
  const hasLineDiscounts = quote.lines.some((l) => l.lineDiscountPct > 0);
  const delivery = [
    quote.address && { label: 'Dirección', value: quote.address },
    quote.deliveryReferences && { label: 'Referencias', value: quote.deliveryReferences },
    quote.location && { label: 'Ubicación', value: quote.location },
  ].filter((row): row is { label: string; value: string } => Boolean(row));

  return (
    <Document title={`Cotización ${quote.folio}`} author={COMPANY.name} language="es-MX">
      <Page size="LETTER" style={styles.page}>
        <View style={styles.header}>
          <View>
            <View style={styles.brandRow}>
              <Svg width={20} height={26} viewBox="0 0 20 26">
                <Ellipse
                  cx={10}
                  cy={14}
                  rx={8.5}
                  ry={11}
                  stroke={INK}
                  strokeWidth={1.6}
                  fill="none"
                />
              </Svg>
              <Text style={styles.brand}>{COMPANY.name}</Text>
            </View>
            {companyContactLines().map((line) => (
              <Text key={line} style={styles.muted}>
                {line}
              </Text>
            ))}
          </View>
          <View>
            <Text style={styles.docTitle}>Cotización</Text>
            <Text style={styles.folio}>{quote.folio}</Text>
          </View>
        </View>

        <View style={styles.block}>
          <View style={styles.col}>
            <Text style={styles.label}>Cliente</Text>
            <Text style={styles.strong}>{quote.customer.name}</Text>
            {quote.customer.contactName && <Text>Encargado: {quote.customer.contactName}</Text>}
            {quote.customer.phone && <Text style={styles.muted}>{quote.customer.phone}</Text>}
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Fecha</Text>
            <Text>{formatDate(quote.date)}</Text>
            <Text style={[styles.label, { marginTop: 8 }]}>Vigencia</Text>
            <Text>Válida hasta el {formatDate(quote.validUntil)}</Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Forma de pago propuesta</Text>
            <Text>
              {quote.proposedPayment
                ? SALE_PAYMENT_METHOD_LABEL[quote.proposedPayment]
                : 'Por definir'}
            </Text>
            {quote.seller && (
              <>
                <Text style={[styles.label, { marginTop: 8 }]}>Le atiende</Text>
                <Text>{quote.seller}</Text>
              </>
            )}
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.th}>
            <Text style={styles.cDesc}>Producto</Text>
            <Text style={styles.cQty}>Cantidad</Text>
            <Text style={styles.cPrice}>Precio unitario</Text>
            {hasLineDiscounts && <Text style={styles.cDisc}>Desc.</Text>}
            <Text style={styles.cSub}>Importe</Text>
          </View>
          {quote.lines.map((line, index) => (
            <View key={index} style={styles.tr} wrap={false}>
              <Text style={styles.cDesc}>
                {line.product} · {line.presentation}
              </Text>
              <Text style={styles.cQty}>{formatNumber(line.qty)}</Text>
              <Text style={styles.cPrice}>{formatCurrency(line.unitPrice)}</Text>
              {hasLineDiscounts && (
                <Text style={styles.cDisc}>
                  {line.lineDiscountPct > 0 ? `${formatNumber(line.lineDiscountPct)} %` : ''}
                </Text>
              )}
              <Text style={styles.cSub}>{formatCurrency(line.subtotal)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.totals} wrap={false}>
          <View style={styles.totalRow}>
            <Text style={styles.muted}>Subtotal</Text>
            <Text>{formatCurrency(quote.subtotal)}</Text>
          </View>
          {quote.globalDiscount > 0 && (
            <View style={styles.totalRow}>
              <Text style={styles.muted}>Descuento</Text>
              <Text>-{formatCurrency(quote.globalDiscount)}</Text>
            </View>
          )}
          <View style={styles.grand}>
            <Text>Total</Text>
            <Text>{formatCurrency(quote.total)}</Text>
          </View>
        </View>

        {delivery.length > 0 && (
          <View style={styles.note} wrap={false}>
            <Text style={[styles.strong, { marginBottom: 4 }]}>Entrega</Text>
            {delivery.map((row) => (
              <Text key={row.label}>
                <Text style={styles.muted}>{row.label}: </Text>
                {row.value}
              </Text>
            ))}
          </View>
        )}

        {quote.notes && (
          <View style={styles.note} wrap={false}>
            <Text style={[styles.strong, { marginBottom: 4 }]}>Observaciones</Text>
            <Text>{quote.notes}</Text>
          </View>
        )}

        <View style={styles.footer} fixed>
          <Text>
            {COMPANY.name} · Cotización {quote.folio} · válida hasta el{' '}
            {formatDate(quote.validUntil)}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
