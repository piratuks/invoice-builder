import { describe, it, expect } from 'vitest';
import { DiscountType, EInvoice, InvoiceItemTaxType, InvoiceTaxType } from '@invoice-builder/contracts';

import type { InvoiceRow } from '../../../types/invoice';
import { generateUBLInvoiceXML } from '../ubl21';

const baseInvoice = (overrides: Partial<InvoiceRow> = {}): InvoiceRow =>
  ({
    invoiceNumber: 'INV-001',
    issuedAt: '2024-01-15',
    dueDate: '2024-02-15',
    taxRate: 0,
    taxName: 'VAT',
    shippingFeeCents: '500',
    discountType: DiscountType.percentage,
    discountPercent: 10,
    discountAmountCents: '0',
    surchargeType: DiscountType.fixed,
    surchargeAmountCents: '200',
    surchargePercent: 0,
    thanksNotes: 'Thanks',
    customerNotes: 'Customer note',
    termsConditionNotes: 'Terms',
    invoiceCurrencySnapshot: { currencyCode: 'EUR', currencySymbol: '\u20ac', currencySubunit: 100 },
    invoiceBusinessSnapshot: {
      businessName: 'Acme & Co',
      businessAddress: '123 Main St, Berlin, 10115, DE',
      businessCountryCode: 'DE',
      businessPeppolEndpointId: '0088:1234567890',
      businessPeppolEndpointSchemeId: '0088',
      businessVatCode: 'DE123456789',
      businessPhone: '+491234567',
      businessEmail: 'billing@acme.test'
    },
    invoiceClientSnapshot: {
      clientName: 'Client GmbH',
      clientAddress: '456 Client Rd, Munich, 80331, DE',
      clientCountryCode: 'DE',
      clientPeppolEndpointId: '0088:0987654321',
      clientPeppolEndpointSchemeId: '0088',
      clientBuyerReference: 'PO-123',
      clientVatCode: 'DE987654321'
    },
    invoiceBankSnapshot: {
      accountNumber: 'DE89370400440532013000',
      accountHolder: 'Acme & Co',
      swiftCode: 'COBADEFFXXX',
      bankName: 'Commerzbank'
    },
    invoiceItems: [
      {
        itemId: 1,
        quantity: '2',
        taxRate: 19,
        taxType: InvoiceItemTaxType.exclusive,
        invoiceItemSnapshot: { parentInvoiceItemId: 1, itemName: 'Widget', unitPriceCents: '1000', unitName: 'each' }
      },
      {
        itemId: 2,
        quantity: '1',
        taxRate: 7,
        taxType: InvoiceItemTaxType.exclusive,
        invoiceItemSnapshot: { parentInvoiceItemId: 2, itemName: 'Gadget', unitPriceCents: '2000', unitName: 'each' }
      }
    ],
    invoicePayments: [{ amountCents: '500' }],
    ...overrides
  }) as unknown as InvoiceRow;

const amounts = (xml: string, tag: string): string[] =>
  Array.from(xml.matchAll(new RegExp(`<cbc:${tag} currencyID="EUR">([^<]+)<`, 'g')), m => m[1]);

