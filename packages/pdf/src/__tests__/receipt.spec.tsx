import type { InvoiceAdd, InvoicePayment } from '@invoice-builder/contracts';
import {
  AmountFormat,
  DateFormat,
  DiscountType,
  InvoiceStatus,
  InvoiceTaxType,
  InvoiceType,
  PaymentType
} from '@invoice-builder/contracts';
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvoicePdfDocument } from '../components/document.js';
import { canIssueReceipt, getReceiptBalance } from '../invoiceFunctions.js';
import type { InvoicePdfInput, PdfTexts, ReceiptPdfTexts } from '../types.js';

vi.mock('@react-pdf/renderer', () => {
  const Block = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Document: Block,
    Image: ({ src }: { src: string }) => <img src={src} />,
    Page: Block,
    StyleSheet: { create: (styles: Record<string, unknown>) => styles },
    Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
    View: Block
  };
});

const pdfTexts: PdfTexts = {
  billTo: 'Bill to',
  invoiceNo: 'Invoice no.',
  quoteNo: 'Quote no.',
  orderNumber: 'Order no.',
  date: 'Date',
  dueDate: 'Due date',
  customerNote: 'Customer note',
  termsConditions: 'Terms',
  of: 'of',
  page: 'Page',
  paymentInfo: 'Payment information',
  pdfINVOICE: 'INVOICE',
  pdfQUOTE: 'QUOTE',
  subTotalLabel: 'Subtotal',
  discountLabel: 'Discount',
  surchargeLabel: 'Surcharge',
  incLabel: 'inc',
  taxLabel: 'Tax',
  taxExclusivePerItemLabel: 'Tax (Per Item)',
  taxInclusivePerItemLabel: 'Tax inc (Per Item)',
  shippingFeeLabel: 'Shipping',
  totalLabel: 'Total',
  paidLabel: 'Paid',
  balanceDueLabel: 'Balance due',
  itemLabel: 'Item',
  unitLabel: 'Unit',
  qtyLabel: 'Qty',
  unitCostLabel: 'Unit cost',
  authorisedSignatoryLabel: 'Authorised by'
};

const receiptTexts: ReceiptPdfTexts = {
  title: 'RECEIPT',
  invoiceDate: 'Invoice date',
  payments: 'Payments',
  paidAt: 'Paid at',
  paymentMethod: 'Payment method',
  amount: 'Amount',
  paymentMethods: {
    [PaymentType.cash]: 'In cash',
    [PaymentType.cheque]: 'By cheque',
    [PaymentType.bank]: 'Bank transfer',
    [PaymentType.creditCard]: 'By card',
    [PaymentType.paypal]: 'By PayPal',
    [PaymentType.other]: 'Another way'
  }
};

const storeSettings = { amountFormat: AmountFormat.enUS, dateFormat: DateFormat.yyyyMMddDash };

const payment = (amountCents: number, paidAt = '2026-12-20', paymentMethod = PaymentType.bank): InvoicePayment => ({
  amountCents: String(amountCents),
  paidAt,
  paymentMethod
});

const item = (quantity: number, unitPriceCents: number) => ({
  itemId: 1,
  quantity: String(quantity),
  taxRate: 0,
  invoiceItemSnapshot: { parentInvoiceItemId: 1, itemName: 'Consulting', unitPriceCents: String(unitPriceCents) }
});

// 2 x 50.00 = 100.00, plus 10% GST 10.00 = 110.00
const invoice: InvoiceAdd = {
  invoiceType: InvoiceType.invoice,
  status: InvoiceStatus.paid,
  invoicePrefix: 'INV-',
  invoiceNumber: '7',
  issuedAt: '2026-12-01',
  dueDate: '2026-12-31',
  invoiceCurrencySnapshot: { currencyCode: 'AUD', currencySymbol: '$', currencySubunit: 100 },
  currencyFormat: '{symbol}{amount}',
  invoiceBusinessSnapshot: {
    businessName: 'Harbour Books',
    businessShortName: 'HB',
    businessVatCode: 'ABN 11 222 333 444'
  },
  invoiceClientSnapshot: { clientName: 'Pine Dental' },
  taxType: InvoiceTaxType.exclusive,
  taxRate: 10,
  taxName: 'GST',
  invoiceItems: [item(2, 5000)],
  invoicePayments: [payment(11000)]
};

