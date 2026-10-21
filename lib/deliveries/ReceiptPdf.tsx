/**
 * PDF del comprobante de entrega (`@react-pdf/renderer`, solo servidor). Sirve
 * antes de entregar (se imprime con la firma en blanco para firmar a mano) y
 * después (con la firma, el nombre de quien recibió y la foto capturados en el
 * celular). Tipografía Helvetica estándar: solo caracteres Latin-1.
 *
 * Mismo lenguaje visual que `QuotePdf`: una sola tinta + gris, colores
 * literales porque es un documento impreso fuera del sistema de tokens.
 */

import {
  Document,
  Ellipse,
  Image as PdfImage,
  Page,
  StyleSheet,
  Svg,
  Text,
  View,
} from '@react-pdf/renderer';

import { COMPANY, companyContactLines } from '@/lib/company';
import type { DeliveryReceipt } from '@/lib/deliveries/queries';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/i18n/formatters';
import { unitLabel } from '@/lib/products/model';
import { SALE_PAYMENT_METHOD_LABEL } from '@/lib/quotes/model';
import { DELIVERY_STATUS_LABEL } from '@/lib/sales/model';

const INK = '#171717';
const GRAY = '#666666';
const LINE = '#e5e5e5';
const SOFT = '#fafafa';

const SIGNATURE_W = 220;
const SIGNATURE_H = 90;
const PHOTO_W = 160;
const PHOTO_H = 120;

/**
 * Pie anclado con `top` (alto de carta = 792 pt): en @react-pdf/renderer 4.9
 * un `View` absoluto con `bottom` no dibuja su texto. El `paddingBottom` de la
 * página reserva su espacio para que el contenido no lo pise.
 */
const LETTER_HEIGHT = 792;
const FOOTER_HEIGHT = 20;
const FOOTER_BOTTOM = 28;

const styles = StyleSheet.create({
  page: {
    padding: 40,
    paddingBottom: FOOTER_BOTTOM + FOOTER_HEIGHT + 16,
    fontSize: 9.5,
    fontFamily: 'Helvetica',
    color: INK,
    lineHeight: 1.4,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { fontSize: 18, fontFamily: 'Helvetica-Bold', letterSpacing: 0.5 },
  muted: { color: GRAY },
  docTitle: { fontSize: 11, fontFamily: 'Helvetica-Bold', textAlign: 'right' },
  folio: { fontSize: 14, fontFamily: 'Courier-Bold', textAlign: 'right', marginTop: 2 },
  headerMeta: { color: GRAY, fontSize: 8, textAlign: 'right', marginTop: 2 },
  status: {
    marginTop: 18,
    paddingVertical: 7,
    paddingHorizontal: 10,
    backgroundColor: SOFT,
    borderRadius: 3,
  },
  block: { marginTop: 18, flexDirection: 'row', gap: 24 },
  col: { flex: 1 },
  label: { color: GRAY, fontSize: 8, marginBottom: 2 },
  strong: { fontFamily: 'Helvetica-Bold' },
  table: { marginTop: 20, borderTop: `1pt solid ${INK}` },
  th: {
    flexDirection: 'row',
    paddingVertical: 6,
    borderBottom: `0.5pt solid ${LINE}`,
    color: GRAY,
    fontSize: 8,
  },
  tr: { flexDirection: 'row', paddingVertical: 7, borderBottom: `0.5pt solid ${LINE}` },
  cQty: { width: 44, textAlign: 'right', paddingRight: 10 },
  cPres: { width: 110, paddingRight: 8 },
  cProd: { flex: 1, paddingRight: 8 },
  cPieces: { width: 96, textAlign: 'right' },
  cSub: { width: 86, textAlign: 'right' },
  totals: { marginTop: 12, alignSelf: 'flex-end', width: 230 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  grand: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 4,
    paddingTop: 7,
    borderTop: `1pt solid ${INK}`,
    fontSize: 13,
    fontFamily: 'Helvetica-Bold',
  },
  collect: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: SOFT,
    borderRadius: 3,
    fontFamily: 'Helvetica-Bold',
  },
  proof: {
    marginTop: 26,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  signatureImage: { width: SIGNATURE_W, height: SIGNATURE_H, objectFit: 'contain' },
  signatureBlank: {
    width: SIGNATURE_W,
    height: SIGNATURE_H,
    border: `0.5pt solid ${LINE}`,
    borderRadius: 3,
  },
  signatureLine: { width: SIGNATURE_W, marginTop: 4, borderTop: `0.75pt solid ${INK}` },
  caption: { color: GRAY, fontSize: 8, marginTop: 3 },
  photo: { width: PHOTO_W, height: PHOTO_H, objectFit: 'contain' },
  extra: { marginTop: 16 },
  footer: {
    position: 'absolute',
    left: 40,
    right: 40,
    top: LETTER_HEIGHT - FOOTER_BOTTOM - FOOTER_HEIGHT,
    flexDirection: 'row',
    justifyContent: 'space-between',
    color: GRAY,
    fontSize: 8,
    borderTop: `0.5pt solid ${LINE}`,
    paddingTop: 8,
  },
});

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * El servidor corre en UTC (Vercel): se lleva el timestamp a la hora de México
 * antes de formatearlo, para que la hora impresa sea la del reparto.
 */
function mexicoDateTime(timestamp: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(timestamp));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  return formatDateTime(
    new Date(part('year'), part('month') - 1, part('day'), part('hour'), part('minute')),
  );
}

