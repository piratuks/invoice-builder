import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { CurrencyFormat } from './currencyFormat.js';
import type { Invoice, InvoiceAdd, InvoiceItem, InvoicePayment } from '@invoice-builder/contracts';
import {
  allocateDiscount,
  DiscountType,
  getItemAmount,
  getItemOwnDiscount,
  InvoiceItemTaxType,
  InvoiceStatus,
  InvoiceTaxType,
  InvoiceType
} from '@invoice-builder/contracts';

import { ReportDateType } from './reportDateType.js';

import type {
  AgedReceivablesByCurrency,
  ClientReceivables,
  InvoicesByCurrency,
  PdfSettings,
  ReceivablesByAge
} from './types.js';

import { formatAmount, getFormattedCurrency, getFormattingMeta } from './formatFunctions.js';

type CurrencySettings = Pick<PdfSettings, 'amountFormat'>;

export const getDaysLeft = (dueDate?: string, today: Date = new Date()) => {
  if (!dueDate) return 0;

  const d = typeof dueDate === 'string' ? parseISO(dueDate) : dueDate;

  const due = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const todayDateOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  return differenceInCalendarDays(due, todayDateOnly);
};

export const calcUnitPrice = (data: { supportsSubunit?: boolean; amountCents: number; subunit?: number }) => {
  const { supportsSubunit, amountCents, subunit } = data;

  if (supportsSubunit && subunit! === 0) return 0;

  const unitPrice = supportsSubunit ? amountCents / subunit! : amountCents;

  return unitPrice;
};

export const calcTax = (amount: number, taxRate: number, taxType?: InvoiceItemTaxType | InvoiceTaxType) => {
  if (!taxType) return 0;
  switch (taxType) {
    case InvoiceItemTaxType.exclusive:
    case InvoiceTaxType.exclusive:
      return (amount * taxRate) / 100;
    case InvoiceItemTaxType.inclusive:
    case InvoiceTaxType.inclusive:
      return (amount * taxRate) / (100 + taxRate);
    case InvoiceTaxType.deducted:
      return -(amount * taxRate) / 100;
    default:
      return 0;
  }
};

export const calcSurcharge = (data: {
  subTotal: number;
  surchargeType?: DiscountType;
  surchargeAmount?: number;
  surchargePercent?: number;
}) => {
  const { subTotal, surchargeType, surchargeAmount, surchargePercent } = data;

  if (!surchargeType) return 0;
  return surchargeType === DiscountType.fixed ? (surchargeAmount ?? 0) : (subTotal * (surchargePercent ?? 0)) / 100;
};

export const calcDiscount = (data: {
  subTotal: number;
  discountType?: DiscountType;
  discountAmount?: number;
  discountPercent?: number;
}) => {
  const { subTotal, discountType, discountAmount, discountPercent } = data;

  if (!discountType) return 0;
  return discountType === DiscountType.fixed ? (discountAmount ?? 0) : (subTotal * (discountPercent ?? 0)) / 100;
};

const getItemAmounts = (invoiceItems: InvoiceItem[]) => invoiceItems.map(getItemAmount);

const getOwnDiscount = (invoiceItems: InvoiceItem[], itemIndex?: number) => {
  const item = itemIndex === undefined ? undefined : invoiceItems[itemIndex];

  return item ? getItemOwnDiscount(item) : 0;
};

const getItemDiscount = (data: {
  unitTotal: number;
  itemIndex?: number;
  invoiceItems: InvoiceItem[];
  discountType?: DiscountType;
  discountAmount: number;
  discountPercent: number;
}) => {
  const { unitTotal, itemIndex, invoiceItems, discountType, discountAmount, discountPercent } = data;
  const amounts = getItemAmounts(invoiceItems);
  const subTotal = amounts.reduce((sum, amount) => sum + amount, 0);
  const totalDiscount = calcDiscount({ subTotal, discountType, discountAmount, discountPercent });

  if (itemIndex !== undefined) {
    return allocateDiscount(amounts, totalDiscount)[itemIndex] ?? 0;
  }

  return subTotal > 0 && totalDiscount > 0 ? Math.round((unitTotal / subTotal) * totalDiscount) : 0;
};