describe('generateUBLInvoiceXML', () => {
  it('includes escaped item descriptions and omits blank descriptions', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        invoiceItems: [
          {
            itemId: 1,
            quantity: '1',
            taxRate: 19,
            taxType: InvoiceItemTaxType.exclusive,
            invoiceItemSnapshot: {
              parentInvoiceItemId: 1,
              itemName: 'Widget',
              itemDescription: 'Design & development',
              unitPriceCents: '1000',
              unitName: 'each'
            }
          },
          {
            itemId: 2,
            quantity: '1',
            taxRate: 7,
            taxType: InvoiceItemTaxType.exclusive,
            invoiceItemSnapshot: {
              parentInvoiceItemId: 2,
              itemName: 'Gadget',
              itemDescription: '   ',
              unitPriceCents: '2000',
              unitName: 'each'
            }
          }
        ]
      }),
      EInvoice.ubl21
    );

    expect(xml).toContain('<cbc:Description>Design &amp; development</cbc:Description>');
    expect(xml.match(/<cbc:Description>/g)).toHaveLength(1);
  });

  it('generates valid UBL 2.1 PEPPOL XML with multiple VAT groups, discount, surcharge and shipping', () => {
    const xml = generateUBLInvoiceXML(baseInvoice(), EInvoice.ubl21);
    expect(xml).toContain('<cbc:UBLVersionID>2.1</cbc:UBLVersionID>');
    expect(xml).toContain('Acme &amp; Co');
    expect(xml).toContain('Client GmbH');
    expect(xml).toContain('<cac:PaymentMeans>');
    expect(xml).toContain('<cac:TaxTotal>');
    expect(xml).toContain('<cac:InvoiceLine>');
    expect(xml).toContain('PrepaidAmount');
  });

  it('generates XRechnung XML including delivery and contact name', () => {
    const xml = generateUBLInvoiceXML(baseInvoice(), EInvoice.xrechnung);
    expect(xml).toContain('xrechnung_3.0');
    expect(xml).toContain('<cac:Delivery>');
  });

  it('omits payment means, discount and shipping sections when not applicable', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        invoiceBankSnapshot: undefined,
        discountType: undefined,
        discountPercent: 0,
        surchargeType: undefined,
        surchargeAmountCents: '0',
        shippingFeeCents: '0',
        invoicePayments: []
      }),
      EInvoice.ubl21
    );
    expect(xml).not.toContain('<cac:PaymentMeans>');
    expect(xml).not.toContain('PrepaidAmount');
  });

  it('builds document totals from the rounded tax amount (BR-CO-15)', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        shippingFeeCents: '0',
        discountPercent: 0,
        surchargeAmountCents: '0',
        invoicePayments: [],
        invoiceItems: [
          {
            itemId: 1,
            quantity: '1',
            taxRate: 19,
            taxType: InvoiceItemTaxType.exclusive,
            invoiceItemSnapshot: {
              parentInvoiceItemId: 1,
              itemName: 'Widget',
              unitPriceCents: '1750',
              unitName: 'each'
            }
          }
        ] as unknown as InvoiceRow['invoiceItems']
      }),
      EInvoice.ubl21
    );
    expect(xml).toContain('<cbc:TaxAmount currencyID="EUR">3.33</cbc:TaxAmount>');
    expect(xml).toContain('<cbc:TaxInclusiveAmount currencyID="EUR">20.83</cbc:TaxInclusiveAmount>');
    expect(xml).toContain('<cbc:PayableAmount currencyID="EUR">20.83</cbc:PayableAmount>');
  });

  it('emits the discount in the invoice currency unit (BR-CO-11)', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        invoiceCurrencySnapshot: { currencyCode: 'JPY', currencySymbol: '\u00a5', currencySubunit: 1 },
        discountType: DiscountType.fixed,
        discountAmountCents: '175',
        surchargeAmountCents: '0',
        shippingFeeCents: '0',
        invoicePayments: [],
        invoiceItems: [
          {
            itemId: 1,
            quantity: '1',
            taxRate: 19,
            taxType: InvoiceItemTaxType.exclusive,
            invoiceItemSnapshot: {
              parentInvoiceItemId: 1,
              itemName: 'Widget',
              unitPriceCents: '2000',
              unitName: 'each'
            }
          }
        ] as unknown as InvoiceRow['invoiceItems']
      }),
      EInvoice.ubl21
    );
    expect(xml).toContain('<cbc:Amount currencyID="JPY">175.00</cbc:Amount>');
    expect(xml).toContain('<cbc:AllowanceTotalAmount currencyID="JPY">175.00</cbc:AllowanceTotalAmount>');
  });

  it('rounds the surcharge charge the same as ChargeTotalAmount (BR-CO-12)', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        discountPercent: 0,
        surchargeType: DiscountType.percentage,
        surchargePercent: 9.99,
        shippingFeeCents: '0',
        invoicePayments: []
      }),
      EInvoice.ubl21
    );
    expect(xml).toContain('<cbc:Amount currencyID="EUR">4.00</cbc:Amount>');
    expect(xml).toContain('<cbc:ChargeTotalAmount currencyID="EUR">4.00</cbc:ChargeTotalAmount>');
  });

  it('supports a single VAT group and a fixed discount', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        discountType: DiscountType.fixed,
        discountAmountCents: '300',
        invoiceItems: [
          {
            itemId: 1,
            quantity: '2',
            taxRate: 19,
            taxType: InvoiceItemTaxType.exclusive,
            invoiceItemSnapshot: {
              parentInvoiceItemId: 1,
              itemName: 'Widget',
              unitPriceCents: '1000',
              unitName: 'each'
            }
          }
        ] as unknown as InvoiceRow['invoiceItems']
      }),
      EInvoice.ubl21
    );
    expect(xml).toContain('AllowanceChargeReason>Discount');
  });

  it('supports invoice-level inclusive and deducted tax types', () => {
    const inclusive = generateUBLInvoiceXML(
      baseInvoice({ taxType: InvoiceTaxType.inclusive, taxRate: 10 }),
      EInvoice.ubl21
    );
    expect(inclusive).toContain('<cac:TaxTotal>');

    const deducted = generateUBLInvoiceXML(
      baseInvoice({ taxType: InvoiceTaxType.deducted, taxRate: 10 }),
      EInvoice.ubl21
    );
    expect(deducted).toContain('<cac:TaxTotal>');
  });

  it.each([
    {
      name: 'a fixed discount that does not split evenly',
      items: [
        { quantity: '1', price: '5000' },
        { quantity: '1', price: '5000' }
      ],
      discount: { discountType: DiscountType.fixed, discountAmountCents: '555' },
      prices: ['50.0000', '50.0000'],
      payable: '112.40'
    },
    {
      name: 'a fixed discount over three lines',
      items: [
        { quantity: '1', price: '1000' },
        { quantity: '1', price: '1000' },
        { quantity: '1', price: '1000' }
      ],
      discount: { discountType: DiscountType.fixed, discountAmountCents: '1000' },
      prices: ['10.0000', '10.0000', '10.0000'],
      payable: '23.80'
    },
    {
      name: 'a percentage discount',
      items: [
        { quantity: '1', price: '1005' },
        { quantity: '1', price: '1005' }
      ],
      discount: { discountType: DiscountType.percentage, discountPercent: 10 },
      prices: ['10.0500', '10.0500'],
      payable: '21.53'
    }
  ])('keeps line prices and totals with $name', ({ items, discount, prices, payable }) => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        ...discount,
        shippingFeeCents: '0',
        surchargeAmountCents: '0',
        invoicePayments: [],
        invoiceItems: items.map((line, idx) => ({
          itemId: idx + 1,
          quantity: line.quantity,
          taxRate: 19,
          taxType: InvoiceItemTaxType.exclusive,
          invoiceItemSnapshot: {
            parentInvoiceItemId: idx + 1,
            itemName: 'Widget',
            unitPriceCents: line.price,
            unitName: 'each'
          }
        })) as unknown as InvoiceRow['invoiceItems']
      }),
      EInvoice.ubl21
    );
    expect(amounts(xml, 'PriceAmount')).toEqual(prices);
    expect(amounts(xml, 'PayableAmount')).toEqual([payable]);
  });

  it('keeps each VAT rate taxable amount equal to its lines minus its discount (BR-S-08)', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        discountType: DiscountType.fixed,
        discountAmountCents: '555',
        shippingFeeCents: '0',
        surchargeAmountCents: '0',
        invoicePayments: [],
        invoiceItems: [
          {
            itemId: 1,
            quantity: '1',
            taxRate: 19,
            taxType: InvoiceItemTaxType.exclusive,
            invoiceItemSnapshot: {
              parentInvoiceItemId: 1,
              itemName: 'Widget',
              unitPriceCents: '1000',
              unitName: 'each'
            }
          },
          {
            itemId: 2,
            quantity: '1',
            taxRate: 7,
            taxType: InvoiceItemTaxType.exclusive,
            invoiceItemSnapshot: {
              parentInvoiceItemId: 2,
              itemName: 'Gadget',
              unitPriceCents: '1000',
              unitName: 'each'
            }
          }
        ] as unknown as InvoiceRow['invoiceItems']
      }),
      EInvoice.ubl21
    );
    expect(amounts(xml, 'LineExtensionAmount')).toEqual(['20.00', '10.00', '10.00']);
    // allowances: 7 %, 19 %
    expect(amounts(xml, 'Amount')).toEqual(['2.77', '2.78']);
    // tax subtotals: 19 %, 7 %
    expect(amounts(xml, 'TaxableAmount')).toEqual(['7.22', '7.23']);
  });

  it('keeps line prices equal with tax-inclusive lines and a discount', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        discountType: DiscountType.fixed,
        discountAmountCents: '100',
        shippingFeeCents: '0',
        surchargeAmountCents: '0',
        invoicePayments: [],
        invoiceItems: [1, 2].map(idx => ({
          itemId: idx,
          quantity: '1',
          taxRate: 19,
          taxType: InvoiceItemTaxType.inclusive,
          invoiceItemSnapshot: {
            parentInvoiceItemId: idx,
            itemName: 'Widget',
            unitPriceCents: '1000',
            unitName: 'each'
          }
        })) as unknown as InvoiceRow['invoiceItems']
      }),
      EInvoice.ubl21
    );
    expect(amounts(xml, 'LineExtensionAmount')).toEqual(['16.96', '8.48', '8.48']);
    expect(amounts(xml, 'PriceAmount')).toEqual(['8.4800', '8.4800']);
  });

  describe('with discounts on single items', () => {
    const discounted = (
      quantity: string,
      unitPriceCents: string,
      overrides: Partial<InvoiceRow['invoiceItems'][number]>
    ) => ({
      itemId: 1,
      quantity,
      taxRate: 20,
      taxType: InvoiceItemTaxType.exclusive,
      invoiceItemSnapshot: { parentInvoiceItemId: 1, itemName: 'Widget', unitPriceCents, unitName: 'each' },
      ...overrides
    });
    const plain = { shippingFeeCents: '0', surchargeAmountCents: '0', invoicePayments: [] };
    const lineAllowances = (xml: string) =>
      Array.from(xml.matchAll(/<cac:InvoiceLine>[\s\S]*?<\/cac:InvoiceLine>/g), m => amounts(m[0], 'Amount'));

    it('writes them as line allowances, apart from the invoice discount', () => {
      const xml = generateUBLInvoiceXML(
        baseInvoice({
          ...plain,
          invoiceItems: [
            discounted('2', '10000', { discountType: DiscountType.percentage, discountPercent: 10 }),
            discounted('1', '5000', { discountType: DiscountType.fixed, discountAmountCents: '500' }),
            discounted('1', '0', {})
          ]
        }),
        EInvoice.ubl21
      );

      expect(lineAllowances(xml)).toEqual([['20.00'], ['5.00'], []]);
      expect(amounts(xml, 'PriceAmount')).toEqual(['100.0000', '50.0000', '0.0000']);
      expect(amounts(xml, 'LineExtensionAmount')).toEqual(['225.00', '180.00', '45.00', '0.00']);
      expect(amounts(xml, 'AllowanceTotalAmount')).toEqual(['22.50']);
      expect(amounts(xml, 'TaxExclusiveAmount')).toEqual(['202.50']);
      expect(amounts(xml, 'PayableAmount')).toEqual(['243.00']);
      // the line allowance comes after the line amount and before the item (UBL order)
      expect(xml).toMatch(/LineExtensionAmount>\s*<cac:AllowanceCharge>[\s\S]*?<\/cac:AllowanceCharge>\s*<cac:Item>/);
    });

    it('writes them without tax when prices include it', () => {
      const xml = generateUBLInvoiceXML(
        baseInvoice({
          ...plain,
          discountPercent: 0,
          invoiceItems: [
            discounted('1', '12000', {
              taxType: InvoiceItemTaxType.inclusive,
              discountType: DiscountType.percentage,
              discountPercent: 10
            })
          ]
        }),
        EInvoice.ubl21
      );

      expect(lineAllowances(xml)).toEqual([['10.00']]);
      expect(amounts(xml, 'PriceAmount')).toEqual(['100.0000']);
      expect(amounts(xml, 'LineExtensionAmount')).toEqual(['90.00', '90.00']);
      expect(amounts(xml, 'PayableAmount')).toEqual(['108.00']);
    });
  });

  it('writes a 3-decimal quantity so quantity times price matches the line amount (PEPPOL-EN16931-R120)', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        discountPercent: 0,
        shippingFeeCents: '0',
        surchargeAmountCents: '0',
        invoicePayments: [],
        invoiceItems: [
          {
            itemId: 1,
            quantity: '0.333',
            taxRate: 19,
            taxType: InvoiceItemTaxType.exclusive,
            invoiceItemSnapshot: {
              parentInvoiceItemId: 1,
              itemName: 'Consulting',
              unitPriceCents: '15000',
              unitName: 'h'
            }
          }
        ] as unknown as InvoiceRow['invoiceItems']
      }),
      EInvoice.ubl21
    );
    const quantity = Number(/<cbc:InvoicedQuantity unitCode="EA">([^<]+)</.exec(xml)![1]);
    const invoiceLine = /<cac:InvoiceLine>[\s\S]*?<\/cac:InvoiceLine>/.exec(xml)![0];
    const [line] = amounts(invoiceLine, 'LineExtensionAmount');
    const [price] = amounts(invoiceLine, 'PriceAmount');
    expect(quantity).toBe(0.333);
    expect(Math.abs(quantity * Number(price) - Number(line))).toBeLessThanOrEqual(0.02);
  });

  it('omits FinancialInstitutionBranch when the bank has no SWIFT code (PEPPOL-EN16931-R008)', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        invoiceBankSnapshot: {
          accountNumber: 'DE89370400440532013000',
          accountHolder: 'Acme & Co',
          swiftCode: '',
          bankName: 'Commerzbank'
        } as InvoiceRow['invoiceBankSnapshot']
      }),
      EInvoice.ubl21
    );
    expect(xml).toContain('<cbc:ID>DE89370400440532013000</cbc:ID>');
    expect(xml).not.toContain('FinancialInstitutionBranch');
  });

  it('keeps the allowance when the lines add up to zero', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        discountType: DiscountType.fixed,
        discountAmountCents: '500',
        shippingFeeCents: '0',
        surchargeAmountCents: '0',
        invoicePayments: [],
        invoiceItems: [
          {
            itemId: 1,
            quantity: '1',
            taxRate: 19,
            taxType: InvoiceItemTaxType.exclusive,
            invoiceItemSnapshot: { parentInvoiceItemId: 1, itemName: 'Widget', unitPriceCents: '0', unitName: 'each' }
          }
        ] as unknown as InvoiceRow['invoiceItems']
      }),
      EInvoice.ubl21
    );
    expect(amounts(xml, 'Amount')).toEqual(['5.00']);
    expect(amounts(xml, 'AllowanceTotalAmount')).toEqual(['5.00']);
  });

  it('throws when required PEPPOL fields are missing', () => {
    expect(() => generateUBLInvoiceXML(baseInvoice({ dueDate: undefined }), EInvoice.ubl21)).toThrow(
      'error.peppolDueDate'
    );
    expect(() =>
      generateUBLInvoiceXML(baseInvoice({ invoiceBusinessSnapshot: { businessName: 'Acme' } as never }), EInvoice.ubl21)
    ).toThrow('error.peppolBusinessSchema');
    expect(() => generateUBLInvoiceXML(baseInvoice({ invoiceClientSnapshot: undefined }), EInvoice.ubl21)).toThrow(
      'error.peppolNotSupported'
    );
  });

  it('throws when required XRechnung fields are missing', () => {
    expect(() =>
      generateUBLInvoiceXML(
        baseInvoice({
          invoiceBusinessSnapshot: {
            ...baseInvoice().invoiceBusinessSnapshot,
            businessEmail: undefined
          } as unknown as InvoiceRow['invoiceBusinessSnapshot']
        }),
        EInvoice.xrechnung
      )
    ).toThrow('error.xrechnungBusinessEmail');
    expect(() =>
      generateUBLInvoiceXML(
        baseInvoice({
          invoiceClientSnapshot: {
            ...baseInvoice().invoiceClientSnapshot,
            clientAddress: undefined
          } as unknown as InvoiceRow['invoiceClientSnapshot']
        }),
        EInvoice.xrechnung
      )
    ).toThrow('error.xrechnungClientAddress');
  });

  it.each([
    ['currency snapshot', { invoiceCurrencySnapshot: undefined }, 'error.peppolNotSupported'],
    ['business snapshot', { invoiceBusinessSnapshot: undefined }, 'error.peppolNotSupported'],
    [
      'business endpoint',
      {
        invoiceBusinessSnapshot: {
          ...baseInvoice().invoiceBusinessSnapshot,
          businessPeppolEndpointId: undefined
        }
      },
      'error.peppolBusinessSchema'
    ],
    [
      'business endpoint scheme',
      {
        invoiceBusinessSnapshot: {
          ...baseInvoice().invoiceBusinessSnapshot,
          businessPeppolEndpointSchemeId: undefined
        }
      },
      'error.peppolBusinessSchema'
    ],
    [
      'client endpoint',
      { invoiceClientSnapshot: { ...baseInvoice().invoiceClientSnapshot, clientPeppolEndpointId: undefined } },
      'error.peppolClientSchema'
    ],
    [
      'client endpoint scheme',
      { invoiceClientSnapshot: { ...baseInvoice().invoiceClientSnapshot, clientPeppolEndpointSchemeId: undefined } },
      'error.peppolClientSchema'
    ],
    [
      'buyer reference',
      { invoiceClientSnapshot: { ...baseInvoice().invoiceClientSnapshot, clientBuyerReference: undefined } },
      'error.peppolClientReference'
    ],
    [
      'client country',
      { invoiceClientSnapshot: { ...baseInvoice().invoiceClientSnapshot, clientCountryCode: undefined } },
      'error.peppolClientCC'
    ],
    [
      'business country',
      { invoiceBusinessSnapshot: { ...baseInvoice().invoiceBusinessSnapshot, businessCountryCode: undefined } },
      'error.peppolBusinessCC'
    ],
    [
      'business registration',
      {
        invoiceBusinessSnapshot: {
          ...baseInvoice().invoiceBusinessSnapshot,
          businessCode: undefined,
          businessVatCode: undefined
        }
      },
      'error.peppolBusinessVATCode'
    ]
  ])('rejects PEPPOL invoices missing %s', (_label, overrides, error) => {
    expect(() => generateUBLInvoiceXML(baseInvoice(overrides as Partial<InvoiceRow>), EInvoice.ubl21)).toThrow(error);
  });

  it.each([
    ['currency snapshot', { invoiceCurrencySnapshot: undefined }, 'error.xrechnungNotSupported'],
    ['business snapshot', { invoiceBusinessSnapshot: undefined }, 'error.xrechnungNotSupported'],
    ['client snapshot', { invoiceClientSnapshot: undefined }, 'error.xrechnungNotSupported'],
    [
      'business endpoint',
      { invoiceBusinessSnapshot: { ...baseInvoice().invoiceBusinessSnapshot, businessPeppolEndpointId: undefined } },
      'error.xrechnungBusinessSchema'
    ],
    [
      'client endpoint',
      { invoiceClientSnapshot: { ...baseInvoice().invoiceClientSnapshot, clientPeppolEndpointId: undefined } },
      'error.xrechnungClientSchema'
    ],
    [
      'buyer reference',
      { invoiceClientSnapshot: { ...baseInvoice().invoiceClientSnapshot, clientBuyerReference: undefined } },
      'error.xrechnungClientReference'
    ],
    [
      'client country',
      { invoiceClientSnapshot: { ...baseInvoice().invoiceClientSnapshot, clientCountryCode: undefined } },
      'error.xrechnungClientCC'
    ],
    [
      'business country',
      { invoiceBusinessSnapshot: { ...baseInvoice().invoiceBusinessSnapshot, businessCountryCode: undefined } },
      'error.xrechnungBusinessCC'
    ],
    ['due date', { dueDate: undefined }, 'error.xrechnungDueDate'],
    [
      'business registration',
      {
        invoiceBusinessSnapshot: {
          ...baseInvoice().invoiceBusinessSnapshot,
          businessCode: undefined,
          businessVatCode: undefined
        }
      },
      'error.xrechnungBusinessVATCode'
    ],
    [
      'business phone',
      { invoiceBusinessSnapshot: { ...baseInvoice().invoiceBusinessSnapshot, businessPhone: undefined } },
      'error.xrechnungBusinessPhone'
    ]
  ])('rejects XRechnung invoices missing %s', (_label, overrides, error) => {
    expect(() => generateUBLInvoiceXML(baseInvoice(overrides as Partial<InvoiceRow>), EInvoice.xrechnung)).toThrow(
      error
    );
  });

  it('uses country and registration fallbacks while omitting optional contact and address elements', () => {
    const invoice = baseInvoice({
      issuedAt: undefined,
      thanksNotes: undefined,
      customerNotes: undefined,
      termsConditionNotes: undefined,
      taxName: undefined,
      shippingFeeCents: '0',
      surchargeAmountCents: '0',
      discountPercent: 0,
      invoiceBusinessSnapshot: {
        ...baseInvoice().invoiceBusinessSnapshot,
        businessAddress: undefined,
        businessVatCode: undefined,
        businessCode: 'REG-1',
        businessPhone: undefined,
        businessEmail: undefined
      } as InvoiceRow['invoiceBusinessSnapshot'],
      invoiceClientSnapshot: {
        ...baseInvoice().invoiceClientSnapshot,
        clientAddress: undefined,
        clientVatCode: undefined,
        clientPhone: undefined,
        clientEmail: undefined
      } as InvoiceRow['invoiceClientSnapshot'],
      invoiceBankSnapshot: { parentInvoiceId: 1, name: 'Empty bank' },
      invoiceItems: [
        {
          itemId: 1,
          quantity: '1',
          taxRate: 0,
          taxType: undefined,
          invoiceItemSnapshot: {
            parentInvoiceItemId: 1,
            itemName: 'Free item',
            unitPriceCents: '0',
            unitName: 'each'
          }
        }
      ] as unknown as InvoiceRow['invoiceItems'],
      invoicePayments: []
    });

    const xml = generateUBLInvoiceXML(invoice, EInvoice.ubl21);
    expect(xml).toContain('<cbc:CompanyID>REG-1</cbc:CompanyID>');
    expect(xml).not.toContain('<cac:Contact>');
    expect(xml).not.toContain('<cbc:StreetName>');
    expect(xml).not.toContain('<cbc:Note>');
  });

  it.each([EInvoice.ubl21, EInvoice.xrechnung])(
    'emits XML-escaped OrderReference (BT-13) between BuyerReference and AccountingSupplierParty for %s',
    profile => {
      const xml = generateUBLInvoiceXML(
        baseInvoice({
          orderNumber: '  PO-2026 & <42>  ',
          invoiceClientSnapshot: {
            ...baseInvoice().invoiceClientSnapshot,
            clientBuyerReference: 'DEPT & 01'
          } as InvoiceRow['invoiceClientSnapshot']
        }),
        profile
      );

      expect(xml).toContain('<cbc:BuyerReference>DEPT &amp; 01</cbc:BuyerReference>');
      expect(xml).toMatch(/<cac:OrderReference>\s*<cbc:ID>PO-2026 &amp; &lt;42&gt;<\/cbc:ID>\s*<\/cac:OrderReference>/);
      const buyerRefIdx = xml.indexOf('<cbc:BuyerReference>');
      const orderRefIdx = xml.indexOf('<cac:OrderReference>');
      const supplierIdx = xml.indexOf('<cac:AccountingSupplierParty>');
      expect(buyerRefIdx).toBeGreaterThan(-1);
      expect(orderRefIdx).toBeGreaterThan(buyerRefIdx);
      expect(supplierIdx).toBeGreaterThan(orderRefIdx);
    }
  );

  it.each([undefined, '', '   '])('omits OrderReference when orderNumber is %j', orderNumber => {
    const xml = generateUBLInvoiceXML(baseInvoice({ orderNumber }), EInvoice.ubl21);
    expect(xml).not.toContain('<cac:OrderReference>');
  });

  it('allows PEPPOL UBL export when orderNumber is provided without clientBuyerReference (PEPPOL-EN16931-R003)', () => {
    const xml = generateUBLInvoiceXML(
      baseInvoice({
        orderNumber: 'PO-ONLY-99',
        invoiceClientSnapshot: {
          ...baseInvoice().invoiceClientSnapshot,
          clientBuyerReference: undefined
        } as InvoiceRow['invoiceClientSnapshot']
      }),
      EInvoice.ubl21
    );

    expect(xml).not.toContain('<cbc:BuyerReference>');
    expect(xml).toMatch(/<cac:OrderReference>\s*<cbc:ID>PO-ONLY-99<\/cbc:ID>\s*<\/cac:OrderReference>/);
    expect(xml.indexOf('<cac:OrderReference>')).toBeLessThan(xml.indexOf('<cac:AccountingSupplierParty>'));
  });

  it('rejects PEPPOL UBL export when both clientBuyerReference and orderNumber are missing or blank', () => {
    expect(() =>
      generateUBLInvoiceXML(
        baseInvoice({
          orderNumber: '   ',
          invoiceClientSnapshot: {
            ...baseInvoice().invoiceClientSnapshot,
            clientBuyerReference: '  '
          } as InvoiceRow['invoiceClientSnapshot']
        }),
        EInvoice.ubl21
      )
    ).toThrow('error.peppolClientReference');
  });

  it('still rejects XRechnung export when clientBuyerReference is missing even if orderNumber is provided', () => {
    expect(() =>
      generateUBLInvoiceXML(
        baseInvoice({
          orderNumber: 'PO-999',
          invoiceClientSnapshot: {
            ...baseInvoice().invoiceClientSnapshot,
            clientBuyerReference: undefined
          } as InvoiceRow['invoiceClientSnapshot']
        }),
        EInvoice.xrechnung
      )
    ).toThrow('error.xrechnungClientReference');
  });
});
