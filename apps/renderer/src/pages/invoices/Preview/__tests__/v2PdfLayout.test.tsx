import type { InvoiceFromData } from '../../../../shared/types/formData';
// @vitest-environment node
// jsdom's typed-array globals don't share a realm with Node's `fs`/Buffer, which
// intermittently breaks pdfkit's `instanceof Uint8Array` check when embedding real
// image files (see the "keeps fixed visual assets..." test). Run this file in the
// plain Node environment since it doesn't need DOM APIs.
import type { LayoutSchemaAny, LayoutSchemaV2, Settings } from '@invoice-builder/contracts';
import {
  AmountFormat,
  DateFormat,
  FontFamily,
  InvoiceStatus,
  InvoiceType,
  PageFormat,
  parseLayoutSchema,
  SizeType
} from '@invoice-builder/contracts';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PDFDocument as PdfLibDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { renderInvoicePdf, type InvoicePdfInput } from '@invoice-builder/pdf/node';

import type { PdfTexts } from '../../../../shared/types/invoice';

import {
  addHeaderBlock,
  addLayoutSection,
  createLayoutBuilderState,
  serializeLayoutBuilderState
} from '../../../../shared/utils/visualBuilderV1';
import {
  addLayoutBuilderV2Node,
  createLayoutBuilderV2State,
  serializeLayoutBuilderV2State
} from '../../../../shared/utils/visualBuilderV2';
import { PDFDocument } from '@invoice-builder/pdf/components';
import { renderPdfDocument } from '@invoice-builder/pdf/render';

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
  pdfINVOICE: 'Invoice',
  pdfQUOTE: 'Quote',
  subTotalLabel: 'Subtotal',
  discountLabel: 'Discount',
  surchargeLabel: 'Surcharge',
  incLabel: 'incl.',
  taxLabel: 'Tax',
  taxExclusivePerItemLabel: 'Tax excl.',
  taxInclusivePerItemLabel: 'Tax incl.',
  shippingFeeLabel: 'Shipping',
  totalLabel: 'Total',
  paidLabel: 'Paid',
  balanceDueLabel: 'Balance due',
  itemLabel: 'Item',
  unitLabel: 'Unit',
  qtyLabel: 'Quantity',
  unitCostLabel: 'Unit cost',
  authorisedSignatoryLabel: 'Authorised by'
};

const settings = {
  amountFormat: AmountFormat.enUS,
  dateFormat: DateFormat.MMddyyyy
} as Settings;

const items = Array.from({ length: 120 }, (_, index) => ({
  itemId: index + 1,
  quantity: '1',
  taxRate: 0,
  invoiceItemSnapshot: {
    parentInvoiceItemId: index + 1,
    itemName: `Long invoice item ${index + 1}`,
    unitPriceCents: '1000',
    unitName: 'each'
  }
}));

const invoice = (layoutSchema: LayoutSchemaAny): InvoiceFromData => ({
  invoiceType: InvoiceType.invoice,
  status: undefined,
  layoutId: 1,
  invoiceLayoutSnapshot: { layoutSchema },
  invoiceItems: items,
  invoiceCurrencySnapshot: { currencyCode: 'USD', currencySymbol: '$', currencySubunit: 2 },
  invoiceCustomization: {
    pageFormat: PageFormat.a4,
    fontFamily: FontFamily.roboto,
    fontSize: SizeType.small,
    showQuantity: true,
    showUnit: true,
    showRowNo: true,
    fieldSortOrders: { no: 1, item: 2, unit: 3, quantity: 4, unitCost: 5, total: 6 }
  }
});

const renderPdfBytes = async (
  layoutSchema: LayoutSchemaAny,
  invoiceOverrides: Partial<InvoiceFromData> = {},
  assets: Partial<
    Pick<
      InvoicePdfInput,
      'logoUrl' | 'qrCodeUrl' | 'signatureUrl' | 'watermarkUrl' | 'watermarkPaidUrl' | 'attachmentUrls'
    >
  > = {}
) =>
  renderInvoicePdf({
    invoiceForm: { ...invoice(layoutSchema), ...invoiceOverrides },
    storeSettings: settings,
    attachmentUrls: [],
    pdfTexts,
    layoutRequired: 'Layout required',
    ...assets
  });

