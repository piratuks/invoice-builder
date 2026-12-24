import type { Settings } from '@invoice-builder/contracts';
import { PaymentType } from '@invoice-builder/contracts';
import type { ReceiptPdfTexts } from '@invoice-builder/pdf';
import { canIssueReceipt } from '@invoice-builder/pdf/invoiceFunctions';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { InvoiceFromData } from '../../types/formData';

import { usePdfTexts } from '../pdf/usePdfTexts';
import { useUppercaseTranslation } from '../pdf/useUppercaseTranslation';
import { createPdfBlob, getPDFFilename } from './useExportPdf';

export const useExportReceipt = (data: { invoiceForm?: InvoiceFromData; storeSettings?: Settings }) => {
  const { invoiceForm, storeSettings } = data;
  const { t } = useTranslation();
  const labelUpperCase = invoiceForm?.invoiceCustomization?.labelUpperCase;
  const language = invoiceForm?.language;

  const pdfTextsDefaults = usePdfTexts({ labelUpperCase, language });
  const { tt } = useUppercaseTranslation(labelUpperCase, language);

  const pdfTexts = useMemo(
    () => ({ ...pdfTextsDefaults, ...(invoiceForm?.invoiceCustomization?.pdfTexts || {}) }),
    [invoiceForm, pdfTextsDefaults]
  );
  const receiptTexts = useMemo<ReceiptPdfTexts>(
    () => ({
      title: tt('invoices.pdfRECEIPT'),
      invoiceDate: tt('invoices.invoiceDate'),
      payments: tt('invoices.payments'),
      paidAt: tt('invoices.paidAt'),
      paymentMethod: tt('invoices.paymentMethod'),
      amount: tt('common.amount'),
      paymentMethods: {
        [PaymentType.cash]: tt('common.cash'),
        [PaymentType.cheque]: tt('common.cheque'),
        [PaymentType.bank]: tt('common.bank'),
        [PaymentType.creditCard]: tt('common.creditCard'),
        [PaymentType.paypal]: tt('common.paypal'),
        [PaymentType.other]: tt('common.other')
      }
    }),
    [tt]
  );

  const exportReceipt = useCallback(async () => {
    if (!invoiceForm || !storeSettings || !canIssueReceipt({ invoiceForm, storeSettings })) return;

    // Attachments belong to the invoice and are not part of the receipt.
    const blob = await createPdfBlob(
      { ...invoiceForm, invoiceAttachments: [] },
      storeSettings,
      pdfTexts,
      t('common.layoutRequired'),
      receiptTexts
    );

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = getPDFFilename(invoiceForm, storeSettings, true);
    a.click();

    URL.revokeObjectURL(url);
  }, [invoiceForm, storeSettings, pdfTexts, receiptTexts, t]);

  return { exportReceipt };
};
