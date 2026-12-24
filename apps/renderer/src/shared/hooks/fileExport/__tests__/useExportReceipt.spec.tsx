import type { Settings } from '@invoice-builder/contracts';
import {
  AmountFormat,
  DateFormat,
  InvoiceStatus,
  InvoiceType,
  Language,
  PaymentType
} from '@invoice-builder/contracts';
import { renderInvoicePdf } from '@invoice-builder/pdf';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../../../i18n';
import type { InvoiceFromData } from '../../../types/formData';
import { useExportReceipt } from '../useExportReceipt';

vi.mock('@invoice-builder/pdf', () => ({
  renderInvoicePdf: vi.fn(() => Promise.resolve(new TextEncoder().encode('fake-pdf')))
}));

const wrapper = ({ children }: { children: ReactNode }) => <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;

const storeSettings = { amountFormat: AmountFormat.enUS, dateFormat: DateFormat.yyyyMMdd } as Settings;

const invoiceForm = {
  id: 1,
  invoiceType: InvoiceType.invoice,
  status: InvoiceStatus.paid,
  invoicePrefix: 'INV-',
  invoiceNumber: '7',
  language: Language.en,
  invoiceItems: [
    {
      itemId: 1,
      quantity: '1',
      taxRate: 0,
      invoiceItemSnapshot: { parentInvoiceItemId: 1, itemName: 'Desk', unitPriceCents: '10000' }
    }
  ],
  invoicePayments: [{ id: 1, amountCents: '10000', paidAt: '2026-12-20', paymentMethod: PaymentType.cash }]
} as InvoiceFromData;

const exportReceipt = async (form?: InvoiceFromData) => {
  const { result } = renderHook(() => useExportReceipt({ invoiceForm: form, storeSettings }), { wrapper });
  await result.current.exportReceipt();
};

describe('useExportReceipt', () => {
  let downloads: string[];

  beforeEach(() => {
    downloads = [];
    vi.mocked(renderInvoicePdf).mockClear();
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
  });

  it('downloads a receipt named after the invoice, without the invoice attachments', async () => {
    await exportReceipt({
      ...invoiceForm,
      invoiceAttachments: [{ id: 1, fileName: 'a.png', fileType: 'image/png', fileSize: 1, data: new Uint8Array([1]) }]
    });

    expect(downloads).toEqual(['Receipt_INV-7.pdf']);
    expect(vi.mocked(renderInvoicePdf).mock.calls[0][0].attachmentUrls).toEqual([]);
  });

  it.each([
    [Language.en, 'RECEIPT', 'Invoice date', 'Payment method', 'Cash'],
    [Language.de, 'QUITTUNG', 'Rechnungsdatum', 'Zahlungsart', 'Bargeld'],
    [Language.cs, 'STVRZENKA', 'Datum faktury', 'Způsob platby', 'Hotovost'],
    [Language.fr, 'REÇU', 'Date de facture', 'Mode de paiement', 'Espèces'],
    [Language.lt, 'KVITAS', 'Sąskaitos data', 'Mokėjimo būdas', 'Grynieji'],
    [Language.pt, 'RECIBO', 'Data da fatura', 'Forma de pagamento', 'Dinheiro']
  ])('uses the invoice language (%s)', async (language, title, invoiceDate, paymentMethod, cash) => {
    await exportReceipt({ ...invoiceForm, language });

    const { receiptTexts } = vi.mocked(renderInvoicePdf).mock.calls[0][0];
    expect(receiptTexts).toMatchObject({ title, invoiceDate, paymentMethod });
    expect(receiptTexts?.paymentMethods[PaymentType.cash]).toBe(cash);
    for (const key of ['common.downloadReceipt', 'common.tooltipReceipt']) {
      expect(i18n.exists(key, { lng: language, fallbackLng: [] }), key).toBe(true);
    }
  });

  it('keeps the receipt title when the invoice title was customized', async () => {
    await exportReceipt({
      ...invoiceForm,
      invoiceCustomization: { fieldSortOrders: {}, pdfTexts: { pdfINVOICE: 'TAX INVOICE', totalLabel: 'Sum' } }
    } as unknown as InvoiceFromData);

    const input = vi.mocked(renderInvoicePdf).mock.calls[0][0];
    expect(input.receiptTexts?.title).toBe('RECEIPT');
    expect(input.pdfTexts.totalLabel).toBe('Sum');
  });

  it.each([
    ['no invoice', undefined],
    ['a partly paid invoice', { ...invoiceForm, status: InvoiceStatus.partiallyPaid }],
    ['a paid invoice without payments', { ...invoiceForm, invoicePayments: [] }]
  ])('does nothing for %s', async (_name, form) => {
    await exportReceipt(form);

    expect(renderInvoicePdf).not.toHaveBeenCalled();
    expect(downloads).toEqual([]);
  });
});
