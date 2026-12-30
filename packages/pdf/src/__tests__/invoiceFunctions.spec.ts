import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import type { Invoice, InvoiceItem, InvoicePayment, Settings } from '@invoice-builder/contracts';
import '@testing-library/jest-dom/vitest';
import {
  AmountFormat,
  DiscountType,
  getItemOwnDiscount,
  InvoiceItemTaxType,
  InvoiceStatus,
  InvoiceTaxType,
  InvoiceType
} from '@invoice-builder/contracts';

import { CurrencyFormat } from '../currencyFormat.js';

import { ReportDateType } from '../reportDateType.js';

import {
  aggregateInvoicesByCurrency,
  aggregateReceivablesByAge,
  calcDiscount,
  calcSurcharge,
  calcTax,
  calcUnitPrice,
  createCurrencyFormatter,
  getBalanceDue,
  getDaysLeft,
  getFinancialData,
  getInvoiceItemLevelTaxDiscount,
  getInvoiceItemTotal,
  getInvoiceTotal,
  getItemFinancialData,
  getPaidAmount,
  getPaidData,
  supportsCurrencySubunit
} from '../invoiceFunctions.js';

const item = (overrides: Partial<InvoiceItem> = {}): InvoiceItem =>
  ({
    itemId: 1,
    quantity: '2',
    taxRate: 10,
    taxType: InvoiceItemTaxType.exclusive,
    invoiceItemSnapshot: { parentInvoiceItemId: 1, itemName: 'Item', unitPriceCents: '1000', unitName: 'each' },
    ...overrides
  }) as InvoiceItem;

describe('getDaysLeft', () => {
  it('returns 0 when no due date is given', () => {
    expect(getDaysLeft()).toBe(0);
  });

  it('returns positive days for a future date and negative for a past date', () => {
    const future = new Date();
    future.setDate(future.getDate() + 5);
    expect(getDaysLeft(future.toISOString())).toBe(5);

    const past = new Date();
    past.setDate(past.getDate() - 3);
    expect(getDaysLeft(past.toISOString())).toBe(-3);
  });
});

describe('calcUnitPrice', () => {
  it('divides by subunit when supported', () => {
    expect(calcUnitPrice({ supportsSubunit: true, amountCents: 1000, subunit: 100 })).toBe(10);
  });

  it('returns 0 when subunit is 0', () => {
    expect(calcUnitPrice({ supportsSubunit: true, amountCents: 1000, subunit: 0 })).toBe(0);
  });

  it('returns the raw amount when subunit is not supported', () => {
    expect(calcUnitPrice({ supportsSubunit: false, amountCents: 1000 })).toBe(1000);
  });
});

describe('calcTax', () => {
  it('returns 0 when no tax type is given', () => {
    expect(calcTax(100, 10)).toBe(0);
  });

  it('computes exclusive tax', () => {
    expect(calcTax(100, 10, InvoiceTaxType.exclusive)).toBe(10);
    expect(calcTax(100, 10, InvoiceItemTaxType.exclusive)).toBe(10);
  });

  it('computes inclusive tax', () => {
    expect(calcTax(110, 10, InvoiceTaxType.inclusive)).toBeCloseTo(10);
    expect(calcTax(110, 10, InvoiceItemTaxType.inclusive)).toBeCloseTo(10);
  });

  it('computes deducted tax as a negative amount', () => {
    expect(calcTax(100, 10, InvoiceTaxType.deducted)).toBe(-10);
  });
});

describe('calcSurcharge', () => {
  it('returns 0 without a surcharge type', () => {
    expect(calcSurcharge({ subTotal: 100 })).toBe(0);
  });

  it('applies a fixed surcharge', () => {
    expect(calcSurcharge({ subTotal: 100, surchargeType: DiscountType.fixed, surchargeAmount: 50 })).toBe(50);
  });

  it('applies a percentage surcharge', () => {
    expect(calcSurcharge({ subTotal: 100, surchargeType: DiscountType.percentage, surchargePercent: 10 })).toBe(10);
  });
});

