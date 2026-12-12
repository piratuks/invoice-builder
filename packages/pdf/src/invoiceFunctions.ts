import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { CurrencyFormat } from './currencyFormat.js';
import type { Invoice, InvoiceItem, InvoicePayment } from '@invoice-builder/contracts';
import {
  allocateDiscount,
  calculateAlgerianFiscalStamp,
  DiscountType,
  InvoiceItemTaxType,
  InvoiceStatus,
  InvoiceTaxType
} from '@invoice-builder/contracts';

import { ReportDateType } from './reportDateType.js';

import type { InvoicesByCurrency, PdfSettings } from './types.js';

import { formatAmount, getFormattedCurrency } from './formatFunctions.js';

type CurrencySettings = Pick<PdfSettings, 'amountFormat'>;

export const getDaysLeft = (dueDate?: string) => {
  if (!dueDate) return 0;

  const d = typeof dueDate === 'string' ? parseISO(dueDate) : dueDate;

  const due = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = new Date();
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

const getItemAmounts = (invoiceItems: InvoiceItem[]) =>
  invoiceItems.map(item => Number(item.invoiceItemSnapshot.unitPriceCents) * Number(item.quantity));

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
  const unitTotal = unitPrice * quantity;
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
  const unitTotal = unitPrice * quantity;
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
  withholdingRate?: number;
  fiscalStampEnabled?: boolean;
  currencyCode?: string;
  currencySubunit?: number;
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
    includeTax = true,
    withholdingRate = 0,
    fiscalStampEnabled = false,
    currencyCode,
    currencySubunit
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
  let inclusiveItemTax = 0;
  invoiceItems.forEach((item, index) => {
    const taxableAmount = itemAmounts[index] - itemDiscounts[index];
    if (item.taxType === InvoiceItemTaxType.inclusive) {
      inclusiveItemTax += calcTax(taxableAmount, item.taxRate, item.taxType);
    } else {
      taxItems += calcTax(taxableAmount, item.taxRate, item.taxType);
    }
  });
  const tax = includeTax ? taxInvoice + taxItems : 0;

  const totalBeforeAlgerianAdjustments =
    taxType === InvoiceTaxType.inclusive
      ? afterDiscount + shippingFee + totalSurcharge
      : afterDiscount + tax + shippingFee + totalSurcharge;
  if (!includeTax) return totalBeforeAlgerianAdjustments;

  const withholdingBase = Math.max(
    afterDiscount - inclusiveItemTax - (taxType === InvoiceTaxType.inclusive ? taxInvoice : 0),
    0
  );
  const withholding = Math.round((withholdingBase * withholdingRate) / 100);
  const unit = currencySubunit || 100;
  const stamp =
    fiscalStampEnabled && currencyCode?.toUpperCase() === 'DZD'
      ? Math.round(calculateAlgerianFiscalStamp(totalBeforeAlgerianAdjustments / unit) * unit)
      : 0;

  return totalBeforeAlgerianAdjustments + stamp - withholding;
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
  withholdingRate?: number;
  fiscalStampEnabled?: boolean;
  currencyCode?: string;
  currencySubunit?: number;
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
    invoicePayments,
    withholdingRate,
    fiscalStampEnabled,
    currencyCode,
    currencySubunit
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
      surchargePercent,
      withholdingRate,
      fiscalStampEnabled,
      currencyCode,
      currencySubunit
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
      withholdingRate: invoice.withholdingRate,
      fiscalStampEnabled: invoice.fiscalStampEnabled,
      currencyCode: invoice.invoiceCurrencySnapshot?.currencyCode,
      currencySubunit: invoice.invoiceCurrencySnapshot?.currencySubunit,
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
  withholdingRate?: number;
  fiscalStampEnabled?: boolean;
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
    invoicePayments,
    withholdingRate = 0,
    fiscalStampEnabled = false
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
  let inclusiveItemTaxAmount = 0;
  invoiceItems?.forEach((item, index) => {
    const subTotal = getInvoiceItemTotal({
      taxRate: item.taxRate,
      unitPrice: Number(item.invoiceItemSnapshot.unitPriceCents),
      quantity: Number(item.quantity),
      taxType: item.taxType,
      includeTax: false,
      invoiceItems
    });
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
    if (item.taxType === InvoiceItemTaxType.inclusive) inclusiveItemTaxAmount += itemLevelTax;
    subTotalAmount += subTotal;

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
  const withholdingBase = Math.max(
    totalAmountAfterDiscount - inclusiveItemTaxAmount - (taxType === InvoiceTaxType.inclusive ? invoiceLevelTax : 0),
    0
  );
  const withholdingAmount = Math.round((withholdingBase * withholdingRate) / 100);
  let totalAmount = totalAmountAfterDiscount + shippingAmount + calculatedSurchargeAmount;

  if (!isInclusive) {
    totalAmount += taxTotalAmount;
  }
  const isDinarInvoice = currencyCode?.toUpperCase() === 'DZD';
  const currencyUnit = currencySubunit || 100;
  const fiscalStampAmount =
    fiscalStampEnabled && isDinarInvoice
      ? Math.round(calculateAlgerianFiscalStamp(totalAmount / currencyUnit) * currencyUnit)
      : 0;
  totalAmount = totalAmount + fiscalStampAmount - withholdingAmount;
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
  const finalWithholdingAmount = calcUnitPrice({
    supportsSubunit,
    amountCents: withholdingAmount,
    subunit: currencySubunit
  });
  const finalFiscalStampAmount = calcUnitPrice({
    supportsSubunit,
    amountCents: fiscalStampAmount,
    subunit: currencySubunit
  });

  return {
    formattedSubTotalAmount: format(finalSubTotalAmount),
    formattedTotalTaxAmount: format(finalTaxTotalAmount),
    discountAmountFormatted: format(finalDiscountAmount),
    shippingAmountFormatted: format(finalShippingAmount),
    surchargeAmountFormatted: format(finalSurchargeAmount),
    withholdingAmountFormatted: format(finalWithholdingAmount),
    fiscalStampAmountFormatted: format(finalFiscalStampAmount),
    totalAmountFormatted: format(finalTotalAmount),
    totalAmountPaidFormatted: format(finalPaidAmount),
    balanceDueFormatted: format(finalBalanceDue),
    subTotalAmount: finalSubTotalAmount,
    totalTax: finalTaxTotalAmount,
    discountAmount: finalDiscountAmount,
    shippingAmount: finalShippingAmount,
    surchargeAmount: finalSurchargeAmount,
    withholdingAmount: finalWithholdingAmount,
    fiscalStampAmount: finalFiscalStampAmount,
    totalAmount: finalTotalAmount,
    totalAmountPaid: finalPaidAmount,
    balanceDue: finalBalanceDue
  };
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
  const totalUnitPrice = unitPrice * quantity;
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

  return {
    formattedUnitPrice: format(finalUnitPrice),
    formattedTotal: format(finalUnitPriceTotal),
    formattedTax: format(finalItemTax),
    formattedItemDiscountAmount: format(finalItemDiscount),
    unitPrice: finalUnitPrice,
    totalUnitPrice: finalUnitPriceTotal,
    invoiceTaxAmount: finalItemTax,
    itemDiscountAmount: finalItemDiscount
  };
};