export const getInvoiceItemLevelTaxDiscount = (data: {
  taxRate: number;
  unitPrice: number;
  quantity: number;
  taxType?: InvoiceItemTaxType;
  itemIndex?: number;
  invoiceItems: InvoiceItem[];
  discountType?: DiscountType;
  discountAmount?: number;
  discountPercent?: number;
}) => {
  const {
    unitPrice,
    quantity,
    taxRate,
    taxType,
    itemIndex,
    invoiceItems,
    discountType,
    discountAmount = 0,
    discountPercent = 0
  } = data;
  const unitTotal = unitPrice * quantity - getOwnDiscount(invoiceItems, itemIndex);
  const discount = getItemDiscount({
    unitTotal,
    itemIndex,
    invoiceItems,
    discountType,
    discountAmount,
    discountPercent
  });

  const taxableAmount = unitTotal - discount;
  const tax = calcTax(taxableAmount, taxRate, taxType);

  return { tax, discount };
};

export const getInvoiceItemTotal = (data: {
  taxRate: number;
  unitPrice: number;
  quantity: number;
  taxType?: InvoiceItemTaxType;
  includeTax?: boolean;
  itemIndex?: number;
  invoiceItems: InvoiceItem[];
  discountType?: DiscountType;
  discountAmount?: number;
  discountPercent?: number;
}) => {
  const {
    unitPrice,
    quantity,
    includeTax = true,
    taxRate,
    taxType,
    itemIndex,
    invoiceItems,
    discountType,
    discountAmount = 0,
    discountPercent = 0
  } = data;
  const unitTotal = unitPrice * quantity - getOwnDiscount(invoiceItems, itemIndex);
  const discount = getItemDiscount({
    unitTotal,
    itemIndex,
    invoiceItems,
    discountType,
    discountAmount,
    discountPercent
  });

  const taxableAmount = unitTotal - discount;
  const tax = includeTax ? calcTax(taxableAmount, taxRate, taxType) : 0;

  return taxType === InvoiceItemTaxType.inclusive ? unitTotal - discount : unitTotal - discount + tax;
};

export const getInvoiceTotal = (data: {
  taxRate: number;
  taxType?: InvoiceTaxType;
  invoiceItems: InvoiceItem[];
  discountType?: DiscountType;
  discountAmount?: number;
  discountPercent?: number;
  shippingFee?: number;
  surchargeType?: DiscountType;
  surchargeAmount?: number;
  surchargePercent?: number;
  includeTax?: boolean;
}) => {
  const {
    taxRate,
    taxType,
    invoiceItems,
    discountType,
    discountAmount = 0,
    discountPercent = 0,
    shippingFee = 0,
    surchargeAmount = 0,
    surchargeType,
    surchargePercent,
    includeTax = true
  } = data;

  const itemAmounts = getItemAmounts(invoiceItems);
  const subTotal = itemAmounts.reduce((sum, amount) => sum + amount, 0);

  const totalDiscount = Math.round(calcDiscount({ subTotal, discountType, discountAmount, discountPercent }));
  const itemDiscounts = allocateDiscount(itemAmounts, totalDiscount);
  const afterDiscount = subTotal - totalDiscount;
  const totalSurcharge = calcSurcharge({
    subTotal: afterDiscount,
    surchargeType,
    surchargeAmount,
    surchargePercent
  });

  const taxInvoice = calcTax(afterDiscount, taxRate, taxType);
  let taxItems = 0;
  invoiceItems.forEach((item, index) => {
    const taxableAmount = itemAmounts[index] - itemDiscounts[index];
    if (item.taxType !== InvoiceItemTaxType.inclusive) taxItems += calcTax(taxableAmount, item.taxRate, item.taxType);
  });
  const tax = includeTax ? taxInvoice + taxItems : 0;

  return taxType === InvoiceTaxType.inclusive
    ? afterDiscount + shippingFee + totalSurcharge
    : afterDiscount + tax + shippingFee + totalSurcharge;
};

export const getPaidAmount = (invoicePayments: InvoicePayment[]) => {
  return invoicePayments.reduce((sum, p) => sum + Number(p.amountCents), 0) ?? 0;
};