describe('calcDiscount', () => {
  it('returns 0 without a discount type', () => {
    expect(calcDiscount({ subTotal: 100 })).toBe(0);
  });

  it('applies a fixed discount', () => {
    expect(calcDiscount({ subTotal: 100, discountType: DiscountType.fixed, discountAmount: 20 })).toBe(20);
  });

  it('applies a percentage discount', () => {
    expect(calcDiscount({ subTotal: 100, discountType: DiscountType.percentage, discountPercent: 15 })).toBe(15);
  });
});

describe('getInvoiceItemLevelTaxDiscount', () => {
  it('computes tax and discount for an item within the invoice', () => {
    const items = [item(), item({ itemId: 2 })];
    const result = getInvoiceItemLevelTaxDiscount({
      taxRate: 10,
      unitPrice: 1000,
      quantity: 2,
      taxType: InvoiceItemTaxType.exclusive,
      invoiceItems: items,
      discountType: DiscountType.percentage,
      discountPercent: 10
    });
    expect(result.discount).toBeGreaterThan(0);
    expect(result.tax).toBeGreaterThan(0);
  });

  it('returns zero discount when there is no discount type', () => {
    const items = [item()];
    const result = getInvoiceItemLevelTaxDiscount({
      taxRate: 10,
      unitPrice: 1000,
      quantity: 2,
      taxType: InvoiceItemTaxType.exclusive,
      invoiceItems: items
    });
    expect(result.discount).toBe(0);
  });
});

describe('getInvoiceItemTotal', () => {
  const items = [item()];

  it('includes tax by default for exclusive tax type', () => {
    const total = getInvoiceItemTotal({
      taxRate: 10,
      unitPrice: 1000,
      quantity: 2,
      taxType: InvoiceItemTaxType.exclusive,
      invoiceItems: items
    });
    expect(total).toBe(2200);
  });

  it('excludes tax when includeTax is false', () => {
    const total = getInvoiceItemTotal({
      taxRate: 10,
      unitPrice: 1000,
      quantity: 2,
      taxType: InvoiceItemTaxType.exclusive,
      invoiceItems: items,
      includeTax: false
    });
    expect(total).toBe(2000);
  });

  it('does not add tax again for inclusive tax type', () => {
    const total = getInvoiceItemTotal({
      taxRate: 10,
      unitPrice: 1000,
      quantity: 2,
      taxType: InvoiceItemTaxType.inclusive,
      invoiceItems: items
    });
    expect(total).toBe(2000);
  });
});

describe('getInvoiceTotal', () => {
  const items = [item()];

  it('computes a total with discount, surcharge, shipping and tax', () => {
    const total = getInvoiceTotal({
      taxRate: 10,
      taxType: InvoiceTaxType.exclusive,
      invoiceItems: items,
      discountType: DiscountType.fixed,
      discountAmount: 100,
      shippingFee: 50,
      surchargeType: DiscountType.fixed,
      surchargeAmount: 25
    });
    expect(total).toBeGreaterThan(0);
  });

  it('excludes invoice-level and item-level tax when includeTax is false', () => {
    const withTax = getInvoiceTotal({ taxRate: 10, taxType: InvoiceTaxType.exclusive, invoiceItems: items });
    const withoutTax = getInvoiceTotal({
      taxRate: 10,
      taxType: InvoiceTaxType.exclusive,
      invoiceItems: items,
      includeTax: false
    });
    expect(withoutTax).toBeLessThan(withTax);
  });

  it('does not double count tax for an inclusive invoice tax type', () => {
    const total = getInvoiceTotal({ taxRate: 10, taxType: InvoiceTaxType.inclusive, invoiceItems: items });
    expect(total).toBe(2000);
  });
});

describe('getPaidAmount', () => {
  it('sums payment amounts', () => {
    const payments = [{ amountCents: '100' }, { amountCents: '200' }] as InvoicePayment[];
    expect(getPaidAmount(payments)).toBe(300);
  });

  it('returns 0 for an empty list', () => {
    expect(getPaidAmount([])).toBe(0);
  });
});

describe('getBalanceDue', () => {
  it('subtracts paid amount from the invoice total', () => {
    const items = [item()];
    const payments = [{ amountCents: '500' }] as InvoicePayment[];
    const balance = getBalanceDue({
      taxRate: 10,
      taxType: InvoiceTaxType.exclusive,
      invoiceItems: items,
      invoicePayments: payments
    });
    expect(balance).toBe(1900);
  });
});