const renderPdf = async (layoutSchema: LayoutSchemaAny, invoiceOverrides: Partial<InvoiceFromData> = {}) => {
  return PdfLibDocument.load(await renderPdfBytes(layoutSchema, invoiceOverrides));
};

const pageContent = (document: PdfLibDocument, pageIndex: number) => {
  const pageNode = (document.getPage(pageIndex) as unknown as { node: { Contents: () => unknown } }).node;
  const contents = pageNode.Contents();
  const streams =
    contents && typeof (contents as { asArray?: () => unknown[] }).asArray === 'function'
      ? (contents as { asArray: () => unknown[] }).asArray()
      : [contents];
  return streams
    .map(stream => {
      const resolved = document.context.lookup(stream as never) as unknown as { getContents?: () => Uint8Array };
      return resolved?.getContents ? new TextDecoder('latin1').decode(resolved.getContents()) : '';
    })
    .join('');
};

describe('V2 PDF layout rendering', () => {
  it('renders parseable Node PDF bytes containing visible layout text', async () => {
    const bytes = await renderInvoicePdf({
      invoiceForm: {
        ...invoice({
          schemaVersion: 1,
          meta: { name: 'Visible text' },
          sections: []
        }),
        layoutId: undefined,
        invoiceLayoutSnapshot: undefined
      },
      storeSettings: settings,
      attachmentUrls: [],
      pdfTexts,
      layoutRequired: 'VISIBLE PDF CONTENT MARKER'
    });
    const document = await PdfLibDocument.load(bytes);
    expect(document.getPageCount()).toBe(1);

    // Poppler is optional in local and Windows environments; when available, use
    // its parser to assert actual text extraction rather than just non-empty streams.
    const text = spawnSync('pdftotext', ['-', '-'], { input: bytes, encoding: 'utf8' });
    if (text.error && 'code' in text.error && text.error.code === 'ENOENT') return;
    expect(text.status).toBe(0);
    expect(text.stdout).toContain('VISIBLE PDF CONTENT MARKER');
  });

  it('renders a schema produced by the visual builder', async () => {
    const initialLayout: LayoutSchemaV2 = {
      schemaVersion: 2,
      meta: { name: 'Builder parity' },
      regions: [{ id: 'main', width: '100%', direction: 'column', children: [] }]
    };
    const withRow = addLayoutBuilderV2Node(initialLayout, 'main', undefined, 'row');
    const rowId = createLayoutBuilderV2State(withRow).regions[0].children[0].id;
    const withLogo = addLayoutBuilderV2Node(withRow, 'main', rowId, 'logo');
    const builtLayout = addLayoutBuilderV2Node(withLogo, 'main', undefined, 'section', 'itemsTable');

    expect(parseLayoutSchema(JSON.stringify(builtLayout)).errors).toEqual([]);
    const document = await renderPdf(builtLayout);

    expect(document.getPageCount()).toBeGreaterThan(0);
    expect(pageContent(document, 0).length).toBeGreaterThan(0);
  });

  it('renders both schema versions with the packaged Inter font files', async () => {
    const layouts: LayoutSchemaAny[] = [
      {
        schemaVersion: 1,
        meta: { name: 'Inter V1' },
        sections: [{ type: 'itemsTable', visible: true }]
      },
      {
        schemaVersion: 2,
        meta: { name: 'Inter V2' },
        regions: [{ id: 'main', width: '100%', direction: 'column', sections: ['itemsTable'] }]
      }
    ];

    for (const layoutSchema of layouts) {
      const bytes = await renderPdfBytes(layoutSchema, {
        invoiceCustomization: {
          ...invoice(layoutSchema).invoiceCustomization!,
          fontFamily: FontFamily.inter
        }
      });
      const document = await PdfLibDocument.load(bytes);
      expect(document.getPageCount()).toBeGreaterThan(0);
      expect(pageContent(document, 0).length).toBeGreaterThan(0);
    }
  });

  it('renders a V1 schema produced by the visual builder', async () => {
    const initialLayout = {
      schemaVersion: 1 as const,
      meta: { name: 'V1 builder parity' },
      sections: [
        { type: 'header' as const, visible: true },
        { type: 'itemsTable' as const, visible: true }
      ]
    };
    const withLogo = addHeaderBlock(initialLayout, 0, 'logo');
    const builtLayout = addLayoutSection(withLogo, 'financialTotals');
    const serializedLayout = serializeLayoutBuilderState(createLayoutBuilderState(builtLayout));

    expect(parseLayoutSchema(JSON.stringify(serializedLayout)).errors).toEqual([]);
    const document = await renderPdf(serializedLayout);

    expect(document.getPageCount()).toBeGreaterThan(0);
    expect(pageContent(document, 0).length).toBeGreaterThan(0);
  });

  it('rejects remote asset references instead of returning an empty-looking PDF', async () => {
    const layoutSchema: LayoutSchemaAny = {
      schemaVersion: 1,
      meta: { name: 'Invalid asset' },
      sections: [{ type: 'itemsTable', visible: true }]
    };
    const input: InvoicePdfInput = {
      invoiceForm: invoice(layoutSchema),
      storeSettings: settings,
      attachmentUrls: [],
      pdfTexts,
      layoutRequired: 'Layout required',
      logoUrl: 'https://example.invalid/logo.png'
    };

    await expect(renderInvoicePdf(input)).rejects.toThrow('PDF image assets must be non-empty inline data URLs.');
  });

  it('rejects required attachments without a render-ready data URL', async () => {
    const layoutSchema: LayoutSchemaAny = {
      schemaVersion: 1,
      meta: { name: 'Missing attachment data' },
      sections: [{ type: 'itemsTable', visible: true }]
    };
    const input = {
      invoiceForm: invoice(layoutSchema),
      storeSettings: settings,
      attachmentUrls: [{ id: 8, url: '' }],
      pdfTexts,
      layoutRequired: 'Layout required'
    } as InvoicePdfInput;

    await expect(renderInvoicePdf(input)).rejects.toThrow('Missing inline data URL for invoice attachment 8.');
  });

  it('rehydrates and reserializes persisted V1 builder JSON', () => {
    const layout = addHeaderBlock(
      {
        schemaVersion: 1 as const,
        meta: { name: 'Persisted V1 builder' },
        sections: [{ type: 'header' as const, visible: true }]
      },
      0,
      'businessInfo'
    );
    const serialized = serializeLayoutBuilderState(createLayoutBuilderState(layout));
    const parsed = parseLayoutSchema(JSON.stringify(serialized));

    expect(parsed.errors).toEqual([]);
    if (parsed.schema?.schemaVersion !== 1) throw new Error('Expected a V1 layout schema');
    const reserialized = serializeLayoutBuilderState(createLayoutBuilderState(parsed.schema));

    expect(reserialized).toEqual(serialized);
    expect(parseLayoutSchema(JSON.stringify(reserialized)).errors).toEqual([]);
  });

  it('rehydrates and reserializes persisted V2 builder JSON', () => {
    const layout: LayoutSchemaV2 = {
      schemaVersion: 2,
      meta: { name: 'Persisted V2 builder' },
      regions: [
        { id: 'main', width: '100%', direction: 'column', children: [{ type: 'block', block: { type: 'logo' } }] }
      ]
    };
    const serialized = serializeLayoutBuilderV2State(createLayoutBuilderV2State(layout));
    const parsed = parseLayoutSchema(JSON.stringify(serialized));

    expect(parsed.errors).toEqual([]);
    if (parsed.schema?.schemaVersion !== 2) throw new Error('Expected a V2 layout schema');
    const reserialized = serializeLayoutBuilderV2State(createLayoutBuilderV2State(parsed.schema));

    expect(reserialized).toEqual(serialized);
    expect(parseLayoutSchema(JSON.stringify(reserialized)).errors).toEqual([]);
  });

  it('flows a recursive items table across multiple pages', async () => {
    const layoutSchema: LayoutSchemaV2 = {
      schemaVersion: 2,
      meta: { name: 'Nested table' },
      regions: [
        {
          id: 'main',
          width: '100%',
          direction: 'column',
          overflow: 'continue',
          children: [
            {
              type: 'row',
              children: [{ type: 'section', section: { type: 'itemsTable', visible: true } }]
            },
            { type: 'section', section: { type: 'financialTotals', visible: true } }
          ]
        }
      ]
    };
    const snapshotBeforeRender = JSON.stringify(layoutSchema);
    const bytes = await renderPdfBytes(layoutSchema);
    const document = await PdfLibDocument.load(bytes);

    expect(document.getPageCount()).toBeGreaterThan(1);
    const contents = Array.from({ length: document.getPageCount() }, (_, index) => pageContent(document, index));
    expect(contents.every(content => content.length > 0)).toBe(true);
    expect(JSON.stringify(layoutSchema)).toBe(snapshotBeforeRender);
  });

  it('renders V2 landscape pages', async () => {
    const document = await renderPdf(
      {
        schemaVersion: 2,
        meta: { name: 'Landscape sidebar' },
        orientation: 'landscape',
        regions: [
          {
            id: 'sidebar',
            width: '20%',
            direction: 'column',
            overflow: 'keepTogether',
            children: [{ type: 'block', block: { type: 'businessInfo' } }]
          },
          { id: 'main', width: '80%', direction: 'column', overflow: 'continue', sections: ['itemsTable'] }
        ]
      },
      { invoiceItems: items.slice(0, 3) }
    );

    const page = document.getPage(0);
    const { width, height } = page.getSize();
    expect(width).toBeGreaterThan(height);
  });

  it('keeps fixed visual assets and page counters on a multi-page document', async () => {
    const imageSource = resolve(process.cwd(), 'apps/renderer/src/assets/icon.png');
    const imageDataUrl = `data:image/png;base64,${readFileSync(imageSource).toString('base64')}`;
    // Use a larger item set than the shared `items` fixture so the resulting page count
    // clears the 2-page threshold with a wide margin, avoiding cross-platform font
    // metric rounding differences flipping the count right at the boundary.
    const manyItems = Array.from({ length: 320 }, (_, index) => ({
      itemId: index + 1,
      quantity: '1',
      taxRate: 0,
      invoiceItemSnapshot: {
        parentInvoiceItemId: index + 1,
        itemName: `Long invoice item ${index + 1}`,
        unitPriceCents: '1000',
        unitName: 'each'
      }
    }));
    const bytes = await renderPdfBytes(
      {
        schemaVersion: 2,
        meta: { name: 'Assets' },
        regions: [
          {
            id: 'main',
            width: '100%',
            direction: 'column',
            children: [
              { type: 'block', block: { type: 'logo' } },
              { type: 'section', section: { type: 'watermark', visible: true } },
              { type: 'section', section: { type: 'itemsTable', visible: true } },
              { type: 'section', section: { type: 'paymentInfo', visible: true } },
              { type: 'section', section: { type: 'signature', visible: true } },
              { type: 'section', section: { type: 'pageCounter', visible: true } }
            ]
          }
        ]
      },
      {
        status: InvoiceStatus.paid,
        invoiceBankSnapshot: { bankName: 'Example Bank' },
        invoiceItems: manyItems,
        signatureData: new Uint8Array([1]),
        invoiceCustomization: {
          ...invoice({ schemaVersion: 2, meta: { name: 'Assets' }, regions: [] }).invoiceCustomization,
          fieldSortOrders: { no: 1, item: 2, unit: 3, quantity: 4, unitCost: 5, total: 6 },
          watermarkFileData: new Uint8Array([1])
        }
      },
      {
        attachmentUrls: [{ id: 1, url: imageDataUrl }],
        logoUrl: imageDataUrl,
        qrCodeUrl: imageDataUrl,
        signatureUrl: imageDataUrl,
        watermarkUrl: imageDataUrl,
        watermarkPaidUrl: imageDataUrl
      }
    );
    const document = await PdfLibDocument.load(bytes);
    const contents = Array.from({ length: document.getPageCount() }, (_, index) => pageContent(document, index));

    expect(document.getPageCount()).toBeGreaterThan(2);
    expect(contents.every(content => content.length > 0)).toBe(true);
  }, 20_000);
});