const renderLines = (invoiceForm: InvoiceAdd, input: Partial<InvoicePdfInput> = { receiptTexts }) => {
  const { container } = render(
    <InvoicePdfDocument
      input={{ invoiceForm, storeSettings, attachmentUrls: [], pdfTexts, layoutRequired: 'Layout required', ...input }}
    />
  );
  return [...container.querySelectorAll('span')].map(node => node.textContent);
};

const amountAfter = (lines: (string | null)[], label: string) => lines[lines.lastIndexOf(label) + 1];

afterEach(cleanup);

describe('receipt PDF', () => {
  it('states who was paid, for which invoice, and every payment', () => {
    const lines = renderLines({
      ...invoice,
      invoicePayments: [payment(6000, '2026-12-10', PaymentType.creditCard), payment(5000)]
    });

    expect(lines).toContain('RECEIPT');
    expect(lines).not.toContain('INVOICE');
    for (const text of ['Harbour Books', 'ABN 11 222 333 444', 'Pine Dental', 'INV-7', 'Invoice date: ']) {
      expect(lines).toContain(text);
    }
    expect(lines).not.toContain('Due date: ');
    expect(lines).toContain('GST (10%)');
    expect(lines.slice(lines.indexOf('Payments'))).toEqual([
      'Payments',
      'Paid at',
      'Payment method',
      'Amount',
      '2026-12-10',
      'By card',
      '$60.00',
      '2026-12-20',
      'Bank transfer',
      '$50.00',
      ''
    ]);
  });

  // Expected amounts are worked out by hand from the figures in each name.
  it.each<[string, Partial<InvoiceAdd>, { total: string; paid: string; balance: string }]>([
    ['2 x 50.00 + 10%', {}, { total: '$110.00', paid: '$110.00', balance: '$0.00' }],
    [
      '110.00 with 10% tax included',
      { taxType: InvoiceTaxType.inclusive, invoiceItems: [item(1, 11000)] },
      { total: '$110.00', paid: '$110.00', balance: '$0.00' }
    ],
    [
      '100.00 with 10% tax withheld',
      { taxType: InvoiceTaxType.deducted, invoicePayments: [payment(9000)] },
      { total: '$90.00', paid: '$90.00', balance: '$0.00' }
    ],
    [
      '200.00 - 10% = 180.00, + 10% = 198.00',
      {
        discountType: DiscountType.percentage,
        discountPercent: 10,
        invoiceItems: [item(2, 10000)],
        invoicePayments: [payment(19800)]
      },
      { total: '$198.00', paid: '$198.00', balance: '$0.00' }
    ],
    [
      '110.00 + 10.00 shipping + 5.00 surcharge',
      {
        shippingFeeCents: '1000',
        surchargeType: DiscountType.fixed,
        surchargeAmountCents: '500',
        invoicePayments: [payment(12500)]
      },
      { total: '$125.00', paid: '$125.00', balance: '$0.00' }
    ],
    [
      '110.00 with 120.00 paid',
      { invoicePayments: [payment(12000)] },
      { total: '$110.00', paid: '$120.00', balance: '$-10.00' }
    ],
    [
      '100.05 + 10% = 110.055, paid as printed',
      { invoiceItems: [item(1, 10005)], invoicePayments: [payment(11006)] },
      { total: '$110.06', paid: '$110.06', balance: '$0.00' }
    ],
    [
      '33.39 + 7% = 35.7273, paid as printed',
      { taxRate: 7, invoiceItems: [item(1, 3339)], invoicePayments: [payment(3573)] },
      { total: '$35.73', paid: '$35.73', balance: '$0.00' }
    ]
  ])('shows total, paid and balance for %s', (_name, changes, expected) => {
    const lines = renderLines({ ...invoice, ...changes });

    expect({
      total: amountAfter(lines, 'Total'),
      paid: amountAfter(lines, 'Paid'),
      balance: amountAfter(lines, 'Balance due')
    }).toEqual(expected);
  });

  it('prints a currency without decimals as the app does', () => {
    // 3 x 1,200 = 3,600, + 10% = 3,960
    const lines = renderLines(
      {
        ...invoice,
        invoiceCurrencySnapshot: { currencyCode: 'JPY', currencySymbol: '¥', currencySubunit: 1 },
        invoiceItems: [item(3, 1200)],
        invoicePayments: [payment(3960)]
      },
      { receiptTexts, storeSettings: { ...storeSettings, amountFormat: AmountFormat.enUSnodecimal } }
    );

    expect(amountAfter(lines, 'Total')).toBe('¥3,960');
    expect(amountAfter(lines, 'Balance due')).toBe('¥0');
  });

  it('prints a dash for a payment without a date', () => {
    const lines = renderLines({ ...invoice, invoicePayments: [payment(11000, '')] });

    expect(amountAfter(lines, 'Amount')).toBe('-');
  });

  it('leaves the invoice PDF of a paid invoice as it was', () => {
    const lines = renderLines(
      {
        ...invoice,
        layoutId: 1,
        invoiceLayoutSnapshot: {
          layoutSchema: {
            schemaVersion: 1,
            meta: { name: 'Test' },
            sections: [
              { type: 'header', visible: true, blocks: [{ type: 'invoiceMeta', showTitle: true }] },
              { type: 'financialTotals', visible: true }
            ]
          }
        }
      },
      {}
    );

    expect(lines).toContain('INVOICE');
    expect(lines).toContain('Due date: ');
    expect(amountAfter(lines, 'Total')).toBe('$110.00');
    for (const text of ['RECEIPT', 'Paid', 'Balance due', 'Payments']) expect(lines).not.toContain(text);
  });
});