export const getBalanceDue = (data: {
  taxRate: number;
  taxType?: InvoiceTaxType;
  invoiceItems: InvoiceItem[];
  discountType?: DiscountType;
  discountAmount?: number;
  discountPercent?: number;
  shippingFee?: number;
  surchargeType?: DiscountType;
  surchargeAmount?: number;
  surchargePercent?: number;
  invoicePayments: InvoicePayment[];
}) => {
  const {
    taxRate,
    taxType,
    invoiceItems,
    discountType,
    discountAmount = 0,
    discountPercent = 0,
    shippingFee = 0,
    surchargeAmount = 0,
    surchargeType,
    surchargePercent = 0,
    invoicePayments
  } = data;
  const balanceAmount =
    getInvoiceTotal({
      taxRate,
      taxType,
      invoiceItems,
      discountType,
      discountAmount,
      discountPercent,
      shippingFee,
      surchargeAmount,
      surchargeType,
      surchargePercent
    }) - getPaidAmount(invoicePayments);

  return balanceAmount;
};

export const aggregateInvoicesByCurrency = (
  invoices: Invoice[],
  from: string,
  to: string,
  reportDateType: ReportDateType
): InvoicesByCurrency => {
  const fromDate = parseISO(from);
  const toDate = parseISO(to);

  const filtered = invoices.filter(inv => {
    const issueDate = parseISO(inv.issuedAt);
    let paidAtDate: Date | undefined = undefined;

    if (inv.paidAt) {
      paidAtDate = parseISO(inv.paidAt);
    }

    if (reportDateType === ReportDateType.issuedAt) {
      return issueDate >= fromDate && issueDate <= toDate;
    }

    if (!paidAtDate) return false;

    return paidAtDate >= fromDate && paidAtDate <= toDate;
  });

  const getInvoicePaidAmount = (invoice: Invoice, totalAmountCents: number) => {
    const amountPaidCents = getPaidAmount(invoice.invoicePayments);

    if (invoice.status === InvoiceStatus.paid && amountPaidCents <= totalAmountCents) {
      return totalAmountCents / invoice.invoiceCurrencySnapshot!.currencySubunit;
    }

    return amountPaidCents / invoice.invoiceCurrencySnapshot!.currencySubunit;
  };

  const result: InvoicesByCurrency = {};

  filtered.forEach(invoice => {
    const code = invoice.invoiceCurrencySnapshot!.currencyCode;
    if (!result[code]) {
      result[code] = {
        currencyCode: code,
        currencySymbol: invoice.invoiceCurrencySnapshot!.currencySymbol,
        totalAmount: 0,
        totalAmountPaid: 0,
        balanceDue: 0,
        invoiceCount: 0,
        overdueCount: 0,
        collectionRate: 0,
        avgPerInvoice: 0,
        issuedAt: invoice.issuedAt,
        currencyId: invoice.currencyId,
        paidAt: invoice.paidAt
      };
    }
    const daysLeft = getDaysLeft(invoice.dueDate);
    const totalAmountCents = getInvoiceTotal({
      taxRate: invoice.taxRate,
      taxType: invoice.taxType,
      invoiceItems: invoice.invoiceItems,
      discountType: invoice.discountType,
      discountAmount: Number(invoice.discountAmountCents),
      discountPercent: invoice.discountPercent,
      surchargeType: invoice.surchargeType,
      surchargeAmount: Number(invoice.surchargeAmountCents),
      surchargePercent: invoice.surchargePercent,
      shippingFee: Number(invoice.shippingFeeCents)
    });
    const totalAmountPaid = getInvoicePaidAmount(invoice, totalAmountCents);
    const totalAmount = totalAmountCents / invoice.invoiceCurrencySnapshot!.currencySubunit;
    const remaining = totalAmount - totalAmountPaid;

    result[code].totalAmount += totalAmount;
    result[code].totalAmountPaid += totalAmountPaid;
    result[code].balanceDue += remaining;
    result[code].invoiceCount += 1;
    const isSettled = invoice.status === InvoiceStatus.paid || invoice.status === InvoiceStatus.closed;
    result[code].overdueCount += !isSettled && daysLeft < 0 ? 1 : 0;
  });

  Object.values(result).forEach(group => {
    group.collectionRate = group.totalAmount ? (group.totalAmountPaid / group.totalAmount) * 100 : 0;
    group.avgPerInvoice = group.invoiceCount ? group.totalAmountPaid / group.invoiceCount : 0;
  });

  return result;
};