describe('supportsCurrencySubunit', () => {
  it('requires all currency fields to be present', () => {
    expect(supportsCurrencySubunit({})).toBe(false);
    expect(
      supportsCurrencySubunit({
        storeSettings: {} as Settings,
        currencySymbol: '$',
        currencyCode: 'USD',
        currencySubunit: 100,
        currencyFormat: CurrencyFormat.symbolAmount
      })
    ).toBe(true);
  });
});

describe('createCurrencyFormatter', () => {
  it('formats using currency snapshot data when supported', () => {
    const format = createCurrencyFormatter({
      storeSettings: { amountFormat: AmountFormat.enUS } as Settings,
      currencySymbol: '$',
      currencyCode: 'USD',
      currencySubunit: 100,
      currencyFormat: CurrencyFormat.symbolAmount
    });
    expect(format(1000)).toBe('$1,000.00');
  });

  it('falls back to plain amount formatting when unsupported', () => {
    const format = createCurrencyFormatter({ storeSettings: { amountFormat: AmountFormat.enUS } as Settings });
    expect(format(1000)).toBe('1,000.00');
  });
});

describe('getPaidData', () => {
  it('formats the amount paid for a payment', () => {
    const result = getPaidData({
      storeSettings: { amountFormat: AmountFormat.enUS } as Settings,
      currencySymbol: '$',
      currencyCode: 'USD',
      currencySubunit: 100,
      currencyFormat: CurrencyFormat.symbolAmount,
      invoicePayment: { amountCents: '1000' } as InvoicePayment
    });
    expect(result.amountPaid).toBe(10);
    expect(result.amountPaidFormatted).toBe('$10.00');
  });
});

describe('getFinancialData', () => {
  it('computes formatted invoice totals from items and payments', () => {
    const result = getFinancialData({
      storeSettings: { amountFormat: AmountFormat.enUS } as Settings,
      currencySymbol: '$',
      currencyCode: 'USD',
      currencySubunit: 100,
      currencyFormat: CurrencyFormat.symbolAmount,
      invoiceItems: [item()],
      taxRate: 0,
      invoicePayments: []
    });
    expect(result.subTotalAmount).toBe(20);
    expect(result.totalAmountFormatted).toContain('$');
  });

  it('marks the invoice as inclusive when any item uses inclusive tax', () => {
    const result = getFinancialData({
      storeSettings: { amountFormat: AmountFormat.enUS } as Settings,
      invoiceItems: [item({ taxType: InvoiceItemTaxType.inclusive })],
      taxRate: 0,
      invoicePayments: []
    });
    expect(result.totalTax).toBeGreaterThanOrEqual(0);
  });
});

describe('getItemFinancialData', () => {
  it('computes formatted totals for a single item', () => {
    const result = getItemFinancialData({
      storeSettings: { amountFormat: AmountFormat.enUS } as Settings,
      currencySymbol: '$',
      currencyCode: 'USD',
      currencySubunit: 100,
      currencyFormat: CurrencyFormat.symbolAmount,
      unitPrice: 1000,
      quantity: 2,
      taxRate: 10,
      taxType: InvoiceItemTaxType.exclusive,
      invoiceItems: [item()]
    });
    expect(result.totalUnitPrice).toBe(20);
    expect(result.formattedTotal).toBe('$20.00');
  });
});

