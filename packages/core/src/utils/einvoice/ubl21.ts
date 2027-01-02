// Utility to generate UBL 2.1 XML compliant with PEPPOL BIS Billing 3.0
// using the existing data.
//
// Scope: Generate a standards-aligned subset that covers all mandatory
// fields and commonly required recommended fields for successful exchange.
// https://docs.peppol.eu/poacc/billing/3.0/
// https://peppolvalidator.com/
// https://validator.invoice-portal.de/
//
// Note: XRechnung (UBL 2.1) and UBL 2.1 PEPPOL are almost identical therefore generateUBLInvoiceXML accepts EInvoice (ubl21 or xrechnung)
// Note: For XRechnung, the BuyerReference must contain the Leitweg-ID.

import { DateFormat, EInvoice } from '@invoice-builder/contracts';

import type { CalculatedInvoice } from '../../types/einvoice';
import type { InvoiceRow } from '../../types/invoice';
import { formatDate, formatXml, splitAddress, xmlEscape } from './helperFunctions';
import { calculateInvoiceTotals, getTotalAmountPaidCents } from './invoiceFunctions';

const amountTag = (name: string, n: number, currency: string): string => {
  return `<cbc:${name} currencyID="${xmlEscape(currency)}">${n.toFixed(2)}</cbc:${name}>`;
};

const decimals2 = (n: number): string => {
  return (Math.round(n * 100) / 100).toFixed(2);
};

const decimals4 = (n: number): string => {
  return (Math.round(n * 10000) / 10000).toFixed(4);
};

// The per-rate allowance is the sum of the line discount shares at that rate,
// so each rate's taxable amount matches its lines minus its allowance (BR-S-08).
const allocateDiscountByVat = (invoice: InvoiceRow, calc: CalculatedInvoice): { rate: number; amount: number }[] => {
  const groups = new Map<number, number>();

  calc.lines.forEach(line => {
    groups.set(line.taxRate, (groups.get(line.taxRate) ?? 0) + line.discountAmount);
  });

  return Array.from(groups.entries()).map(([rate, discountCents]) => ({
    rate,
    amount: discountCents / invoice.invoiceCurrencySnapshot!.currencySubunit
  }));
};

const getXMLDiscount = (invoice: InvoiceRow, calc: CalculatedInvoice) => {
  return allocateDiscountByVat(invoice, calc)
    .sort((a, b) => a.rate - b.rate)
    .filter(d => d.amount > 0)
    .map(
      d => `
      <cac:AllowanceCharge>
        <cbc:ChargeIndicator>false</cbc:ChargeIndicator>
        <cbc:AllowanceChargeReason>Discount</cbc:AllowanceChargeReason>
        <cbc:Amount currencyID="${xmlEscape(invoice.invoiceCurrencySnapshot!.currencyCode)}">${decimals2(d.amount)}</cbc:Amount>
        <cac:TaxCategory>
          <cbc:ID>${d.rate > 0 ? 'S' : 'Z'}</cbc:ID> 
          <cbc:Percent>${decimals2(d.rate)}</cbc:Percent>
          <cac:TaxScheme>
            <cbc:ID>${xmlEscape(invoice.taxName || 'VAT')}</cbc:ID>
          </cac:TaxScheme>
        </cac:TaxCategory>
      </cac:AllowanceCharge>
    `
    )
    .join('');
};