describe.each([SizeType.small, SizeType.medium, SizeType.large])('PDF header text alignment with %s font', fontSize => {
  it.each(['left', 'center', 'right', undefined] as const)('generates a PDF with textAlign=%s', async textAlign => {
    const layoutSchema: LayoutSchemaV2 = {
      schemaVersion: 2,
      meta: { name: 'Header alignment' },
      regions: [
        {
          id: 'main',
          width: '100%',
          direction: 'column',
          blocks: [
            {
              type: 'row',
              children: [
                { type: 'businessInfo', width: '50%', textAlign },
                {
                  type: 'invoiceMeta',
                  width: '50%',
                  textAlign,
                  showTitle: true,
                  showInvoiceLabel: true
                }
              ]
            }
          ]
        }
      ]
    };

    const schemaBeforeRender = JSON.stringify(layoutSchema);

    expect(parseLayoutSchema(schemaBeforeRender).errors).toEqual([]);

    const document = await renderPdf(layoutSchema, {
      invoicePrefix: 'INV-',
      invoiceNumber: '2026-1234567890-1234567890',
      issuedAt: '2026-01-15',
      dueDate: '2026-02-15',
      invoiceItems: [],
      invoiceBusinessSnapshot: {
        businessName: 'Example Consulting and Engineering Company',
        businessShortName: 'Example',
        businessAddress: '12 Example Street\nBuilding B, second floor\n75001 Paris',
        businessEmail: 'contact@example.com',
        businessPhone: '+33 1 23 45 67 89'
      },
      invoiceCustomization: {
        pageFormat: PageFormat.a4,
        fontFamily: FontFamily.roboto,
        fontSize,
        fieldSortOrders: {
          no: 1,
          item: 2,
          unit: 3,
          quantity: 4,
          unitCost: 5,
          total: 6
        }
      }
    });

    expect(document.getPageCount()).toBe(1);
    expect(pageContent(document, 0).length).toBeGreaterThan(0);
    expect(JSON.stringify(layoutSchema)).toBe(schemaBeforeRender);
  });
});