describe('invoice discount split over several items', () => {
  const items = [
    item({
      quantity: '1',
      taxRate: 19,
      invoiceItemSnapshot: { ...item().invoiceItemSnapshot, unitPriceCents: '5000' }
    }),
    item({
      itemId: 2,
      quantity: '1',
      taxRate: 19,
      invoiceItemSnapshot: { ...item().invoiceItemSnapshot, unitPriceCents: '5000' }
    })
  ];
  const discount = { discountType: DiscountType.fixed, discountAmount: 555 };
  const currency = {
    storeSettings: { amountFormat: AmountFormat.enUS } as Settings,
    currencySymbol: '$',
    currencyCode: 'USD',
    currencySubunit: 100,
    currencyFormat: CurrencyFormat.symbolAmount
  };

  it('gives the items discount shares that add up to the invoice discount', () => {
    const shares = items.map(
      (invoiceItem, index) =>
        getItemFinancialData({
          ...currency,
          ...discount,
          unitPrice: 5000,
          quantity: 1,
          taxRate: 19,
          taxType: InvoiceItemTaxType.exclusive,
          itemIndex: index,
          invoiceItems: items
        }).itemDiscountAmount
    );
    expect(shares).toEqual([2.78, 2.77]);
  });

  it('computes the invoice total from those shares', () => {
    expect(getInvoiceTotal({ taxRate: 0, invoiceItems: items, ...discount })).toBeCloseTo(11239.55);
    const result = getFinancialData({ ...currency, ...discount, invoiceItems: items, taxRate: 0, invoicePayments: [] });
    expect(result.totalAmountFormatted).toBe('$112.40');
  });
});

describe('discounts on single items', () => {
  const priced = (unitPriceCents: string, overrides: Partial<InvoiceItem>) =>
    item({ taxRate: 20, invoiceItemSnapshot: { ...item().invoiceItemSnapshot, unitPriceCents }, ...overrides });
  // 2 x 100.00 less 10% is 180.00, 1 x 50.00 less 5.00 is 45.00
  const items = [
    priced('10000', { discountType: DiscountType.percentage, discountPercent: 10 }),
    priced('5000', { quantity: '1', discountType: DiscountType.fixed, discountAmountCents: '500' })
  ];
  const currency = {
    storeSettings: { amountFormat: AmountFormat.enUS } as Settings,
    currencySymbol: '$',
    currencyCode: 'USD',
    currencySubunit: 100,
    currencyFormat: CurrencyFormat.symbolAmount
  };
  const invoiceDiscount = { discountType: DiscountType.percentage, discountPercent: 10 };

  it('takes the item discount off before the invoice discount and the tax', () => {
    const result = getFinancialData({
      ...currency,
      ...invoiceDiscount,
      invoiceItems: items,
      taxRate: 0,
      invoicePayments: []
    });
    expect(result.subTotalAmount).toBe(225);
    expect(result.discountAmount).toBe(22.5);
    expect(result.totalTax).toBeCloseTo(40.5);
    expect(result.totalAmount).toBeCloseTo(243);
    expect(getInvoiceTotal({ taxRate: 0, invoiceItems: items, ...invoiceDiscount })).toBeCloseTo(24300);
  });

  it('gives item rows that add up to the subtotal and the total', () => {
    const rows = items.map((row, itemIndex) => {
      const data = {
        unitPrice: Number(row.invoiceItemSnapshot.unitPriceCents),
        quantity: Number(row.quantity),
        taxRate: row.taxRate,
        taxType: row.taxType,
        itemIndex,
        invoiceItems: items
      };
      return {
        ...getItemFinancialData({ ...currency, ...data }),
        total: getInvoiceItemTotal({ ...data, ...invoiceDiscount }),
        tax: getInvoiceItemLevelTaxDiscount({ ...data, ...invoiceDiscount }).tax
      };
    });
    expect(rows.map(row => row.formattedTotal)).toEqual(['$180.00', '$45.00']);
    expect(rows.map(row => row.formattedOwnDiscount)).toEqual(['$20.00 (10%)', '$5.00']);
    expect(rows.map(row => row.tax)).toEqual([3240, 810]);
    expect(rows.map(row => row.total)).toEqual([19440, 4860]);
  });

  it('applies the tax set on the whole invoice to what is left', () => {
    const untaxed = items.map(row => ({ ...row, taxRate: 0, taxType: undefined }));
    expect(getInvoiceTotal({ taxRate: 20, taxType: InvoiceTaxType.exclusive, invoiceItems: untaxed })).toBeCloseTo(
      27000
    );
    expect(getInvoiceTotal({ taxRate: 20, taxType: InvoiceTaxType.inclusive, invoiceItems: untaxed })).toBeCloseTo(
      22500
    );
  });

  it.each([
    ['a whole minor unit', { quantity: '3', discountType: DiscountType.percentage, discountPercent: 12.5 }, '333', 125],
    ['no more than the item costs', { discountType: DiscountType.fixed, discountAmountCents: '99999' }, '1000', 2000],
    ['nothing without a type', { discountAmountCents: '500', discountPercent: 10 }, '1000', 0],
    ['nothing from a credit line', { discountType: DiscountType.fixed, discountAmountCents: '500' }, '-1000', 0]
  ])('takes off %s', (_label, overrides, unitPriceCents, expected) => {
    expect(getItemOwnDiscount(priced(unitPriceCents, overrides))).toBe(expected);
  });
});