const getAllowances = (invoice: InvoiceRow, calc: CalculatedInvoice) => {
  const shippingAmount = Number(invoice.shippingFeeCents) / invoice.invoiceCurrencySnapshot!.currencySubunit;
  const surchargeAmount = Number(calc.surchargeTotal) / invoice.invoiceCurrencySnapshot!.currencySubunit;

  const discountXml = getXMLDiscount(invoice, calc);

  return `
    ${discountXml}
    ${
      calc.surchargeTotal > 0
        ? `
          <cac:AllowanceCharge>
            <cbc:ChargeIndicator>true</cbc:ChargeIndicator>
            <cbc:AllowanceChargeReason>${xmlEscape(invoice.surchargeName || 'Surcharge')}</cbc:AllowanceChargeReason>
            <cbc:Amount currencyID="${xmlEscape(invoice.invoiceCurrencySnapshot!.currencyCode)}">${decimals2(surchargeAmount)}</cbc:Amount>
            <cac:TaxCategory>
              <cbc:ID>Z</cbc:ID>
              <cbc:Percent>0.00</cbc:Percent>
              <cac:TaxScheme><cbc:ID>${xmlEscape(invoice.taxName || 'VAT')}</cbc:ID></cac:TaxScheme>
            </cac:TaxCategory>
          </cac:AllowanceCharge>`
        : ''
    }
    ${
      calc.shippingTotal > 0
        ? `
        <cac:AllowanceCharge>
          <cbc:ChargeIndicator>true</cbc:ChargeIndicator>
          <cbc:AllowanceChargeReason>Shipping fee</cbc:AllowanceChargeReason>
          <cbc:Amount currencyID="${xmlEscape(invoice.invoiceCurrencySnapshot!.currencyCode)}">${decimals2(shippingAmount)}</cbc:Amount>
          <cac:TaxCategory>
            <cbc:ID>Z</cbc:ID>
            <cbc:Percent>0.00</cbc:Percent>
            <cac:TaxScheme><cbc:ID>${xmlEscape(invoice.taxName || 'VAT')}</cbc:ID></cac:TaxScheme>
          </cac:TaxCategory>
        </cac:AllowanceCharge>`
        : ''
    }
  `;
};

const getXMLHeader = (invoice: InvoiceRow, einvoice: EInvoice.ubl21 | EInvoice.xrechnung) => {
  const noteText = [invoice.thanksNotes, invoice.customerNotes, invoice.termsConditionNotes]
    .filter(Boolean)
    .join(' | ');

  const issueDate = formatDate(invoice.issuedAt ?? new Date(), DateFormat.yyyyMMddDash);
  const dueDate = invoice.dueDate ? formatDate(invoice.dueDate, DateFormat.yyyyMMddDash) : undefined;
  const buyerReference = invoice.invoiceClientSnapshot?.clientBuyerReference?.trim();
  const orderNumber = invoice.orderNumber?.trim();
  const customizationID =
    einvoice === EInvoice.xrechnung
      ? 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0'
      : 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0';

  return `
    <cbc:CustomizationID>${customizationID}</cbc:CustomizationID>
    <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
    <cbc:ID>${xmlEscape(invoice.invoiceNumber)}</cbc:ID>
    <cbc:IssueDate>${issueDate}</cbc:IssueDate>
    <cbc:DueDate>${dueDate}</cbc:DueDate>
    <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
    ${noteText ? `<cbc:Note>${xmlEscape(noteText)}</cbc:Note>` : ''}
    <cbc:DocumentCurrencyCode>${xmlEscape(invoice.invoiceCurrencySnapshot!.currencyCode)}</cbc:DocumentCurrencyCode>
    ${buyerReference ? `<cbc:BuyerReference>${xmlEscape(buyerReference)}</cbc:BuyerReference>` : ''}
    ${
      orderNumber
        ? `<cac:OrderReference>
      <cbc:ID>${xmlEscape(orderNumber)}</cbc:ID>
    </cac:OrderReference>`
        : ''
    }
  `;
};

