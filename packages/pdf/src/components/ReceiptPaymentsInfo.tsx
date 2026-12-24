import type { InvoiceAdd } from '@invoice-builder/contracts';
import { Text, View } from '@react-pdf/renderer';
import { memo, type FC } from 'react';
import type { PdfSettings, ReceiptPdfTexts } from '../types.js';
import { formatDate, getPaidData } from '../utils.js';
import { DEFAULT_FONT_SIZES, FONT_SIZES, PDF_STYLES } from './constant.js';

interface Props {
  invoiceForm?: InvoiceAdd;
  storeSettings?: PdfSettings;
  labels: ReceiptPdfTexts;
}
const ReceiptPaymentsInfoComponent: FC<Props> = ({ invoiceForm, storeSettings, labels }) => {
  const payments = invoiceForm?.invoicePayments ?? [];

  if (!storeSettings || payments.length === 0) return null;

  const fontSizes = FONT_SIZES[invoiceForm?.invoiceCustomization?.fontSize ?? DEFAULT_FONT_SIZES];
  const headerStyle = [PDF_STYLES.tableCellHeader, { fontSize: fontSizes.tableCellHeader }];
  const cellStyle = { fontSize: fontSizes.tableCell };
  const rowStyle = [PDF_STYLES.row, { borderBottom: '1px solid #e0e0e0' }];
  const amountColumn = [PDF_STYLES.tableCol, PDF_STYLES.w40, PDF_STYLES.textEnd];

  return (
    <View style={PDF_STYLES.pt20}>
      <View wrap={false} minPresenceAhead={40}>
        <Text style={[PDF_STYLES.regularBold, { fontSize: fontSizes.regularBold }]}>{labels.payments}</Text>
        <View style={rowStyle}>
          <View style={[PDF_STYLES.tableCol, PDF_STYLES.w20]}>
            <Text style={headerStyle}>{labels.paidAt}</Text>
          </View>
          <View style={[PDF_STYLES.tableCol, PDF_STYLES.w40]}>
            <Text style={headerStyle}>{labels.paymentMethod}</Text>
          </View>
          <View style={amountColumn}>
            <Text style={headerStyle}>{labels.amount}</Text>
          </View>
        </View>
      </View>
      {payments.map((payment, index) => {
        const { amountPaidFormatted } = getPaidData({
          storeSettings,
          currencySymbol: invoiceForm?.invoiceCurrencySnapshot?.currencySymbol,
          currencyCode: invoiceForm?.invoiceCurrencySnapshot?.currencyCode,
          currencySubunit: invoiceForm?.invoiceCurrencySnapshot?.currencySubunit ?? 0,
          currencyFormat: invoiceForm?.currencyFormat,
          invoicePayment: payment
        });

        return (
          <View key={payment.id ?? index} style={rowStyle} wrap={false}>
            <View style={[PDF_STYLES.tableCol, PDF_STYLES.w20]}>
              <Text style={cellStyle}>{formatDate(payment.paidAt, storeSettings.dateFormat) || '-'}</Text>
            </View>
            <View style={[PDF_STYLES.tableCol, PDF_STYLES.w40]}>
              <Text style={cellStyle}>{labels.paymentMethods[payment.paymentMethod] ?? payment.paymentMethod}</Text>
            </View>
            <View style={amountColumn}>
              <Text style={cellStyle}>{amountPaidFormatted}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
};
export const ReceiptPaymentsInfo = memo(ReceiptPaymentsInfoComponent);