describe('item descriptions in generated PDFs', () => {
  const layouts: Array<{
    label: string;
    layoutSchema: LayoutSchemaAny;
  }> = [
    {
      label: 'V1',
      layoutSchema: {
        schemaVersion: 1,
        meta: { name: 'Item descriptions V1' },
        sections: [{ type: 'itemsTable', visible: true }]
      }
    },
    {
      label: 'V2',
      layoutSchema: {
        schemaVersion: 2,
        meta: { name: 'Item descriptions V2' },
        regions: [
          {
            id: 'main',
            width: '100%',
            direction: 'column',
            overflow: 'continue',
            children: [
              {
                type: 'section',
                section: {
                  type: 'itemsTable',
                  visible: true
                }
              }
            ]
          }
        ]
      }
    }
  ];

  describe.each(layouts)('$label layout', ({ layoutSchema }) => {
    it.each([InvoiceType.invoice, InvoiceType.quotation])(
      'moves an ordinary row intact to the next page for %s',
      async invoiceType => {
        interface LayoutNode {
          props?: { id?: string };
          children?: LayoutNode[];
        }

        const baseInvoice = invoice(layoutSchema);
        const invoiceCustomization = {
          ...baseInvoice.invoiceCustomization!,
          showItemDescriptions: true
        };

        const invoiceItems = items.slice(0, 2).map((item, index) => ({
          ...item,
          invoiceItemSnapshot: {
            ...item.invoiceItemSnapshot,
            itemDescription: Array.from(
              { length: index === 0 ? 90 : 30 },
              (_, line) => `Description line ${line + 1}`
            ).join('\n')
          }
        }));

        // Each row fits on a page by itself.
        for (const item of invoiceItems) {
          const singleRowDocument = await renderPdf(layoutSchema, {
            invoiceType,
            invoiceItems: [item],
            invoiceCustomization
          });

          expect(singleRowDocument.getPageCount()).toBe(1);
        }

        let rowsByPage: string[][] = [];

        const blob = await renderPdfDocument(
          <PDFDocument
            invoiceForm={{
              ...baseInvoice,
              invoiceType,
              invoiceItems,
              invoiceCustomization
            }}
            storeSettings={settings}
            attachmentUrls={[]}
            pdfTexts={pdfTexts}
            layoutRequired="Layout required"
            onRender={result => {
              const layout = (
                result as {
                  _INTERNAL__LAYOUT__DATA_?: LayoutNode;
                }
              )._INTERNAL__LAYOUT__DATA_;

              if (!layout?.children) {
                throw new Error('Missing final PDF layout.');
              }

              rowsByPage = layout.children.map(page => {
                const rowIndices: string[] = [];

                const visit = (node: LayoutNode): void => {
                  const id = node.props?.id;

                  if (id?.startsWith('invoice-description-row-')) {
                    rowIndices.push(id.slice(id.lastIndexOf('-') + 1));
                  }

                  for (const child of node.children ?? []) {
                    visit(child);
                  }
                };

                visit(page);
                return rowIndices;
              });
            }}
          />
        );

        const document = await PdfLibDocument.load(await blob.arrayBuffer());

        expect(document.getPageCount()).toBe(2);

        // Neither row is fragmented across pages.
        expect(rowsByPage).toEqual([['0'], ['1']]);
      },
      20_000
    );
    it.each([InvoiceType.invoice, InvoiceType.quotation])(
      'splits an oversized item description for %s',
      async invoiceType => {
        const description = [
          ...Array.from({ length: 200 }, (_, index) => `Description line ${index + 1}`),
          'END OF DESCRIPTION'
        ].join('\n');

        const baseInvoice = invoice(layoutSchema);
        const invoiceItems = [
          {
            ...items[0],
            invoiceItemSnapshot: {
              ...items[0].invoiceItemSnapshot,
              itemDescription: description
            }
          }
        ];

        const warn = vi.spyOn(console, 'warn');

        try {
          const visibleDocument = await renderPdf(layoutSchema, {
            invoiceType,
            invoiceItems,
            invoiceCustomization: {
              ...baseInvoice.invoiceCustomization!,
              showItemDescriptions: true
            }
          });

          expect(visibleDocument.getPageCount()).toBeGreaterThan(1);

          expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("can't wrap between pages"));

          const hiddenDocument = await renderPdf(layoutSchema, {
            invoiceType,
            invoiceItems,
            invoiceCustomization: {
              ...baseInvoice.invoiceCustomization!,
              showItemDescriptions: false
            }
          });

          expect(hiddenDocument.getPageCount()).toBe(1);
        } finally {
          warn.mockRestore();
        }
      },
      20_000
    );

    it.each([InvoiceType.invoice, InvoiceType.quotation])(
      'paginates descriptions only when enabled for %s',
      async invoiceType => {
        const description = [
          'Création graphique',
          'Préparation des contenus',
          'Mise en page',
          'Révision des textes',
          'Validation du document',
          'Livraison des fichiers'
        ].join('\n');

        const describedItems = items.slice(0, 40).map(item => ({
          ...item,
          invoiceItemSnapshot: {
            ...item.invoiceItemSnapshot,
            itemDescription: description
          }
        }));

        const baseInvoice = invoice(layoutSchema);
        const schemaBeforeRender = JSON.stringify(layoutSchema);
        const itemsBeforeRender = JSON.stringify(describedItems);

        const renderWithVisibility = (showItemDescriptions: boolean | undefined) =>
          renderPdf(layoutSchema, {
            invoiceType,
            invoiceItems: describedItems,
            invoiceCustomization: {
              ...baseInvoice.invoiceCustomization!,
              showItemDescriptions
            }
          });

        const defaultDocument = await renderWithVisibility(undefined);
        const hiddenDocument = await renderWithVisibility(false);
        const visibleDocument = await renderWithVisibility(true);

        expect(defaultDocument.getPageCount()).toBe(hiddenDocument.getPageCount());
        expect(visibleDocument.getPageCount()).toBeGreaterThan(hiddenDocument.getPageCount());

        for (const document of [defaultDocument, hiddenDocument, visibleDocument]) {
          expect(document.getPageCount()).toBeGreaterThan(0);

          for (let pageIndex = 0; pageIndex < document.getPageCount(); pageIndex += 1) {
            expect(pageContent(document, pageIndex).length).toBeGreaterThan(0);
          }
        }

        expect(JSON.stringify(layoutSchema)).toBe(schemaBeforeRender);
        expect(JSON.stringify(describedItems)).toBe(itemsBeforeRender);
      },
      20_000
    );
  });
});