const emptyReceivables = (): ReceivablesByAge => ({
  notYetDue: 0,
  days1To30: 0,
  days31To60: 0,
  days61To90: 0,
  daysOver90: 0,
  noDueDate: 0,
  total: 0
});

const getAgeBucket = (dueDate: string | undefined, today: Date): Exclude<keyof ReceivablesByAge, 'total'> => {
  // getDaysLeft returns 0 without a due date, which would read as "due today".
  if (!dueDate) return 'noDueDate';

  const daysLate = -getDaysLeft(dueDate, today);

  if (Number.isNaN(daysLate)) return 'noDueDate';
  if (daysLate <= 0) return 'notYetDue';
  if (daysLate <= 30) return 'days1To30';
  if (daysLate <= 60) return 'days31To60';
  if (daysLate <= 90) return 'days61To90';
  return 'daysOver90';
};

const compareByOldestDebt = (a: ClientReceivables, b: ClientReceivables) =>
  b.daysOver90 - a.daysOver90 ||
  b.days61To90 - a.days61To90 ||
  b.days31To60 - a.days31To60 ||
  b.days1To30 - a.days1To30 ||
  b.total - a.total ||
  a.clientName.localeCompare(b.clientName);

/**
 * Groups what is still owed today by how late it is. Unlike `aggregateInvoicesByCurrency` it has no
 * report period: an old unpaid invoice must not drop out because it was issued before the period.
 */
export const aggregateReceivablesByAge = (invoices: Invoice[], today: Date = new Date()): AgedReceivablesByCurrency => {
  const result: AgedReceivablesByCurrency = {};

  invoices.forEach(invoice => {
    const currency = invoice.invoiceCurrencySnapshot;
    const isSettled = invoice.status === InvoiceStatus.paid || invoice.status === InvoiceStatus.closed;
    if (!currency || isSettled || invoice.invoiceType === InvoiceType.quotation) return;

    const balanceCents = getBalanceDue({
      taxRate: invoice.taxRate,
      taxType: invoice.taxType,
      invoiceItems: invoice.invoiceItems,
      discountType: invoice.discountType,
      discountAmount: Number(invoice.discountAmountCents),
      discountPercent: invoice.discountPercent,
      surchargeType: invoice.surchargeType,
      surchargeAmount: Number(invoice.surchargeAmountCents),
      surchargePercent: invoice.surchargePercent,
      shippingFee: Number(invoice.shippingFeeCents),
      invoicePayments: invoice.invoicePayments
    });
    // Tax can leave a fraction of a cent. Rounding per invoice keeps the buckets adding up to the total.
    const balance = calcUnitPrice({
      supportsSubunit: true,
      amountCents: Math.round(balanceCents),
      subunit: currency.currencySubunit
    });
    // An overpaid invoice is money owed to the client. It must not hide another invoice's debt.
    if (balance <= 0) return;

    const code = currency.currencyCode;
    result[code] ??= { currencyCode: code, totals: emptyReceivables(), clients: [] };
    const { totals, clients } = result[code];

    let client = clients.find(c => c.clientId === invoice.clientId);
    if (!client) {
      client = {
        clientId: invoice.clientId,
        clientName: invoice.invoiceClientSnapshot?.clientName ?? '',
        ...emptyReceivables()
      };
      clients.push(client);
    }

    const bucket = getAgeBucket(invoice.dueDate, today);
    [totals, client].forEach(amounts => {
      amounts[bucket] += balance;
      amounts.total += balance;
    });
  });

  Object.values(result).forEach(group => group.clients.sort(compareByOldestDebt));

  return result;
};

export const createCurrencyFormatter = (data: {
  storeSettings?: CurrencySettings;
  currencySymbol?: string;
  currencyCode?: string;
  currencySubunit?: number;
  currencyFormat?: string;
}) => {
  const { storeSettings, currencySymbol, currencyCode, currencyFormat } = data;

  const supports = supportsCurrencySubunit(data);

  return (amount: number) =>
    supports
      ? getFormattedCurrency({
          amount,
          amountFormat: storeSettings!.amountFormat,
          format: currencyFormat as CurrencyFormat,
          symbol: currencySymbol!,
          code: currencyCode!
        })
      : formatAmount(amount, storeSettings!.amountFormat);
};