describe('canIssueReceipt', () => {
  it.each<[string, Partial<InvoiceAdd>, boolean]>([
    ['paid in full', {}, true],
    ['paid in two parts', { invoicePayments: [payment(6000), payment(5000)] }, true],
    ['overpaid', { invoicePayments: [payment(12000)] }, true],
    ['marked as paid without a payment', { invoicePayments: [] }, false],
    ['marked as paid with 109.99 of 110.00 recorded', { invoicePayments: [payment(10999)] }, false],
    ['partly paid', { status: InvoiceStatus.partiallyPaid, invoicePayments: [payment(6000)] }, false],
    ['closed', { status: InvoiceStatus.closed }, false],
    ['a quote', { invoiceType: InvoiceType.quotation }, false]
  ])('%s', (_name, changes, expected) => {
    expect(canIssueReceipt({ invoiceForm: { ...invoice, ...changes }, storeSettings })).toBe(expected);
  });

  it('needs an invoice and the settings', () => {
    expect(canIssueReceipt({ storeSettings })).toBe(false);
    expect(canIssueReceipt({ invoiceForm: invoice })).toBe(false);
  });
});

describe('getReceiptBalance', () => {
  it('rounds to what the amount format prints', () => {
    // 110.40 prints as 110 without decimals, so a payment of 110 settles it.
    const invoiceForm = {
      ...invoice,
      taxType: undefined,
      invoiceItems: [item(1, 11040)],
      invoicePayments: [payment(11000)]
    };

    expect(getReceiptBalance({ invoiceForm, storeSettings }).balance).toBe(0.4);
    expect(
      getReceiptBalance({ invoiceForm, storeSettings: { amountFormat: AmountFormat.enUSnodecimal } }).balance
    ).toBe(0);
  });
});
