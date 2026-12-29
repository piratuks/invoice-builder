import type { HeaderBlock } from '@invoice-builder/contracts';
import { Document, Page, View } from '@react-pdf/renderer';
import { memo, useMemo, type ComponentProps, type FC } from 'react';
import type { InvoicePdfInput, ReceiptPdfTexts } from '../types.js';
import { createCustomFontStyles, DEFAULT_FONT_SIZES, FONT_SIZES, PDF_STYLES } from './constant.js';
import { FinancialInfo } from './FinancialInfo.js';
import { HeaderInfo } from './HeaderInfo.js';
import { ItemsInfo } from './ItemsInfo.js';
import { PageCounterInfo } from './PageCounterInfo.js';
import { ReceiptPaymentsInfo } from './ReceiptPaymentsInfo.js';
import { WatermarkInfo } from './WatermarkInfo.js';
import { WatermarkPaidInfo } from './WatermarkPaidInfo.js';

interface Props extends Pick<
  InvoicePdfInput,
  'invoiceForm' | 'storeSettings' | 'logoUrl' | 'watermarkUrl' | 'watermarkPaidUrl' | 'pdfTexts'
> {
  receiptTexts: ReceiptPdfTexts;
  splittableItemRowIds?: ReadonlySet<string>;
  measureItemRows?: boolean;
  onRender?: ComponentProps<typeof Document>['onRender'];
}

// Fixed on purpose: an invoice layout may leave out the title or the totals, and a receipt needs both.
const RECEIPT_HEADER: HeaderBlock[] = [
  {
    type: 'row',
    justify: 'between',
    children: [
      { type: 'column', width: '50%', gap: 10, children: [{ type: 'logo' }, { type: 'businessInfo' }] },
      {
        type: 'column',
        width: '50%',
        align: 'end',
        children: [{ type: 'invoiceMeta', showTitle: true, showInvoiceLabel: true }]
      }
    ]
  },
  { type: 'clientInfo', paddingTop: 20 }
];

const ReceiptDocumentComponent: FC<Props> = ({
  invoiceForm,
  storeSettings,
  logoUrl,
  watermarkUrl,
  watermarkPaidUrl,
  pdfTexts,
  receiptTexts,
  splittableItemRowIds,
  measureItemRows = false,
  onRender
}) => {
  const { pageFormat, fontFamily, fontSize = DEFAULT_FONT_SIZES } = invoiceForm.invoiceCustomization ?? {};
  const dynamicStyle = useMemo(() => createCustomFontStyles(fontFamily), [fontFamily]);
  // The due date no longer matters once the invoice is paid.
  const headerForm = useMemo(() => ({ ...invoiceForm, dueDate: undefined }), [invoiceForm]);
  const headerTexts = useMemo(
    () => ({ ...pdfTexts, pdfINVOICE: receiptTexts.title, date: receiptTexts.invoiceDate }),
    [pdfTexts, receiptTexts]
  );

  return (
    <Document onRender={onRender}>
      <Page
        size={pageFormat}
        wrap={!measureItemRows}
        style={[PDF_STYLES.page, dynamicStyle.customFont, { fontSize: FONT_SIZES[fontSize].page }]}
      >
        <WatermarkInfo invoiceForm={invoiceForm} watermarkUrl={watermarkUrl} />
        <WatermarkPaidInfo invoiceForm={invoiceForm} watermarkPaidUrl={watermarkPaidUrl} />
        <HeaderInfo
          invoiceForm={headerForm}
          storeSettings={storeSettings}
          logoUrl={logoUrl}
          pdfTexts={headerTexts}
          blocks={RECEIPT_HEADER}
        />
        <ItemsInfo
          invoiceForm={invoiceForm}
          storeSettings={storeSettings}
          labels={pdfTexts}
          splittableItemRowIds={splittableItemRowIds}
        />
        <View
          wrap={false}
          style={[PDF_STYLES.row, PDF_STYLES.spaceBetween, PDF_STYLES.alignStart, PDF_STYLES.pt10]}
          minPresenceAhead={20}
        >
          <View style={PDF_STYLES.flexGrow} />
          <FinancialInfo invoiceForm={invoiceForm} storeSettings={storeSettings} labels={pdfTexts} isReceipt />
        </View>
        <ReceiptPaymentsInfo invoiceForm={invoiceForm} storeSettings={storeSettings} labels={receiptTexts} />
        <PageCounterInfo invoiceForm={invoiceForm} labels={{ ofLabel: pdfTexts.of, pageLabel: pdfTexts.page }} />
      </Page>
    </Document>
  );
};
export const ReceiptDocument = memo(ReceiptDocumentComponent);