export const supportsCurrencySubunit = (data: {
  storeSettings?: CurrencySettings;
  currencySymbol?: string;
  currencyCode?: string;
  currencySubunit?: number;
  currencyFormat?: string;
}) => {
  const { storeSettings, currencySymbol, currencyCode, currencySubunit, currencyFormat } = data;
  return Boolean(
    storeSettings &&
    currencySymbol !== undefined &&
    currencyCode !== undefined &&
    currencySubunit !== undefined &&
    currencyFormat !== undefined
  );
};

export const getPaidData = (data: {
  storeSettings?: CurrencySettings;
  currencySymbol?: string;
  currencyCode?: string;
  currencySubunit?: number;
  currencyFormat?: string;
  invoicePayment?: InvoicePayment;
}) => {
  const { storeSettings, currencySymbol, currencyCode, currencySubunit, currencyFormat, invoicePayment } = data;

  const supportsSubunit = supportsCurrencySubunit({
    storeSettings,
    currencySymbol,
    currencyCode,
    currencySubunit,
    currencyFormat
  });
  const localFormat = createCurrencyFormatter({
    storeSettings,
    currencySymbol,
    currencyCode,
    currencySubunit,
    currencyFormat
  });

  const amountPaid = calcUnitPrice({
    supportsSubunit,
    amountCents: Number(invoicePayment?.amountCents ?? 0),
    subunit: currencySubunit
  });

  return {
    amountPaid,
    amountPaidFormatted: localFormat(amountPaid)
  };
};

export const getFinancialData = (data: {
  storeSettings?: CurrencySettings;
  currencySymbol?: string;
  currencyCode?: string;
  currencySubunit?: number;
  currencyFormat?: string;
  invoiceItems: InvoiceItem[];
  discountType?: DiscountType;
  discountAmount?: number;
  discountPercent?: number;
  taxRate: number;
  shippingAmount?: number;
  surchargeAmount?: number;
  surchargeType?: DiscountType;
  surchargePercent?: number;
  taxType?: InvoiceTaxType;
  invoicePayments: InvoicePayment[];
}) => {
  const {
    storeSettings,
    currencySymbol,
    currencyCode,
    currencySubunit,
    currencyFormat,
    invoiceItems,
    discountType,
    discountAmount = 0,
    discountPercent = 0,
    shippingAmount = 0,
    surchargeAmount = 0,
    surchargeType,
    surchargePercent,
    taxRate,
    taxType,
    invoicePayments
  } = data;

  const supportsSubunit = supportsCurrencySubunit({
    storeSettings,
    currencySymbol,
    currencyCode,
    currencySubunit,
    currencyFormat
  });
  const format = createCurrencyFormatter({
    storeSettings,
    currencySymbol,
    currencyCode,
    currencySubunit,
    currencyFormat
  });

  let isInclusive = false;
  let subTotalAmount = 0;
  let totalItemTaxAmount = 0;
  invoiceItems?.forEach((item, index) => {
    const { tax: itemLevelTax } = getInvoiceItemLevelTaxDiscount({
      taxRate: item.taxRate,
      unitPrice: Number(item.invoiceItemSnapshot.unitPriceCents),
      quantity: Number(item.quantity),
      taxType: item.taxType,
      itemIndex: index,
      invoiceItems,
      discountType,
      discountAmount,
      discountPercent
    });

    totalItemTaxAmount += itemLevelTax;
    subTotalAmount += getItemAmount(item);

    if (item.taxType === InvoiceItemTaxType.inclusive) {
      isInclusive = true;
    }
  });
  if (!isInclusive && taxType === InvoiceTaxType.inclusive) {
    isInclusive = true;
  }

  const calculatedDiscountAmount = Math.round(
    calcDiscount({
      subTotal: subTotalAmount,
      discountAmount,
      discountPercent,
      discountType
    })
  );
  const totalAmountAfterDiscount = subTotalAmount - calculatedDiscountAmount;

  const calculatedSurchargeAmount = calcSurcharge({
    subTotal: totalAmountAfterDiscount,
    surchargeAmount,
    surchargePercent,
    surchargeType
  });

  const invoiceLevelTax = calcTax(totalAmountAfterDiscount, taxRate, taxType);
  const taxTotalAmount = totalItemTaxAmount + invoiceLevelTax;
  let totalAmount = totalAmountAfterDiscount + shippingAmount + calculatedSurchargeAmount;

  if (!isInclusive) {
    totalAmount += taxTotalAmount;
  }
  const paidAmount = getPaidAmount(invoicePayments);
  const balanceDue = totalAmount - paidAmount;

  const finalShippingAmount = calcUnitPrice({
    supportsSubunit,
    amountCents: shippingAmount,
    subunit: currencySubunit
  });
  const finalSubTotalAmount = calcUnitPrice({
    supportsSubunit,
    amountCents: subTotalAmount,
    subunit: currencySubunit
  });
  const finalTaxTotalAmount = calcUnitPrice({
    supportsSubunit,
    amountCents: taxTotalAmount,
    subunit: currencySubunit
  });
  const finalDiscountAmount = calcUnitPrice({
    supportsSubunit,
    amountCents: calculatedDiscountAmount,
    subunit: currencySubunit
  });
  const finalSurchargeAmount = calcUnitPrice({
    supportsSubunit,
    amountCents: calculatedSurchargeAmount,
    subunit: currencySubunit
  });
  const finalTotalAmount = calcUnitPrice({
    supportsSubunit,
    amountCents: totalAmount,
    subunit: currencySubunit
  });
  const finalPaidAmount = calcUnitPrice({
    supportsSubunit,
    amountCents: paidAmount,
    subunit: currencySubunit
  });
  const finalBalanceDue = calcUnitPrice({
    supportsSubunit,
    amountCents: balanceDue,
    subunit: currencySubunit
  });

  return {
    formattedSubTotalAmount: format(finalSubTotalAmount),
    formattedTotalTaxAmount: format(finalTaxTotalAmount),
    discountAmountFormatted: format(finalDiscountAmount),
    shippingAmountFormatted: format(finalShippingAmount),
    surchargeAmountFormatted: format(finalSurchargeAmount),
    totalAmountFormatted: format(finalTotalAmount),
    totalAmountPaidFormatted: format(finalPaidAmount),
    balanceDueFormatted: format(finalBalanceDue),
    subTotalAmount: finalSubTotalAmount,
    totalTax: finalTaxTotalAmount,
    discountAmount: finalDiscountAmount,
    shippingAmount: finalShippingAmount,
    surchargeAmount: finalSurchargeAmount,
    totalAmount: finalTotalAmount,
    totalAmountPaid: finalPaidAmount,
    balanceDue: finalBalanceDue
  };
};