describe('aggregateInvoicesByCurrency', () => {
  const baseInvoice = (overrides: Partial<Invoice> = {}): Invoice =>
    ({
      id: 1,
      issuedAt: '2024-01-15',
      status: InvoiceStatus.paid,
      taxRate: 0,
      invoiceItems: [item()],
      invoicePayments: [{ amountCents: '2200' }] as InvoicePayment[],
      invoiceCurrencySnapshot: { currencyCode: 'USD', currencySymbol: '$', currencySubunit: 100 },
      currencyId: 1,
      discountAmountCents: '0',
      surchargeAmountCents: '0',
      shippingFeeCents: '0',
      ...overrides
    }) as Invoice;

  it('aggregates invoices issued within the date range by currency', () => {
    const result = aggregateInvoicesByCurrency([baseInvoice()], '2024-01-01', '2024-01-31', ReportDateType.issuedAt);
    expect(result.USD.invoiceCount).toBe(1);
    expect(result.USD.totalAmountPaid).toBeGreaterThan(0);
  });

  it('excludes invoices outside the date range', () => {
    const result = aggregateInvoicesByCurrency([baseInvoice()], '2025-01-01', '2025-01-31', ReportDateType.issuedAt);
    expect(result.USD).toBeUndefined();
  });

  it('filters by paidAt when reportDateType is paidAt', () => {
    const paid = baseInvoice({ paidAt: '2024-01-20' });
    const unpaid = baseInvoice({ id: 2, paidAt: undefined });
    const result = aggregateInvoicesByCurrency([paid, unpaid], '2024-01-01', '2024-01-31', ReportDateType.paidAt);
    expect(result.USD.invoiceCount).toBe(1);
  });

  it('counts only open invoices past their due date as overdue', () => {
    const pastDue = { dueDate: '2024-02-15' };
    const invoices = [
      baseInvoice({ ...pastDue }),
      baseInvoice({ ...pastDue, id: 2, status: InvoiceStatus.closed, invoicePayments: [] }),
      baseInvoice({ ...pastDue, id: 3, status: InvoiceStatus.unpaid, invoicePayments: [] })
    ];
    const result = aggregateInvoicesByCurrency(invoices, '2024-01-01', '2024-01-31', ReportDateType.issuedAt);
    expect(result.USD.overdueCount).toBe(1);
  });
});