function statusLine(receipt: DeliveryReceipt): string {
  if (receipt.deliveryStatus === 'entregada') {
    return [
      'Entregado',
      receipt.deliveredAt && `el ${mexicoDateTime(receipt.deliveredAt)}`,
      receipt.deliveredBy && `por ${receipt.deliveredBy}`,
    ]
      .filter(Boolean)
      .join(' ');
  }
  const label = DELIVERY_STATUS_LABEL[receipt.deliveryStatus] ?? 'Por entregar';
  return receipt.deliveryDate
    ? `${label} · programado para el ${formatDate(receipt.deliveryDate)}`
    : label;
}

export function DeliveryReceiptPdf({ receipt }: { receipt: DeliveryReceipt }) {
  const balance = round2(receipt.total - receipt.paid);
  const collectOnDelivery = !receipt.cancelled && (receipt.pendingPayment || balance > 0);
  const vehicle = [receipt.vehicle.name, receipt.vehicle.plates].filter(Boolean).join(' · ');

  return (
    <Document
      title={`Comprobante de entrega ${receipt.folio}`}
      author={COMPANY.name}
      language="es-MX"
    >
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
            <Text style={styles.docTitle}>Comprobante de entrega</Text>
            <Text style={styles.folio}>{receipt.folio}</Text>
            {receipt.saleDate && (
              <Text style={styles.headerMeta}>Venta del {formatDate(receipt.saleDate)}</Text>
            )}
          </View>
        </View>

        <View style={styles.status}>
          {receipt.cancelled ? (
            <Text style={[styles.strong, styles.muted]}>Venta cancelada</Text>
          ) : (
            <Text style={receipt.deliveryStatus === 'entregada' ? styles.strong : undefined}>
              {statusLine(receipt)}
            </Text>
          )}
        </View>

        <View style={styles.block}>
          <View style={styles.col}>
            <Text style={styles.label}>Cliente</Text>
            <Text style={styles.strong}>{receipt.customer.name}</Text>
            {receipt.customer.contactName && <Text>Encargado: {receipt.customer.contactName}</Text>}
            {receipt.customer.phone && <Text style={styles.muted}>{receipt.customer.phone}</Text>}
            <Text style={[styles.label, { marginTop: 8 }]}>Forma de pago</Text>
            <Text>
              {receipt.pendingPayment
                ? 'Contra entrega'
                : (SALE_PAYMENT_METHOD_LABEL[receipt.paymentMethod] ?? receipt.paymentMethod)}
            </Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.label}>Entrega</Text>
            <Text>{receipt.address ?? 'Sin dirección registrada'}</Text>
            {receipt.references && (
              <Text>
                <Text style={styles.muted}>Referencias: </Text>
                {receipt.references}
              </Text>
            )}
            {vehicle && <Text style={{ marginTop: 4 }}>{vehicle}</Text>}
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.th}>
            <Text style={styles.cQty}>Cant.</Text>
            <Text style={styles.cPres}>Presentación</Text>
            <Text style={styles.cProd}>Producto</Text>
            <Text style={styles.cPieces}>Piezas</Text>
            <Text style={styles.cSub}>Importe</Text>
          </View>
          {receipt.lines.map((line, index) => {
            const pieces = line.qty * line.factor;
            return (
              <View key={index} style={styles.tr} wrap={false}>
                <Text style={styles.cQty}>{formatNumber(line.qty)}</Text>
                <Text style={styles.cPres}>{line.presentationName}</Text>
                <Text style={styles.cProd}>{line.productName}</Text>
                <Text style={styles.cPieces}>
                  {formatNumber(pieces)} {unitLabel(line.baseUnit, pieces)}
                </Text>
                <Text style={styles.cSub}>{formatCurrency(line.subtotal)}</Text>
              </View>
            );
          })}
        </View>

        <View style={styles.totals} wrap={false}>
          {receipt.globalDiscount > 0 && (
            <>
              <View style={styles.totalRow}>
                <Text style={styles.muted}>Subtotal</Text>
                <Text>{formatCurrency(round2(receipt.total + receipt.globalDiscount))}</Text>
              </View>
              <View style={styles.totalRow}>
                <Text style={styles.muted}>Descuento</Text>
                <Text>-{formatCurrency(receipt.globalDiscount)}</Text>
              </View>
            </>
          )}
          <View style={styles.grand}>
            <Text>Total</Text>
            <Text>{formatCurrency(receipt.total)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.muted}>Pagado</Text>
            <Text>{formatCurrency(receipt.paid)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.muted}>Saldo</Text>
            <Text>{formatCurrency(balance)}</Text>
          </View>
          {collectOnDelivery && (
            <View style={styles.collect}>
              <Text>Por cobrar al entregar</Text>
              <Text>{formatCurrency(Math.max(balance, 0))}</Text>
            </View>
          )}
        </View>

        <View style={styles.proof} wrap={false}>
          <View>
            {receipt.signature ? (
              <PdfImage src={receipt.signature} style={styles.signatureImage} />
            ) : (
              <View style={styles.signatureBlank} />
            )}
            <View style={styles.signatureLine} />
            <Text style={styles.caption}>
              {receipt.signature || receipt.receivedBy
                ? `Recibió: ${receipt.receivedBy ?? ''}`
                : 'Nombre y firma de quien recibe'}
            </Text>
          </View>
          {receipt.photo && (
            <View>
              <PdfImage src={receipt.photo} style={styles.photo} />
              <Text style={styles.caption}>Foto de la entrega</Text>
            </View>
          )}
        </View>

        {(receipt.location || receipt.notes) && (
          <View style={styles.extra} wrap={false}>
            {receipt.location && (
              <Text>
                <Text style={styles.muted}>Ubicación al entregar: </Text>
                {receipt.location.lat.toFixed(5)}, {receipt.location.lng.toFixed(5)}
              </Text>
            )}
            {receipt.notes && (
              <Text>
                <Text style={styles.muted}>Notas: </Text>
                {receipt.notes}
              </Text>
            )}
          </View>
        )}

        <View style={styles.footer} fixed>
          <Text>Este comprobante acredita la entrega de la mercancía descrita. {COMPANY.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