/**
 * The balance a receipt prints, rounded to the decimals the amount format shows. Tax can leave a fraction of a
 * cent, so an invoice paid at its printed total would otherwise show a balance of "-0.01" or "-0.00".
 */
export const getReceiptBalance = (data: { invoiceForm?: InvoiceAdd; storeSettings?: CurrencySettings }) => {
  const { invoiceForm, storeSettings } = data;
  const currency = {
    storeSettings,
    currencySymbol: invoiceForm?.invoiceCurrencySnapshot?.currencySymbol,
    currencyCode: invoiceForm?.invoiceCurrencySnapshot?.currencyCode,
    currencySubunit: invoiceForm?.invoiceCurrencySnapshot?.currencySubunit ?? 0,
    currencyFormat: invoiceForm?.currencyFormat
  };
  const balanceCents = getBalanceDue({
    taxRate: invoiceForm?.taxRate ?? 0,
    taxType: invoiceForm?.taxType,
    invoiceItems: invoiceForm?.invoiceItems ?? [],
    discountType: invoiceForm?.discountType,
    discountAmount: Number(invoiceForm?.discountAmountCents ?? 0),
    discountPercent: invoiceForm?.discountPercent,
    shippingFee: Number(invoiceForm?.shippingFeeCents ?? 0),
    surchargeType: invoiceForm?.surchargeType,
    surchargeAmount: Number(invoiceForm?.surchargeAmountCents ?? 0),
    surchargePercent: invoiceForm?.surchargePercent,
    invoicePayments: invoiceForm?.invoicePayments ?? []
  });
  const precision = getFormattingMeta(storeSettings?.amountFormat).hasDecimal ? 100 : 1;
  const scaledBalance = calcUnitPrice({
    supportsSubunit: supportsCurrencySubunit(currency),
    amountCents: balanceCents * precision,
    subunit: currency.currencySubunit
  });
  // Adding 0 turns -0 into 0, which would print as "-0.00".
  const balance = (Math.round(scaledBalance) + 0) / precision;

  return { balance, balanceFormatted: createCurrencyFormatter(currency)(balance) };
};