const getXMLSupplier = (invoice: InvoiceRow, einvoice: EInvoice.ubl21 | EInvoice.xrechnung) => {
  const sellerAddress = splitAddress(invoice.invoiceBusinessSnapshot?.businessAddress);
  if (!sellerAddress.countryCode && invoice.invoiceBusinessSnapshot!.businessCountryCode) {
    sellerAddress.countryCode = invoice.invoiceBusinessSnapshot!.businessCountryCode.toUpperCase();
  }

  const supplierParty = `
  <cac:AccountingSupplierParty>
    <cac:Party>
      ${invoice.invoiceBusinessSnapshot!.businessPeppolEndpointId ? `<cbc:EndpointID${invoice.invoiceBusinessSnapshot!.businessPeppolEndpointSchemeId ? ` schemeID="${xmlEscape(invoice.invoiceBusinessSnapshot!.businessPeppolEndpointSchemeId)}"` : ''}>${xmlEscape(invoice.invoiceBusinessSnapshot!.businessPeppolEndpointId)}</cbc:EndpointID>` : ''}
      <cac:PartyName><cbc:Name>${xmlEscape(invoice.invoiceBusinessSnapshot!.businessName)}</cbc:Name></cac:PartyName>
      <cac:PostalAddress>
        ${sellerAddress.street ? `<cbc:StreetName>${xmlEscape(sellerAddress.street)}</cbc:StreetName>` : ''}
        ${sellerAddress.city ? `<cbc:CityName>${xmlEscape(sellerAddress.city)}</cbc:CityName>` : ''}
        ${sellerAddress.postalZone ? `<cbc:PostalZone>${xmlEscape(sellerAddress.postalZone)}</cbc:PostalZone>` : ''}
        <cac:Country><cbc:IdentificationCode>${xmlEscape(sellerAddress.countryCode)}</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>
      ${invoice.invoiceBusinessSnapshot?.businessVatCode || invoice.invoiceBusinessSnapshot?.businessCode ? `<cac:PartyTaxScheme><cbc:CompanyID>${xmlEscape(invoice.invoiceBusinessSnapshot?.businessVatCode || invoice.invoiceBusinessSnapshot?.businessCode)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>${invoice.taxName || 'VAT'}</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : ''}
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${xmlEscape(invoice.invoiceBusinessSnapshot!.businessName)}</cbc:RegistrationName>
        ${invoice.invoiceBusinessSnapshot!.businessVatCode ? `<cbc:CompanyID>${xmlEscape(invoice.invoiceBusinessSnapshot!.businessVatCode)}</cbc:CompanyID>` : ''}
      </cac:PartyLegalEntity>
      ${
        invoice.invoiceBusinessSnapshot!.businessPhone || invoice.invoiceBusinessSnapshot!.businessEmail
          ? `
      <cac:Contact>
        ${invoice.invoiceBusinessSnapshot!.businessName && einvoice === EInvoice.xrechnung ? `<cbc:Name>${xmlEscape(invoice.invoiceBusinessSnapshot!.businessName)}</cbc:Name>` : ''}
        ${invoice.invoiceBusinessSnapshot!.businessPhone ? `<cbc:Telephone>${xmlEscape(invoice.invoiceBusinessSnapshot!.businessPhone)}</cbc:Telephone>` : ''}
        ${invoice.invoiceBusinessSnapshot!.businessEmail ? `<cbc:ElectronicMail>${xmlEscape(invoice.invoiceBusinessSnapshot!.businessEmail)}</cbc:ElectronicMail>` : ''}
      </cac:Contact>`
          : ''
      }
    </cac:Party>
  </cac:AccountingSupplierParty>`;

  return supplierParty;
};

const getXMLBuyer = (invoice: InvoiceRow) => {
  const buyerAddress = splitAddress(invoice.invoiceClientSnapshot?.clientAddress);
  if (!buyerAddress.countryCode && invoice.invoiceClientSnapshot!.clientCountryCode) {
    buyerAddress.countryCode = invoice.invoiceClientSnapshot!.clientCountryCode.toUpperCase();
  }

  const customerParty = `
  <cac:AccountingCustomerParty>
    <cac:Party>
      ${invoice.invoiceClientSnapshot!.clientPeppolEndpointId ? `<cbc:EndpointID${invoice.invoiceClientSnapshot!.clientPeppolEndpointSchemeId ? ` schemeID="${xmlEscape(invoice.invoiceClientSnapshot!.clientPeppolEndpointSchemeId)}"` : ''}>${xmlEscape(invoice.invoiceClientSnapshot!.clientPeppolEndpointId)}</cbc:EndpointID>` : ''}
      <cac:PartyName><cbc:Name>${xmlEscape(invoice.invoiceClientSnapshot!.clientName)}</cbc:Name></cac:PartyName>
      <cac:PostalAddress>
        ${buyerAddress.street ? `<cbc:StreetName>${xmlEscape(buyerAddress.street)}</cbc:StreetName>` : ''}
        ${buyerAddress.city ? `<cbc:CityName>${xmlEscape(buyerAddress.city)}</cbc:CityName>` : ''}
        ${buyerAddress.postalZone ? `<cbc:PostalZone>${xmlEscape(buyerAddress.postalZone)}</cbc:PostalZone>` : ''}
        <cac:Country><cbc:IdentificationCode>${xmlEscape(buyerAddress.countryCode)}</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>
      ${invoice.invoiceClientSnapshot!.clientVatCode ? `<cac:PartyTaxScheme><cbc:CompanyID>${xmlEscape(invoice.invoiceClientSnapshot!.clientVatCode)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>${invoice.taxName || 'VAT'}</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : ''}
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${xmlEscape(invoice.invoiceClientSnapshot!.clientName)}</cbc:RegistrationName>
        ${invoice.invoiceClientSnapshot!.clientVatCode ? `<cbc:CompanyID>${xmlEscape(invoice.invoiceClientSnapshot!.clientVatCode)}</cbc:CompanyID>` : ''}
      </cac:PartyLegalEntity>
      ${
        invoice.invoiceClientSnapshot!.clientPhone || invoice.invoiceClientSnapshot!.clientEmail
          ? `
      <cac:Contact>
        ${invoice.invoiceClientSnapshot!.clientPhone ? `<cbc:Telephone>${xmlEscape(invoice.invoiceClientSnapshot!.clientPhone)}</cbc:Telephone>` : ''}
        ${invoice.invoiceClientSnapshot!.clientEmail ? `<cbc:ElectronicMail>${xmlEscape(invoice.invoiceClientSnapshot!.clientEmail)}</cbc:ElectronicMail>` : ''}
      </cac:Contact>`
          : ''
      }
    </cac:Party>
  </cac:AccountingCustomerParty>`;

  return customerParty;
};

const getXMLDelivery = (invoice: InvoiceRow) => {
  const issueDate = formatDate(invoice.issuedAt ?? new Date(), DateFormat.yyyyMMddDash);

  return `
    <cac:Delivery>
      <cbc:ActualDeliveryDate>${issueDate}</cbc:ActualDeliveryDate>
    </cac:Delivery>
  `;
};

const getXMLPaymentMeans = (invoice: InvoiceRow) => {
  const paymentMeans = invoice.invoiceBankSnapshot
    ? `
  <cac:PaymentMeans>
    <cbc:PaymentMeansCode>30</cbc:PaymentMeansCode>
    <cac:PayeeFinancialAccount>
      ${invoice.invoiceBankSnapshot.accountNumber ? `<cbc:ID>${xmlEscape(invoice.invoiceBankSnapshot.accountNumber)}</cbc:ID>` : ''}
      ${invoice.invoiceBankSnapshot.accountHolder ? `<cbc:Name>${xmlEscape(invoice.invoiceBankSnapshot.accountHolder)}</cbc:Name>` : ''}
      ${
        invoice.invoiceBankSnapshot.swiftCode
          ? `
      <cac:FinancialInstitutionBranch>
        <cbc:ID>${xmlEscape(invoice.invoiceBankSnapshot.swiftCode)}</cbc:ID>
      </cac:FinancialInstitutionBranch>`
          : ''
      }
    </cac:PayeeFinancialAccount>
  </cac:PaymentMeans>`
    : '';

  return paymentMeans;
};

const getXMLShippingTaxTotal = (invoice: InvoiceRow, calc: CalculatedInvoice, zeroTaxItemAmount: number) => {
  const shippingCents = Number(invoice.shippingFeeCents);
  const c = invoice.invoiceCurrencySnapshot!;

  if (shippingCents <= 0 && zeroTaxItemAmount <= 0 && calc.surchargeTotal <= 0) return '';

  const shippingAmount = shippingCents / c.currencySubunit;
  const surchargeAmount = calc.surchargeTotal / c.currencySubunit;
  const zeroTaxAmount = zeroTaxItemAmount / c.currencySubunit;

  return `
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${xmlEscape(c.currencyCode)}">${decimals2(shippingAmount + zeroTaxAmount + surchargeAmount)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${xmlEscape(c.currencyCode)}">0.00</cbc:TaxAmount>
      <cac:TaxCategory>
        <cbc:ID>Z</cbc:ID>
        <cbc:Percent>0.00</cbc:Percent>
        <cac:TaxScheme>
          <cbc:ID>${xmlEscape(invoice.taxName || 'VAT')}</cbc:ID>
        </cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  `;
};

const getXMLTaxTotal = (invoice: InvoiceRow, calc: CalculatedInvoice) => {
  const c = invoice.invoiceCurrencySnapshot!;
  const vatGroups = [...calc.vatGroups];
  const totalTax = calc.taxTotal / c.currencySubunit;
  const positiveTaxGroups = vatGroups.filter(g => g.rate > 0);
  const zeroTaxGroup = vatGroups.find(g => g.rate === 0);
  const zeroTaxAmount = zeroTaxGroup ? zeroTaxGroup.taxable : 0;
  const shippingSubtotalXML = getXMLShippingTaxTotal(invoice, calc, zeroTaxAmount);

  let runningSum = 0;
  const taxableGroupsXML = vatGroups
    .filter(g => g.rate > 0)
    .map((g, idx) => {
      const taxable = g.taxable / c.currencySubunit;
      let tax: number = 0;

      if (idx === positiveTaxGroups.length - 1) {
        tax = totalTax - runningSum;
      } else {
        tax = (taxable * g.rate) / 100;
        tax = Math.round(tax * 100) / 100;
        runningSum += tax;
      }

      const finalTax = calc.taxTotal < 0 ? -tax : tax;

      return `
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${xmlEscape(c.currencyCode)}">${decimals2(taxable)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${xmlEscape(c.currencyCode)}">${decimals2(finalTax)}</cbc:TaxAmount>
        <cac:TaxCategory>
          <cbc:ID>${g.rate > 0 ? 'S' : 'Z'}</cbc:ID> 
          <cbc:Percent>${decimals2(g.rate)}</cbc:Percent>
          <cac:TaxScheme>
            <cbc:ID>${xmlEscape(invoice.taxName || 'VAT')}</cbc:ID>
          </cac:TaxScheme>
        </cac:TaxCategory>
      </cac:TaxSubtotal>
      `;
    })
    .join('');

  return `
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${xmlEscape(c.currencyCode)}">${decimals2(totalTax)}</cbc:TaxAmount>
      ${taxableGroupsXML}
      ${shippingSubtotalXML}
    </cac:TaxTotal>
  `;
};

const getXMLLegalMonetaryTotal = (invoice: InvoiceRow, calc: CalculatedInvoice) => {
  const c = invoice.invoiceCurrencySnapshot!;
  const toUnit = (cents: number) => cents / c.currencySubunit;

  const paidCents = getTotalAmountPaidCents(invoice.invoicePayments);
  // Round each amount once, the way the lines, allowances and TaxTotal do,
  // and build the document totals from those rounded amounts so they add up
  // (EN 16931 BR-CO-10/11/13/15/16).
  const round = (cents: number) => Number(decimals2(toUnit(cents)));
  const lineExtension = round(calc.subtotalNet + calc.discountTotal);
  // same rounding as the AllowanceCharge amounts in getXMLDiscount
  const allowance = Math.round(calc.discountTotal) / c.currencySubunit;
  // sum of the rounded charge amounts in getAllowances (BR-CO-12)
  const charges = Number(decimals2(round(calc.shippingTotal) + round(calc.surchargeTotal)));
  const taxExclusive = Number(decimals2(lineExtension - allowance + charges));
  const taxInclusive = Number(decimals2(taxExclusive + round(calc.taxTotal)));
  const prepaid = round(paidCents);
  return `
    <cac:LegalMonetaryTotal>
      ${amountTag('LineExtensionAmount', lineExtension, c.currencyCode)}
      ${amountTag('TaxExclusiveAmount', taxExclusive, c.currencyCode)}
      ${amountTag('TaxInclusiveAmount', taxInclusive, c.currencyCode)}
      ${calc.discountTotal > 0 ? amountTag('AllowanceTotalAmount', allowance, c.currencyCode) : ''}
      ${calc.shippingTotal > 0 || calc.surchargeTotal > 0 ? amountTag('ChargeTotalAmount', charges, c.currencyCode) : ''}
      ${paidCents > 0 ? amountTag('PrepaidAmount', prepaid, c.currencyCode) : ''}
      ${amountTag('PayableAmount', Number(decimals2(taxInclusive - prepaid)), c.currencyCode)}
    </cac:LegalMonetaryTotal>
  `;
};

const getXMLLines = (invoice: InvoiceRow, calc: CalculatedInvoice) => {
  const c = invoice.invoiceCurrencySnapshot!;
  const lines = calc.lines.map((l, idx) => {
    const quantity = Number(invoice.invoiceItems[idx].quantity);
    const lineAmount = Number(decimals2((l.lineAmount + l.discountAmount) / c.currencySubunit));
    const itemDiscount = Number(decimals2(l.itemDiscountAmount / c.currencySubunit));
    // the line amount is quantity times price minus the item's own discount (PEPPOL-EN16931-R120)
    const price = Number(decimals2(lineAmount + itemDiscount)) / quantity;
    return { ...l, quantity, lineAmount, itemDiscount, price };
  });

  return lines
    .map(
      (l, idx) => `
        <cac:InvoiceLine>
          <cbc:ID>${idx + 1}</cbc:ID>
          <cbc:InvoicedQuantity unitCode="EA">${decimals4(l.quantity)}</cbc:InvoicedQuantity>
          <cbc:LineExtensionAmount currencyID="${xmlEscape(c.currencyCode)}">${decimals2(l.lineAmount)}</cbc:LineExtensionAmount>
          ${
            l.itemDiscount > 0
              ? `<cac:AllowanceCharge>
            <cbc:ChargeIndicator>false</cbc:ChargeIndicator>
            <cbc:AllowanceChargeReason>Discount</cbc:AllowanceChargeReason>
            <cbc:Amount currencyID="${xmlEscape(c.currencyCode)}">${decimals2(l.itemDiscount)}</cbc:Amount>
          </cac:AllowanceCharge>`
              : ''
          }
          <cac:Item>
            <cbc:Name>${xmlEscape(invoice.invoiceItems[idx].invoiceItemSnapshot!.itemName)}</cbc:Name>
            ${
              invoice.invoiceItems[idx].invoiceItemSnapshot!.itemDescription?.trim()
                ? `<cbc:Description>${xmlEscape(invoice.invoiceItems[idx].invoiceItemSnapshot!.itemDescription!.trim())}</cbc:Description>`
                : ''
            }
            <cac:ClassifiedTaxCategory>
              <cbc:ID>${l.taxCategoryId}</cbc:ID>
              <cbc:Percent>${decimals2(l.taxRate)}</cbc:Percent>
              <cac:TaxScheme><cbc:ID>${xmlEscape(invoice.taxName || 'VAT')}</cbc:ID></cac:TaxScheme>
            </cac:ClassifiedTaxCategory>
          </cac:Item>
          <cac:Price>
            <cbc:PriceAmount currencyID="${xmlEscape(c.currencyCode)}">${decimals4(l.price)}</cbc:PriceAmount>
          </cac:Price>
        </cac:InvoiceLine>
        `
    )
    .join('');
};

const validateUBLPeppol = (invoice: InvoiceRow) => {
  if (!invoice.invoiceCurrencySnapshot || !invoice.invoiceBusinessSnapshot || !invoice.invoiceClientSnapshot)
    throw new Error('error.peppolNotSupported');
  if (
    !invoice.invoiceBusinessSnapshot.businessPeppolEndpointId ||
    !invoice.invoiceBusinessSnapshot.businessPeppolEndpointSchemeId
  )
    throw new Error('error.peppolBusinessSchema');
  if (
    !invoice.invoiceClientSnapshot.clientPeppolEndpointId ||
    !invoice.invoiceClientSnapshot.clientPeppolEndpointSchemeId
  )
    throw new Error('error.peppolClientSchema');
  if (!invoice.invoiceClientSnapshot.clientBuyerReference?.trim() && !invoice.orderNumber?.trim())
    throw new Error('error.peppolClientReference');
  if (!invoice.invoiceClientSnapshot.clientCountryCode) throw new Error('error.peppolClientCC');
  if (!invoice.invoiceBusinessSnapshot.businessCountryCode) throw new Error('error.peppolBusinessCC');
  if (!invoice.dueDate) throw new Error('error.peppolDueDate');
  if (!invoice.invoiceBusinessSnapshot.businessCode && !invoice.invoiceBusinessSnapshot.businessVatCode)
    throw new Error('error.peppolBusinessVATCode');
};

const validateXRechung = (invoice: InvoiceRow) => {
  if (!invoice.invoiceCurrencySnapshot || !invoice.invoiceBusinessSnapshot || !invoice.invoiceClientSnapshot)
    throw new Error('error.xrechnungNotSupported');
  if (
    !invoice.invoiceBusinessSnapshot.businessPeppolEndpointId ||
    !invoice.invoiceBusinessSnapshot.businessPeppolEndpointSchemeId
  )
    throw new Error('error.xrechnungBusinessSchema');
  if (
    !invoice.invoiceClientSnapshot.clientPeppolEndpointId ||
    !invoice.invoiceClientSnapshot.clientPeppolEndpointSchemeId
  )
    throw new Error('error.xrechnungClientSchema');
  if (!invoice.invoiceClientSnapshot.clientBuyerReference?.trim()) throw new Error('error.xrechnungClientReference');
  if (!invoice.invoiceClientSnapshot.clientCountryCode) throw new Error('error.xrechnungClientCC');
  if (!invoice.invoiceBusinessSnapshot.businessCountryCode) throw new Error('error.xrechnungBusinessCC');
  if (!invoice.dueDate) throw new Error('error.xrechnungDueDate');
  if (!invoice.invoiceBusinessSnapshot.businessCode && !invoice.invoiceBusinessSnapshot.businessVatCode)
    throw new Error('error.xrechnungBusinessVATCode');
  if (!invoice.invoiceBusinessSnapshot.businessEmail) throw new Error('error.xrechnungBusinessEmail');
  if (!invoice.invoiceBusinessSnapshot.businessPhone) throw new Error('error.xrechnungBusinessPhone');
  if (!invoice.invoiceClientSnapshot.clientAddress) throw new Error('error.xrechnungClientAddress');
};

export const generateUBLInvoiceXML = (invoice: InvoiceRow, einvoice: EInvoice.ubl21 | EInvoice.xrechnung): string => {
  if (einvoice === EInvoice.ubl21) {
    validateUBLPeppol(invoice);
  } else {
    validateXRechung(invoice);
  }

  const calc = calculateInvoiceTotals(invoice);
  const raw = `<?xml version="1.0" encoding="UTF-8"?>
      <Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
        xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
        xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
        <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
        ${getXMLHeader(invoice, einvoice)}
        ${getXMLSupplier(invoice, einvoice)}
        ${getXMLBuyer(invoice)}
        ${einvoice === EInvoice.xrechnung ? getXMLDelivery(invoice) : ''}
        ${getXMLPaymentMeans(invoice)}
        ${getAllowances(invoice, calc)}
        ${getXMLTaxTotal(invoice, calc)}
        ${getXMLLegalMonetaryTotal(invoice, calc)}
        ${getXMLLines(invoice, calc)}
        </Invoice>`;

  return formatXml(raw);
};