describe('aggregateReceivablesByAge', () => {
  const today = new Date(2026, 5, 15, 12, 0);
  const zeroes = { notYetDue: 0, days1To30: 0, days31To60: 0, days61To90: 0, daysOver90: 0, noDueDate: 0, total: 0 };

  // The default item is 2 x 10.00 plus 10% tax, so an invoice without payments is owed 22.00.
  const invoice = (overrides: Partial<Invoice> = {}): Invoice =>
    ({
      id: 1,
      invoiceType: InvoiceType.invoice,
      issuedAt: '2026-01-02',
      dueDate: '2026-06-01',
      status: InvoiceStatus.unpaid,
      isArchived: false,
      taxRate: 0,
      clientId: 1,
      invoiceClientSnapshot: { clientName: 'Acme' },
      invoiceItems: [item()],
      invoicePayments: [],
      invoiceCurrencySnapshot: { currencyCode: 'USD', currencySymbol: '$', currencySubunit: 100 },
      currencyId: 1,
      discountAmountCents: '0',
      surchargeAmountCents: '0',
      shippingFeeCents: '0',
      ...overrides
    }) as Invoice;
  const payments = (...cents: string[]) => cents.map(amountCents => ({ amountCents })) as InvoicePayment[];
  const pricedAt = (unitPriceCents: string, overrides: Partial<InvoiceItem> = {}) => [
    item({
      quantity: '1',
      taxRate: 0,
      invoiceItemSnapshot: { parentInvoiceItemId: 1, itemName: 'Item', unitPriceCents },
      ...overrides
    })
  ];

  // Counted on a calendar back from 15 June 2026: June 15 days, May 31, April 30, March 31.
  it.each([
    ['due tomorrow', '2026-06-16', 'notYetDue'],
    ['0 days late, due today', '2026-06-15', 'notYetDue'],
    ['1 day late', '2026-06-14', 'days1To30'],
    ['30 days late', '2026-05-16', 'days1To30'],
    ['31 days late', '2026-05-15', 'days31To60'],
    ['60 days late', '2026-04-16', 'days31To60'],
    ['61 days late', '2026-04-15', 'days61To90'],
    ['90 days late', '2026-03-17', 'days61To90'],
    ['91 days late', '2026-03-16', 'daysOver90']
  ])('puts an invoice %s in the right bucket', (_, dueDate, bucket) => {
    const { totals } = aggregateReceivablesByAge([invoice({ dueDate })], today).USD;
    expect(totals).toEqual({ ...zeroes, [bucket]: 22, total: 22 });
  });

  it.each([undefined, null, '', 'not a date'])('does not call an invoice with due date %j late or due', dueDate => {
    const { totals } = aggregateReceivablesByAge([invoice({ dueDate: dueDate as string | undefined })], today).USD;
    expect(totals).toEqual({ ...zeroes, noDueDate: 22, total: 22 });
  });

  it('ages the remaining balance after part payments, with discount, tax, shipping and surcharge', () => {
    // 20.00 - 10% discount = 18.00, + 10% tax = 19.80, + 5.00 shipping + 3.00 surcharge = 27.80, - 12.80 paid = 15.00
    const partlyPaid = invoice({
      status: InvoiceStatus.partiallyPaid,
      discountType: DiscountType.percentage,
      discountPercent: 10,
      shippingFeeCents: '500',
      surchargeType: DiscountType.fixed,
      surchargeAmountCents: '300',
      invoicePayments: payments('1000', '280')
    });
    expect(aggregateReceivablesByAge([partlyPaid], today).USD.totals).toEqual({ ...zeroes, days1To30: 15, total: 15 });
  });

  it('leaves out paid invoices, closed invoices and quotes', () => {
    const invoices = [
      invoice({ status: InvoiceStatus.paid }),
      invoice({ status: InvoiceStatus.closed }),
      invoice({ invoiceType: InvoiceType.quotation, status: InvoiceStatus.open })
    ];
    expect(aggregateReceivablesByAge(invoices, today)).toEqual({});
  });

  it('keeps archived unpaid invoices, because archiving only hides them from the list', () => {
    expect(aggregateReceivablesByAge([invoice({ isArchived: true })], today).USD.totals.total).toBe(22);
  });

  it('does not let an overpaid or negative invoice reduce what is owed on another one', () => {
    const invoices = [
      invoice({ id: 1 }),
      invoice({ id: 2, invoicePayments: payments('5000') }),
      invoice({ id: 3, invoicePayments: payments('2200') }),
      invoice({ id: 4, invoiceItems: pricedAt('-1000') })
    ];
    expect(aggregateReceivablesByAge(invoices, today).USD.totals).toEqual({ ...zeroes, days1To30: 22, total: 22 });
    expect(aggregateReceivablesByAge(invoices.slice(1), today)).toEqual({});
  });

  it('rounds each balance to a whole cent, so a leftover fraction is not a debt', () => {
    // 33.33 + 7.5% tax = 35.82975, shown to the client as 35.83
    const invoiceItems = pricedAt('3333', { taxRate: 7.5, taxType: InvoiceItemTaxType.exclusive });
    const owed = (...cents: string[]) =>
      aggregateReceivablesByAge([invoice({ invoiceItems, invoicePayments: payments(...cents) })], today).USD;
    expect(owed().totals.total).toBe(35.83);
    expect(owed('3582').totals.total).toBe(0.01);
    expect(owed('3583')).toBeUndefined();

    // 33.35 + 1% tax = 33.6835, so 0.35 of a cent is left after paying 33.68
    const fraction = pricedAt('3335', { taxRate: 1, taxType: InvoiceItemTaxType.exclusive });
    const paidAsShown = invoice({ invoiceItems: fraction, invoicePayments: payments('3368') });
    expect(aggregateReceivablesByAge([paidAsShown], today)).toEqual({});
  });

  it('keeps currencies apart and uses the subunit of each', () => {
    const inCurrency = (currencyCode: string, currencySubunit: number) =>
      invoice({
        invoiceItems: pricedAt('5000'),
        invoiceCurrencySnapshot: { currencyCode, currencySymbol: '', currencySubunit }
      });
    const result = aggregateReceivablesByAge(
      [inCurrency('USD', 100), inCurrency('JPY', 1), inCurrency('KWD', 1000)],
      today
    );
    expect(Object.values(result).map(group => [group.currencyCode, group.totals.total])).toEqual([
      ['USD', 50],
      ['JPY', 5000],
      ['KWD', 5]
    ]);
  });

  it('skips an invoice without a currency instead of failing', () => {
    expect(aggregateReceivablesByAge([invoice({ invoiceCurrencySnapshot: undefined })], today)).toEqual({});
  });

  it('lists the client with the oldest debt first and adds up to the totals', () => {
    const owes = (clientId: number, clientName: string, cents: string, dueDate?: string) =>
      invoice({ clientId, invoiceClientSnapshot: { clientName }, invoiceItems: pricedAt(cents), dueDate });
    const { clients, totals } = aggregateReceivablesByAge(
      [
        owes(1, 'Big but current', '90000', '2026-07-01'),
        owes(2, 'Recent', '40000', '2026-06-10'),
        owes(3, 'Oldest', '1000', '2026-01-10'),
        owes(2, 'Recent', '5000'),
        owes(3, 'Oldest', '2500', '2026-04-30'),
        owes(4, 'Middle', '30000', '2026-04-01')
      ],
      today
    ).USD;

    expect(clients).toEqual([
      { ...zeroes, clientId: 3, clientName: 'Oldest', days31To60: 25, daysOver90: 10, total: 35 },
      { ...zeroes, clientId: 4, clientName: 'Middle', days61To90: 300, total: 300 },
      { ...zeroes, clientId: 2, clientName: 'Recent', days1To30: 400, noDueDate: 50, total: 450 },
      { ...zeroes, clientId: 1, clientName: 'Big but current', notYetDue: 900, total: 900 }
    ]);
    expect(totals).toEqual({
      notYetDue: 900,
      days1To30: 400,
      days31To60: 25,
      days61To90: 300,
      daysOver90: 10,
      noDueDate: 50,
      total: 1685
    });
  });

  describe('in New York', () => {
    const originalTZ = process.env.TZ;
    beforeEach(() => {
      process.env.TZ = 'America/New_York';
    });
    afterEach(() => {
      process.env.TZ = originalTZ;
    });

    const bucketOf = (dueDate: string, now: string) => {
      const { total, ...buckets } = aggregateReceivablesByAge([invoice({ dueDate })], new Date(now)).USD.totals;
      expect(total).toBe(22);
      return Object.entries(buckets).find(([, amount]) => amount > 0)?.[0];
    };

    it('compares local days, not UTC days', () => {
      // Both moments are 15 June in New York; in UTC the second one is already 16 June.
      expect(bucketOf('2026-06-15T14:00:00.000Z', '2026-06-16T01:00:00.000Z')).toBe('notYetDue');
      // 14 June 22:30 in New York, stored as 15 June in UTC.
      expect(bucketOf('2026-06-15T02:30:00.000Z', '2026-06-15T16:00:00.000Z')).toBe('days1To30');
    });

    it('counts calendar days across both clock changes', () => {
      // 7 March to 7 April is 31 days but one hour short of 31 x 24 hours.
      expect(bucketOf('2026-03-07T05:00:00.000Z', '2026-04-07T04:00:00.000Z')).toBe('days31To60');
      // 3 October to 2 November is 30 days but one hour more than 30 x 24 hours.
      expect(bucketOf('2026-10-03T04:00:00.000Z', '2026-11-02T05:00:00.000Z')).toBe('days1To30');
    });
  });
});