/** A receipt confirms money received, so "paid" alone is not enough: the recorded payments must cover the total. */
export const canIssueReceipt = (data: { invoiceForm?: InvoiceAdd; storeSettings?: CurrencySettings }) => {
  const { invoiceForm, storeSettings } = data;

  return (
    storeSettings !== undefined &&
    invoiceForm?.invoiceType === InvoiceType.invoice &&
    invoiceForm.status === InvoiceStatus.paid &&
    getPaidAmount(invoiceForm.invoicePayments ?? []) > 0 &&
    getReceiptBalance({ invoiceForm, storeSettings }).balance <= 0
  );
};

export const getItemFinancialData = (data: {
  storeSettings?: CurrencySettings;
  currencySymbol?: string;
  currencyCode?: string;
  currencySubunit?: number;
  currencyFormat?: string;
  unitPrice: number;
  quantity: number;
  taxType?: InvoiceItemTaxType;
  taxRate: number;
  itemIndex?: number;
  invoiceItems: InvoiceItem[];
  discountType?: DiscountType;
  discountAmount?: number;
  discountPercent?: number;
}) => {
  const {
    storeSettings,
    currencySymbol,
    currencyCode,
    currencySubunit,
    currencyFormat,
    unitPrice,
    discountType,
    discountAmount = 0,
    discountPercent = 0,
    quantity,
    taxType,
    taxRate,
    itemIndex,
    invoiceItems
  } = data;

  const supportsSubunit = supportsCurrencySubunit({
    storeSettings,
    currencySymbol,
    currencyCode,
    currencySubunit,
    currencyFormat
  });
  const format = createCurrencyFormatter({
    storeSettings,
    currencySymbol,
    currencyCode,
    currencySubunit,
    currencyFormat
  });
  const ownDiscount = getOwnDiscount(invoiceItems, itemIndex);
  const totalUnitPrice = unitPrice * quantity - ownDiscount;
  const { tax: itemLevelTax, discount: itemLevelDiscount } = getInvoiceItemLevelTaxDiscount({
    taxRate: taxRate,
    unitPrice: unitPrice,
    quantity: quantity,
    taxType: taxType,
    itemIndex,
    invoiceItems,
    discountType,
    discountAmount,
    discountPercent
  });
  const finalUnitPriceTotal = calcUnitPrice({
    supportsSubunit: supportsSubunit,
    amountCents: totalUnitPrice,
    subunit: currencySubunit
  });
  const finalUnitPrice = calcUnitPrice({
    supportsSubunit: supportsSubunit,
    amountCents: unitPrice,
    subunit: currencySubunit
  });
  const finalItemTax = calcUnitPrice({
    supportsSubunit: supportsSubunit,
    amountCents: itemLevelTax,
    subunit: currencySubunit
  });
  const finalItemDiscount = calcUnitPrice({
    supportsSubunit: supportsSubunit,
    amountCents: itemLevelDiscount,
    subunit: currencySubunit
  });
  const finalOwnDiscount = calcUnitPrice({
    supportsSubunit: supportsSubunit,
    amountCents: ownDiscount,
    subunit: currencySubunit
  });
  const ownDiscountItem = itemIndex === undefined ? undefined : invoiceItems[itemIndex];
  const ownDiscountPercent =
    ownDiscountItem?.discountType === DiscountType.percentage ? ` (${ownDiscountItem.discountPercent ?? 0}%)` : '';

  return {
    formattedUnitPrice: format(finalUnitPrice),
    formattedTotal: format(finalUnitPriceTotal),
    formattedTax: format(finalItemTax),
    formattedItemDiscountAmount: format(finalItemDiscount),
    formattedOwnDiscount: `${format(finalOwnDiscount)}${ownDiscountPercent}`,
    unitPrice: finalUnitPrice,
    totalUnitPrice: finalUnitPriceTotal,
    invoiceTaxAmount: finalItemTax,
    itemDiscountAmount: finalItemDiscount,
    ownDiscountAmount: finalOwnDiscount
  };
};
