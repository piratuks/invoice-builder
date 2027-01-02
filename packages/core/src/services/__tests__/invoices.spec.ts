import type {
  Invoice,
  InvoiceAdd,
  InvoiceAttachment,
  InvoiceBusinessSnapshots,
  InvoiceClientSnapshots,
  InvoiceCurrencySnapshots,
  InvoiceItem,
  InvoicePayment,
  LayoutSchemaAny,
  PaymentType
} from '@invoice-builder/contracts';
import {
  Alignment,
  DatabaseType,
  DiscountType,
  EInvoice,
  FilterType,
  FontFamily,
  InvoiceNumberingScope,
  InvoiceStatus,
  InvoiceType,
  Language,
  PageFormat,
  SizeType,
  TableHeaderStyle,
  TableRowStyle
} from '@invoice-builder/contracts';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '../../types/DatabaseAdapter';
import type { InvoiceRow } from '../../types/invoice';
import { exportAllData, importAllData } from '../importExport';
import {
  addInvoice,
  deleteInvoice,
  duplicateInvoice,
  getAllInvoices,
  getCustomHeaders,
  getInvoiceXML,
  getNextSequence,
  updateInvoice
} from '../invoices';
import { createTestDatabase } from './testDb';

const insertBusiness = async (db: DatabaseAdapter, name: string, shortName: string) => {
  return db.run(`INSERT INTO businesses ("name", "shortName") VALUES (?, ?)`, [name, shortName], true);
};

const insertClient = async (db: DatabaseAdapter, name: string, shortName: string) => {
  return db.run(`INSERT INTO clients ("name", "shortName") VALUES (?, ?)`, [name, shortName], true);
};

const getCurrencyId = async (db: DatabaseAdapter, code: string) => {
  const row = await db.get<{ id: number }>(`SELECT id FROM currencies WHERE code = ?;`, [code]);
  return row?.id ?? -1;
};

type NewInvoicePayload = InvoiceAdd & {
  invoiceItems: InvoiceItem[];
  invoicePayments: InvoicePayment[];
  invoiceAttachments: InvoiceAttachment[];
  invoiceBusinessSnapshot: Omit<InvoiceBusinessSnapshots, 'parentInvoiceId'> & { parentInvoiceId: number };
  invoiceClientSnapshot: Omit<InvoiceClientSnapshots, 'parentInvoiceId'> & { parentInvoiceId: number };
  invoiceCurrencySnapshot: Omit<InvoiceCurrencySnapshots, 'parentInvoiceId'> & { parentInvoiceId: number };
};

const createInvoicePayload = (
  businessId: number,
  clientId: number,
  currencyId: number,
  invoiceNumber: string,
  invoiceType: InvoiceType = InvoiceType.invoice
): NewInvoicePayload => {
  const now = new Date().toISOString();
  return {
    invoiceType,
    businessId,
    clientId,
    currencyId,
    issuedAt: now,
    invoiceNumber,
    isArchived: false,
    status: InvoiceStatus.unpaid,
    customerNotes: undefined,
    thanksNotes: undefined,
    termsConditionNotes: undefined,
    discountName: undefined,
    invoicePrefix: undefined,
    invoiceSuffix: undefined,
    discountType: undefined,
    discountAmountCents: '0',
    discountPercent: 0,
    shippingFeeCents: '0',
    surchargeName: undefined,
    surchargeAmountCents: '0',
    surchargeType: undefined,
    surchargePercent: 0,
    taxName: undefined,
    taxRate: 0,
    taxType: undefined,
    invoicePayments: [],
    invoiceItems: [],
    invoiceAttachments: [],
    currencyFormat: 'USD',
    language: Language.en,
    invoiceBusinessSnapshot: {
      parentInvoiceId: 0,
      businessName: `Biz ${businessId}`,
      businessShortName: `B${businessId}`,
      businessAddress: undefined,
      businessRole: undefined,
      businessEmail: undefined,
      businessPhone: undefined,
      businessAdditional: undefined,
      businessPaymentInformation: undefined,
      businessLogo: undefined,
      businessFileSize: undefined,
      businessFileType: undefined,
      businessFileName: undefined
    },
    invoiceClientSnapshot: {
      parentInvoiceId: 0,
      clientName: `Client ${clientId}`,
      clientAddress: undefined,
      clientEmail: undefined,
      clientPhone: undefined,
      clientCode: undefined,
      clientAdditional: undefined
    },
    invoiceCurrencySnapshot: {
      parentInvoiceId: 0,
      currencyCode: 'USD',
      currencySymbol: '$',
      currencySubunit: 100
    }
  };
};

const loadNextSequence = async (
  db: DatabaseAdapter,
  businessId: number,
  clientId: number,
  invoiceType: InvoiceType = InvoiceType.invoice
) => {
  const row = await db.get<{ nextSequence: number }>(
    `SELECT "nextSequence" FROM invoice_sequences WHERE "businessId" = ? AND "clientId" = ? AND "invoiceType" = ?;`,
    [businessId, clientId, invoiceType]
  );
  return row?.nextSequence;
};

// Runs the PostgreSQL branch of the invoice services on the test database. The first time a business row is locked,
// `whileWaiting` commits first, as a writer that held the lock would. Nothing has been written by then, so ending and
// reopening the transaction around it changes nothing else.
const asPostgresWaitingFor = (db: DatabaseAdapter, whileWaiting: () => Promise<unknown>): DatabaseAdapter => {
  let waited = false;
  const toSqlite = (sql: string) =>
    sql
      .replace(' FOR UPDATE', '')
      .replace("DATE_TRUNC('month', NOW()) + INTERVAL '2 month' - INTERVAL '1 day'", "date('now')")
      .replaceAll('NOW()', "datetime('now')");
  return {
    ...db,
    type: DatabaseType.postgre,
    run: (sql, params, returningId) => db.run(toSqlite(sql), params, returningId),
    all: (sql, params) => db.all(toSqlite(sql), params),
    get: async <T>(sql: string, params?: unknown[]) => {
      if (!waited && sql.includes('FROM businesses') && sql.includes('FOR UPDATE')) {
        waited = true;
        await db.run('ROLLBACK');
        await whileWaiting();
        await db.run('BEGIN');
      }
      return db.get<T>(toSqlite(sql), params);
    }
  };
};

const failRunContaining = (db: DatabaseAdapter, fragment: string): DatabaseAdapter =>
  new Proxy(db, {
    get(target, property) {
      if (property === 'withTransactionConnection' && target.withTransactionConnection) {
        return <T>(callback: (connection: DatabaseAdapter) => Promise<T>) =>
          target.withTransactionConnection!(connection => callback(failRunContaining(connection, fragment)));
      }
      if (property === 'run') {
        return async (sql: string, params?: unknown[], returnId?: boolean) => {
          if (sql.includes(fragment)) {
            throw Object.assign(new Error(`SQLITE_IOERR: forced failure for ${fragment}`), { code: 'SQLITE_IOERR' });
          }
          return target.run(sql, params as never, returnId);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });

const addOptionalInvoiceData = async (db: DatabaseAdapter, payload: NewInvoicePayload) => {
  const itemId = await db.run(`INSERT INTO items ("name", "amount") VALUES ('Consulting', '12500');`, [], true);
  const bankId = await db.run(
    `INSERT INTO banks ("name", "bankName", "accountNumber") VALUES ('Primary', 'Test Bank', '123');`,
    [],
    true
  );
  const styleProfilesId = await db.run(`INSERT INTO style_profiles ("name") VALUES ('Detailed');`, [], true);
  const layoutId = await db.run(`INSERT INTO layouts ("schema") VALUES ('{}');`, [], true);
  const now = new Date().toISOString();

  payload.bankId = bankId;
  payload.styleProfilesId = styleProfilesId;
  payload.layoutId = layoutId;
  payload.invoiceBankSnapshot = {
    parentInvoiceId: 0,
    name: 'Primary',
    bankName: 'Test Bank',
    accountNumber: '123'
  };
  payload.invoiceStyleProfileSnapshot = { parentInvoiceId: 0, styleProfileName: 'Detailed' };
  payload.invoiceLayoutSnapshot = {
    parentInvoiceId: 0,
    layoutSchema: { sections: ['summary'] } as unknown as LayoutSchemaAny
  };
  payload.invoiceCustomization = {
    parentInvoiceId: 0,
    color: '#123456',
    logoSize: SizeType.medium,
    fontSize: SizeType.small,
    fontFamily: FontFamily.roboto,
    tableHeaderStyle: TableHeaderStyle.dark,
    tableRowStyle: TableRowStyle.bordered,
    pageFormat: PageFormat.a4,
    labelUpperCase: true,
    showQuantity: true,
    showUnit: false,
    showRowNo: true,
    fieldSortOrders: { no: 0, item: 1, unit: 2, quantity: 3, unitCost: 4, total: 5 },
    pdfTexts: { invoiceNo: 'Document number' }
  };
  payload.invoiceItems = [
    {
      id: 0,
      parentInvoiceId: 0,
      itemId,
      quantity: '2',
      taxRate: 0,
      customField: { header: 'Project', value: 'Alpha', sortOrder: 6, alignment: Alignment.left },
      createdAt: now,
      updatedAt: now,
      invoiceItemSnapshot: {
        parentInvoiceItemId: 0,
        itemName: 'Consulting',
        unitPriceCents: '12500',
        unitName: 'hour'
      }
    }
  ];
  payload.invoicePayments = [
    {
      id: 0,
      parentInvoiceId: 0,
      amountCents: '5000',
      paidAt: now,
      paymentMethod: 'card' as PaymentType,
      notes: 'Deposit',
      createdAt: now,
      updatedAt: now
    }
  ];
  payload.invoiceAttachments = [
    {
      id: 0,
      parentInvoiceId: 0,
      fileSize: 3,
      fileType: 'text/plain',
      fileName: 'terms.txt',
      data: Buffer.from('abc'),
      createdAt: now,
      updatedAt: now
    }
  ];
};

describe('invoice sequence handling', () => {
  let db: DatabaseAdapter;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(async () => {
    await db.close();
  });

  it('creates a client-scoped sequence row on addInvoice when missing and advances sequentially', async () => {
    const businessId = await insertBusiness(db, 'Business A', 'BA');
    const clientId = await insertClient(db, 'Client A', 'CA');
    const currencyId = await getCurrencyId(db, 'USD');

    await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '1'));

    const result = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '2'));
    expect(result.success).toBe(true);

    const sequenceAfterSecondInvoice = await loadNextSequence(db, businessId, clientId);
    expect(sequenceAfterSecondInvoice).toBe(3);
    expect((await getNextSequence(db, { businessId, clientId, invoiceType: InvoiceType.invoice })).data).toEqual({
      nextSequence: 3,
      formattedSequence: '3'
    });
  });

  it('duplicates an invoice to the next client-scoped sequence when sequence row is missing', async () => {
    const businessId = await insertBusiness(db, 'Business B', 'BB');
    const clientId = await insertClient(db, 'Client B', 'CB');
    const currencyId = await getCurrencyId(db, 'USD');

    const originalResult = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '3'));
    expect(originalResult.success).toBe(true);
    expect(originalResult.data).toBeDefined();

    const originalInvoice = originalResult.data as InvoiceRow;
    expect(originalInvoice.id).toBeDefined();

    const result = await duplicateInvoice(db, originalInvoice.id as number, InvoiceType.invoice);

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();

    const duplicatedInvoice = result.data as InvoiceRow;
    expect(duplicatedInvoice.invoiceNumber).toBe('4');

    const sequence = await loadNextSequence(db, businessId, clientId);
    expect(sequence).toBe(5);
    expect((await getNextSequence(db, { businessId, clientId, invoiceType: InvoiceType.invoice })).data).toEqual({
      nextSequence: 5,
      formattedSequence: '5'
    });
  });

  it('preserves leading-zero width when suggesting the next sequence', async () => {
    const businessId = await insertBusiness(db, 'Business C', 'BC');
    const clientId = await insertClient(db, 'Client C', 'CC');
    const currencyId = await getCurrencyId(db, 'USD');

    const result = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '000009'));
    expect(result.success).toBe(true);

    expect((await getNextSequence(db, { businessId, clientId, invoiceType: InvoiceType.invoice })).data).toEqual({
      nextSequence: 10,
      formattedSequence: '000010'
    });
  });

  it('handles carry for padded values (000999 -> 001000)', async () => {
    const businessId = await insertBusiness(db, 'Business F', 'BF');
    const clientId = await insertClient(db, 'Client F', 'CF');
    const currencyId = await getCurrencyId(db, 'USD');

    const result = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '000999'));
    expect(result.success).toBe(true);

    expect((await getNextSequence(db, { businessId, clientId, invoiceType: InvoiceType.invoice })).data).toEqual({
      nextSequence: 1000,
      formattedSequence: '001000'
    });
  });

  it('expands width when incremented sequence exceeds current padding length', async () => {
    const businessId = await insertBusiness(db, 'Business D', 'BD');
    const clientId = await insertClient(db, 'Client D', 'CD');
    const currencyId = await getCurrencyId(db, 'USD');

    const result = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '999999'));
    expect(result.success).toBe(true);

    expect((await getNextSequence(db, { businessId, clientId, invoiceType: InvoiceType.invoice })).data).toEqual({
      nextSequence: 1000000,
      formattedSequence: '1000000'
    });
  });

  it('duplicates invoices using padded sequence formatting', async () => {
    const businessId = await insertBusiness(db, 'Business E', 'BE');
    const clientId = await insertClient(db, 'Client E', 'CE');
    const currencyId = await getCurrencyId(db, 'USD');

    const originalResult = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '000005'));
    expect(originalResult.success).toBe(true);

    const originalInvoice = originalResult.data as InvoiceRow;
    const duplicateResult = await duplicateInvoice(db, originalInvoice.id as number, InvoiceType.invoice);

    expect(duplicateResult.success).toBe(true);
    expect((duplicateResult.data as InvoiceRow).invoiceNumber).toBe('000006');

    expect((await getNextSequence(db, { businessId, clientId, invoiceType: InvoiceType.invoice })).data).toEqual({
      nextSequence: 7,
      formattedSequence: '000007'
    });
  });

  it('preserves the quotation number and sequence when converting to an invoice', async () => {
    const businessId = await insertBusiness(db, 'Business Conversion', 'BC');
    const clientId = await insertClient(db, 'Client Conversion', 'CC');
    const currencyId = await getCurrencyId(db, 'USD');

    const quotationResult = await addInvoice(
      db,
      createInvoicePayload(businessId, clientId, currencyId, '000005', InvoiceType.quotation)
    );
    expect(quotationResult.success).toBe(true);

    const quotation = quotationResult.data as InvoiceRow;
    const conversionSequenceBefore = await getNextSequence(db, {
      businessId,
      clientId,
      invoiceType: InvoiceType.invoice
    });
    const conversionResult = await duplicateInvoice(db, quotation.id as number, InvoiceType.invoice);

    expect(conversionResult.success).toBe(true);
    expect((conversionResult.data as InvoiceRow).invoiceType).toBe(InvoiceType.quotation);
    expect((conversionResult.data as InvoiceRow).invoiceNumber).toBe('000005');
    expect((await getNextSequence(db, { businessId, clientId, invoiceType: InvoiceType.invoice })).data).toEqual({
      nextSequence: 6,
      formattedSequence: '000006'
    });

    const repeatedConversionResult = await duplicateInvoice(db, quotation.id as number, InvoiceType.invoice);
    expect(repeatedConversionResult.success).toBe(true);
    expect((repeatedConversionResult.data as InvoiceRow).invoiceType).toBe(InvoiceType.quotation);
    expect((repeatedConversionResult.data as InvoiceRow).invoiceNumber).toBe('000005');
    const repeatedInvoice = await db.get(
      `SELECT "id" FROM invoices WHERE "businessId" = ? AND "clientId" = ? AND "invoiceType" = ? AND "invoiceNumber" = ?`,
      [businessId, clientId, InvoiceType.invoice, '000006']
    );
    expect(repeatedInvoice).toBeDefined();
    expect((await getNextSequence(db, { businessId, clientId, invoiceType: InvoiceType.invoice })).data).toEqual({
      nextSequence: 7,
      formattedSequence: '000007'
    });
    expect(conversionSequenceBefore.data).toBeUndefined();
  });

  it('does not increment sequence when updating an existing invoice', async () => {
    const businessId = await insertBusiness(db, 'Business G', 'BG');
    const clientId = await insertClient(db, 'Client G', 'CG');
    const currencyId = await getCurrencyId(db, 'USD');

    const addResult = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '000005'));
    expect(addResult.success).toBe(true);

    const sequenceBeforeUpdate = await getNextSequence(db, {
      businessId,
      clientId,
      invoiceType: InvoiceType.invoice
    });
    expect(sequenceBeforeUpdate.data).toEqual({
      nextSequence: 6,
      formattedSequence: '000006'
    });

    const invoice = addResult.data as Invoice;
    const updateResult = await updateInvoice(db, {
      ...invoice,
      customerNotes: 'Updated note'
    });
    expect(updateResult.success).toBe(true);

    const sequenceAfterUpdate = await getNextSequence(db, {
      businessId,
      clientId,
      invoiceType: InvoiceType.invoice
    });
    expect(sequenceAfterUpdate.data).toEqual({
      nextSequence: 6,
      formattedSequence: '000006'
    });
  });

  it('updates sequence when invoice number changes during update', async () => {
    const businessId = await insertBusiness(db, 'Business H', 'BH');
    const clientId = await insertClient(db, 'Client H', 'CH');
    const currencyId = await getCurrencyId(db, 'USD');

    const addResult = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '000005'));
    expect(addResult.success).toBe(true);

    const invoice = addResult.data as Invoice;
    const updateResult = await updateInvoice(db, {
      ...invoice,
      invoiceNumber: '000010'
    });
    expect(updateResult.success).toBe(true);

    const sequenceAfterUpdate = await getNextSequence(db, {
      businessId,
      clientId,
      invoiceType: InvoiceType.invoice
    });
    expect(sequenceAfterUpdate.data).toEqual({
      nextSequence: 11,
      formattedSequence: '000011'
    });
  });

  it('does not move the sequence backward or react to non-numeric updates', async () => {
    const businessId = await insertBusiness(db, 'Business I', 'BI');
    const clientId = await insertClient(db, 'Client I', 'CI');
    const currencyId = await getCurrencyId(db, 'USD');
    const added = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, '000010'));
    const invoice = added.data as Invoice;

    expect((await updateInvoice(db, { ...invoice, invoiceNumber: '000002' })).success).toBe(true);
    expect(await loadNextSequence(db, businessId, clientId)).toBe(11);

    expect((await updateInvoice(db, { ...(added.data as Invoice), invoiceNumber: 'INV-CUSTOM' })).success).toBe(true);
    expect(await loadNextSequence(db, businessId, clientId)).toBe(11);
  });

  it('creates a sequence in a new client scope after an update', async () => {
    const businessId = await insertBusiness(db, 'Business J', 'BJ');
    const firstClientId = await insertClient(db, 'Client J1', 'J1');
    const secondClientId = await insertClient(db, 'Client J2', 'J2');
    const currencyId = await getCurrencyId(db, 'USD');
    const added = await addInvoice(db, createInvoicePayload(businessId, firstClientId, currencyId, '4'));
    const invoice = added.data as Invoice;

    const result = await updateInvoice(db, {
      ...invoice,
      clientId: secondClientId,
      invoiceNumber: '12',
      invoiceClientSnapshot: {
        ...invoice.invoiceClientSnapshot!,
        id: undefined,
        clientName: 'Client J2'
      }
    });

    expect(result.success).toBe(true);
    expect(await loadNextSequence(db, businessId, secondClientId)).toBe(13);
  });

  it('keeps item discounts when saving, editing, duplicating and restoring a backup', async () => {
    const businessId = await insertBusiness(db, 'Business M', 'BM');
    const clientId = await insertClient(db, 'Client M', 'CM');
    const payload = createInvoicePayload(businessId, clientId, await getCurrencyId(db, 'USD'), '7');
    await addOptionalInvoiceData(db, payload);
    payload.invoiceItems[0] = {
      ...payload.invoiceItems[0],
      discountType: DiscountType.percentage,
      discountPercent: 12.5
    };
    const discountOf = (invoice: unknown) => {
      const { discountType, discountAmountCents, discountPercent } = (invoice as InvoiceRow).invoiceItems[0];
      return { discountType, discountAmountCents, discountPercent };
    };

    const added = (await addInvoice(db, payload)).data as InvoiceRow;
    expect(discountOf(added)).toEqual({
      discountType: DiscountType.percentage,
      discountAmountCents: null,
      discountPercent: 12.5
    });

    const fixed = { discountType: DiscountType.fixed, discountAmountCents: '500', discountPercent: 0 };
    const updated = await updateInvoice(db, {
      ...(added as unknown as Invoice),
      invoiceItems: [{ ...(added as unknown as Invoice).invoiceItems[0], ...fixed }]
    });
    expect(updated).toMatchObject({ success: true });
    expect(discountOf(updated.data)).toEqual(fixed);

    const duplicated = await duplicateInvoice(db, added.id, InvoiceType.invoice);
    expect(duplicated).toMatchObject({ success: true });
    expect(discountOf(duplicated.data)).toEqual(fixed);

    const backup = await exportAllData(db);
    expect((await importAllData(db, backup.data as never)).success).toBe(true);
    const restored = (await getAllInvoices(db, InvoiceType.invoice)).data as InvoiceRow[];
    expect(restored.map(discountOf)).toEqual([fixed, fixed]);
  });

  it('preserves a non-numeric quotation number when converting it', async () => {
    const businessId = await insertBusiness(db, 'Business K', 'BK');
    const clientId = await insertClient(db, 'Client K', 'CK');
    const currencyId = await getCurrencyId(db, 'USD');
    const added = await addInvoice(
      db,
      createInvoicePayload(businessId, clientId, currencyId, 'QUOTE-A', InvoiceType.quotation)
    );

    const result = await duplicateInvoice(db, (added.data as InvoiceRow).id as number, InvoiceType.invoice);

    expect(result.success).toBe(true);
    expect((result.data as InvoiceRow).invoiceNumber).toBe('QUOTE-A');
  });
});

describe('invoice numbering scope', () => {
  let db: DatabaseAdapter;
  let currencyId: number;

  beforeEach(async () => {
    db = await createTestDatabase();
    currencyId = await getCurrencyId(db, 'USD');
  });

  afterEach(async () => {
    await db.close();
  });

  const setScope = (businessId: number, scope: InvoiceNumberingScope) =>
    db.run(`UPDATE businesses SET "invoiceNumberingScope" = ? WHERE "id" = ?;`, [scope, businessId]);

  const suggest = async (businessId: number, clientId: number, invoiceType = InvoiceType.invoice) =>
    (await getNextSequence(db, { businessId, clientId, invoiceType })).data?.formattedSequence;

  // Creates a document the way the form does: take the suggested number, or type `typed` when there is none.
  const issue = async (businessId: number, clientId: number, invoiceType = InvoiceType.invoice, typed = '1') => {
    const suggestedNumber = await suggest(businessId, clientId, invoiceType);
    const result = await addInvoice(db, {
      ...createInvoicePayload(businessId, clientId, currencyId, suggestedNumber ?? typed, invoiceType),
      useSuggestedInvoiceNumber: suggestedNumber !== undefined
    });
    expect(result.success).toBe(true);
    return result.data as InvoiceRow;
  };

  const issueNumbers = async (businessId: number, clientIds: number[], invoiceType = InvoiceType.invoice) => {
    const numbers: string[] = [];
    for (const clientId of clientIds) numbers.push((await issue(businessId, clientId, invoiceType)).invoiceNumber);
    return numbers;
  };

  // A conversion returns the quote; the new invoice points back to it.
  const convertedNumber = async (quoteId: number) =>
    (
      await db.get<{ invoiceNumber: string }>(
        `SELECT "invoiceNumber" FROM invoices WHERE "convertedFromQuotationId" = ? AND "invoiceType" = 'invoice'`,
        [quoteId]
      )
    )?.invoiceNumber;

  const setup = async (scope?: InvoiceNumberingScope) => {
    const businessId = await insertBusiness(db, 'Scope Business', 'SB');
    if (scope) await setScope(businessId, scope);
    const clientA = await insertClient(db, 'Client A', 'CA');
    const clientB = await insertClient(db, 'Client B', 'CB');
    return { businessId, clientA, clientB };
  };

  it('defaults to one sequence per client: clients A, B, A get 1, 1, 2', async () => {
    const { businessId, clientA, clientB } = await setup();

    expect(await db.get(`SELECT "invoiceNumberingScope" FROM businesses WHERE "id" = ?`, [businessId])).toEqual({
      invoiceNumberingScope: 'client'
    });
    expect(await issueNumbers(businessId, [clientA, clientB, clientA])).toEqual(['1', '1', '2']);
  });

  it('shares one sequence across the clients of a business: clients A, B, A get 1, 2, 3', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);

    expect(await suggest(businessId, clientA)).toBeUndefined();
    expect(await issueNumbers(businessId, [clientA, clientB, clientA])).toEqual(['1', '2', '3']);
    expect(await suggest(businessId, clientB)).toBe('4');
  });

  it('keeps quotes on their own sequence', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);

    expect(await issueNumbers(businessId, [clientA, clientB], InvoiceType.invoice)).toEqual(['1', '2']);
    expect(await issueNumbers(businessId, [clientB, clientA, clientB], InvoiceType.quotation)).toEqual(['1', '2', '3']);
    expect(await suggest(businessId, clientA, InvoiceType.invoice)).toBe('3');
  });

  it('keeps businesses independent of each other', async () => {
    const first = await setup(InvoiceNumberingScope.business);
    const secondBusinessId = await insertBusiness(db, 'Other Business', 'OB');
    await setScope(secondBusinessId, InvoiceNumberingScope.business);

    expect(await issueNumbers(first.businessId, [first.clientA, first.clientB])).toEqual(['1', '2']);
    expect(await suggest(secondBusinessId, first.clientA)).toBeUndefined();
    expect(await issueNumbers(secondBusinessId, [first.clientB, first.clientA])).toEqual(['1', '2']);
    expect(await suggest(first.businessId, first.clientA)).toBe('3');
  });

  it('continues after the highest number of the business when switching from per-client numbering', async () => {
    const { businessId, clientA, clientB } = await setup();
    expect(await issueNumbers(businessId, [clientA, clientB, clientA])).toEqual(['1', '1', '2']);

    await setScope(businessId, InvoiceNumberingScope.business);

    // Highest number used by the business is 2, so the shared sequence goes on at 3, never reusing 1 or 2.
    expect(await issueNumbers(businessId, [clientB, clientA])).toEqual(['3', '4']);
  });

  it("continues after each client's own last number when switching back to per-client numbering", async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    expect(await issueNumbers(businessId, [clientA, clientB, clientA])).toEqual(['1', '2', '3']);

    await setScope(businessId, InvoiceNumberingScope.client);

    // A last used 3 and B last used 2; per-client numbering never repeats a number within a client.
    expect(await issueNumbers(businessId, [clientA, clientB])).toEqual(['4', '3']);
  });

  it('gives a duplicate the next number of the business', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    const [invoiceOfA] = [await issue(businessId, clientA), await issue(businessId, clientB)];

    const result = await duplicateInvoice(db, invoiceOfA.id as number, InvoiceType.invoice);

    expect(result.success).toBe(true);
    expect((result.data as InvoiceRow).invoiceNumber).toBe('3');
    expect(await suggest(businessId, clientB)).toBe('4');

    await deleteInvoice(db, (result.data as InvoiceRow).id as number);
    expect(await suggest(businessId, clientB)).toBe('4');
  });

  it("does not reuse another client's invoice number when converting a quote", async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    await issue(businessId, clientA);
    const quoteOfB = await issue(businessId, clientB, InvoiceType.quotation);
    expect(quoteOfB.invoiceNumber).toBe('1');

    const result = await duplicateInvoice(db, quoteOfB.id as number, InvoiceType.invoice);

    expect(result.success).toBe(true);
    expect(await convertedNumber(quoteOfB.id as number)).toBe('2');
    expect(await suggest(businessId, clientA)).toBe('3');
  });

  it('treats padded and unpadded numbers as the same number on conversion', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    await issue(businessId, clientA, InvoiceType.invoice, '9');
    const quote = await issue(businessId, clientB, InvoiceType.quotation, '0009');

    expect((await duplicateInvoice(db, quote.id, InvoiceType.invoice)).success).toBe(true);
    expect(await convertedNumber(quote.id)).toBe('0010');
  });

  it('assigns distinct business numbers to concurrent saves and a duplicate', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    const invoice = await issue(businessId, clientA, InvoiceType.invoice, '0009');
    const suggestedNumber = (await suggest(businessId, clientA))!;
    expect(suggestedNumber).toBe('0010');

    const assignments = await Promise.all([
      ...[clientA, clientB].map(clientId =>
        addInvoice(db, {
          ...createInvoicePayload(businessId, clientId, currencyId, suggestedNumber),
          useSuggestedInvoiceNumber: true
        })
      ),
      duplicateInvoice(db, invoice.id, InvoiceType.invoice)
    ]);

    expect(assignments.every(result => result.success)).toBe(true);
    expect(assignments.map(result => (result.data as InvoiceRow).invoiceNumber).sort()).toEqual([
      '0010',
      '0011',
      '0012'
    ]);
    const manuallyNumbered = await addInvoice(db, createInvoicePayload(businessId, clientB, currencyId, '0009'));
    expect(manuallyNumbered).toMatchObject({ success: true, data: { invoiceNumber: '0009' } });
    expect(await suggest(businessId, clientB)).toBe('0013');
  });

  it.each([InvoiceNumberingScope.client, InvoiceNumberingScope.business])(
    'duplicates the client and number an update committed while the duplicate waited (%s scope)',
    async scope => {
      const { businessId, clientA, clientB } = await setup(scope);
      const invoice = await issue(businessId, clientA);
      const updated = { ...(invoice as unknown as Invoice), clientId: clientB, invoiceNumber: '40' };
      const waitingDb = asPostgresWaitingFor(db, async () =>
        expect((await updateInvoice(db, updated)).success).toBe(true)
      );

      const result = await duplicateInvoice(waitingDb, invoice.id, InvoiceType.invoice);

      expect(result).toMatchObject({ success: true, data: { businessId, clientId: clientB, invoiceNumber: '41' } });
      expect(await suggest(businessId, clientB)).toBe('42');
      expect(await suggest(businessId, clientA)).toBe(scope === InvoiceNumberingScope.business ? '42' : '2');
    }
  );

  it('numbers a duplicate in the business its invoice moved to while the duplicate waited', async () => {
    const { businessId, clientA } = await setup(InvoiceNumberingScope.business);
    const otherBusinessId = await insertBusiness(db, 'Other Business', 'OB');
    await setScope(otherBusinessId, InvoiceNumberingScope.business);
    const invoice = await issue(businessId, clientA);
    const updated = { ...(invoice as unknown as Invoice), businessId: otherBusinessId, invoiceNumber: '40' };
    const waitingDb = asPostgresWaitingFor(db, async () =>
      expect((await updateInvoice(db, updated)).success).toBe(true)
    );
    const locked = vi.spyOn(waitingDb, 'get');

    const result = await duplicateInvoice(waitingDb, invoice.id, InvoiceType.invoice);

    expect(result).toMatchObject({ success: true, data: { businessId: otherBusinessId, invoiceNumber: '41' } });
    expect(await suggest(otherBusinessId, clientA)).toBe('42');
    // The old business is let go before the new one is locked.
    const businessLocks = locked.mock.calls.filter(
      ([sql]) => sql.includes('FROM businesses') && sql.includes('FOR UPDATE')
    );
    expect(businessLocks.map(([, params]) => params)).toEqual([[businessId], [otherBusinessId]]);
  });

  it('does not duplicate an invoice that was deleted while the duplicate waited', async () => {
    const { businessId, clientA } = await setup(InvoiceNumberingScope.business);
    const invoice = await issue(businessId, clientA);
    const waitingDb = asPostgresWaitingFor(db, () => deleteInvoice(db, invoice.id));

    expect((await duplicateInvoice(waitingDb, invoice.id, InvoiceType.invoice)).success).toBe(false);
    expect(await db.all('SELECT "id" FROM invoices')).toEqual([]);
  });

  it('moves the sequence for an edit that puts back a client another edit changed while it waited', async () => {
    const { businessId, clientA, clientB } = await setup();
    const invoice = await issue(businessId, clientA);
    const form = { ...(invoice as unknown as Invoice), invoiceNumber: '7' };
    expect((await updateInvoice(db, form)).success).toBe(true);
    const waitingDb = asPostgresWaitingFor(db, async () => {
      expect((await updateInvoice(db, { ...form, clientId: clientB, invoiceNumber: '3' })).success).toBe(true);
      await db.run('UPDATE invoice_sequences SET "nextSequence" = 1 WHERE "clientId" = ?', [clientA]);
    });

    expect((await updateInvoice(waitingDb, form)).success).toBe(true);
    expect(await suggest(businessId, clientA)).toBe('8');
  });

  it('rolls back invoice creation and edits when the sequence cannot be saved', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    const invoice = await issue(businessId, clientA);
    const failingDb = failRunContaining(db, 'invoice_sequences');

    const payload = createInvoicePayload(businessId, clientB, currencyId, '4');
    expect((await addInvoice(failingDb, payload)).success).toBe(false);
    expect(await db.get('SELECT "id" FROM invoices WHERE "clientId" = ?', [clientB])).toBeNull();

    const updated = { ...(invoice as unknown as Invoice), invoiceNumber: '7' };
    expect((await updateInvoice(failingDb, updated)).success).toBe(false);
    expect(await db.get('SELECT "invoiceNumber" FROM invoices WHERE "id" = ?', [invoice.id])).toEqual({
      invoiceNumber: '1'
    });
    expect(await suggest(businessId, clientA)).toBe('2');

    expect((await addInvoice(db, payload)).success).toBe(true);
    expect((await updateInvoice(db, updated)).success).toBe(true);
    expect(await suggest(businessId, clientB)).toBe('8');
  });

  it('keeps the quote number on conversion when no invoice of the business holds it', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    await issueNumbers(businessId, [clientB, clientB, clientB], InvoiceType.quotation);
    await issue(businessId, clientA);
    const quoteOfB = await db.get<{ id: number }>(
      `SELECT "id" FROM invoices WHERE "invoiceType" = 'quotation' AND "invoiceNumber" = '3'`
    );

    const result = await duplicateInvoice(db, quoteOfB!.id, InvoiceType.invoice);

    expect(result.success).toBe(true);
    expect(await convertedNumber(quoteOfB!.id)).toBe('3');
    expect(await suggest(businessId, clientA)).toBe('4');
  });

  it('moves the shared sequence forward when an invoice number is raised by hand', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    const invoiceOfA = await issue(businessId, clientA);

    const result = await updateInvoice(db, { ...(invoiceOfA as unknown as Invoice), invoiceNumber: '7' });

    expect(result.success).toBe(true);
    expect(await suggest(businessId, clientB)).toBe('8');

    // The raised number stays used even after that invoice is deleted.
    await deleteInvoice(db, invoiceOfA.id as number);
    expect(await suggest(businessId, clientB)).toBe('8');
  });

  it('does not move the shared sequence back when a lower quote number is converted', async () => {
    const { businessId, clientA } = await setup(InvoiceNumberingScope.business);
    const invoices = [
      await issue(businessId, clientA),
      await issue(businessId, clientA),
      await issue(businessId, clientA)
    ];
    await deleteInvoice(db, invoices[2].id as number);
    await deleteInvoice(db, invoices[1].id as number);
    const quote = await issue(businessId, clientA, InvoiceType.quotation, '2');

    await duplicateInvoice(db, quote.id as number, InvoiceType.invoice);

    expect(await convertedNumber(quote.id as number)).toBe('2');
    expect(await suggest(businessId, clientA)).toBe('4');
  });

  it('does not hand out a deleted number again', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    await issue(businessId, clientA);
    const invoiceOfB = await issue(businessId, clientB);
    expect(invoiceOfB.invoiceNumber).toBe('2');

    await deleteInvoice(db, invoiceOfB.id as number);

    expect(await suggest(businessId, clientA)).toBe('3');
  });

  it('keeps a non-numeric quote number when converting it', async () => {
    const { businessId, clientA } = await setup(InvoiceNumberingScope.business);
    const quote = await issue(businessId, clientA, InvoiceType.quotation, 'QUOTE-B');

    const result = await duplicateInvoice(db, quote.id as number, InvoiceType.invoice);

    expect(result.success).toBe(true);
    expect(await convertedNumber(quote.id as number)).toBe('QUOTE-B');
  });

  it('fails a duplicate or conversion when the shared sequence cannot be saved', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    const invoiceOfA = await issue(businessId, clientA);
    const quoteOfB = await issue(businessId, clientB, InvoiceType.quotation);
    const failingDb = failRunContaining(db, 'invoice_sequences');

    expect((await duplicateInvoice(failingDb, invoiceOfA.id as number, InvoiceType.invoice)).success).toBe(false);
    expect((await duplicateInvoice(failingDb, quoteOfB.id as number, InvoiceType.invoice)).success).toBe(false);
  });

  it('keeps leading zeros across clients', async () => {
    const { businessId, clientA, clientB } = await setup(InvoiceNumberingScope.business);
    await issue(businessId, clientA, InvoiceType.invoice, '0009');

    expect(await suggest(businessId, clientB)).toBe('0010');
  });
});

describe('invoice retrieval', () => {
  let db: DatabaseAdapter;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(async () => {
    await db.close();
  });

  it('returns an empty batch when no invoices match', async () => {
    await expect(getAllInvoices(db, InvoiceType.invoice)).resolves.toEqual({ success: true, data: [] });
  });

  it('combines invoice type, active status, client, and status filters', async () => {
    const businessId = await insertBusiness(db, 'Filtered Business', 'FB');
    const clientId = await insertClient(db, 'Filtered Client', 'FC');
    const currencyId = await getCurrencyId(db, 'USD');

    const invoice = createInvoicePayload(businessId, clientId, currencyId, 'filter-invoice');
    const quotation = createInvoicePayload(businessId, clientId, currencyId, 'filter-quotation', InvoiceType.quotation);
    quotation.status = InvoiceStatus.paid;

    expect((await addInvoice(db, invoice)).success).toBe(true);
    expect((await addInvoice(db, quotation)).success).toBe(true);

    const result = await getAllInvoices(db, InvoiceType.invoice, [
      { type: FilterType.active, value: '' },
      { type: FilterType.client, value: `Client ${clientId}` },
      { type: FilterType.status, value: InvoiceStatus.unpaid }
    ]);

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ invoiceNumber: 'filter-invoice', invoiceType: InvoiceType.invoice });
  });

  it('round-trips optional child data without mixing batched invoice associations', async () => {
    const businessId = await insertBusiness(db, 'Batch Business', 'BB');
    const clientId = await insertClient(db, 'Batch Client', 'BC');
    const currencyId = await getCurrencyId(db, 'USD');
    const detailedPayload = createInvoicePayload(businessId, clientId, currencyId, 'batch-detailed');
    detailedPayload.status = InvoiceStatus.paid;
    await addOptionalInvoiceData(db, detailedPayload);

    expect((await addInvoice(db, detailedPayload)).success).toBe(true);
    expect((await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, 'batch-plain'))).success).toBe(
      true
    );

    const result = await getAllInvoices(db, InvoiceType.invoice);
    const detailed = result.data.find(invoice => invoice.invoiceNumber === 'batch-detailed');
    const plain = result.data.find(invoice => invoice.invoiceNumber === 'batch-plain');

    expect(result.data).toHaveLength(2);
    expect(detailed).toMatchObject({
      paidAt: expect.any(String),
      closedAt: null,
      invoiceBankSnapshot: { name: 'Primary' },
      invoiceStyleProfileSnapshot: { styleProfileName: 'Detailed' },
      invoiceLayoutSnapshot: { layoutSchema: { sections: ['summary'] } },
      invoiceCustomization: {
        fieldSortOrders: { no: 0, item: 1, unit: 2, quantity: 3, unitCost: 4, total: 5 },
        pdfTexts: { invoiceNo: 'Document number' }
      },
      invoiceItems: [
        {
          customField: { header: 'Project', value: 'Alpha', sortOrder: 6, alignment: Alignment.left },
          invoiceItemSnapshot: { itemName: 'Consulting', unitPriceCents: '12500', unitName: 'hour' }
        }
      ],
      invoicePayments: [{ amountCents: '5000', paymentMethod: 'card' }],
      invoiceAttachments: [{ fileName: 'terms.txt', fileType: 'text/plain' }]
    });
    expect(plain).toMatchObject({
      invoiceItems: [],
      invoicePayments: [],
      invoiceAttachments: [],
      invoiceCustomization: undefined,
      invoiceLayoutSnapshot: undefined
    });
  });

  it('updates existing and new children, clears a bank, and replaces removed children', async () => {
    const businessId = await insertBusiness(db, 'Update Business', 'UB');
    const clientId = await insertClient(db, 'Update Client', 'UC');
    const currencyId = await getCurrencyId(db, 'USD');
    const payload = createInvoicePayload(businessId, clientId, currencyId, 'update-children');
    await addOptionalInvoiceData(db, payload);
    const addResult = await addInvoice(db, payload);
    const invoice = addResult.data as Invoice;
    const existingPayment = invoice.invoicePayments[0];
    const now = new Date().toISOString();

    const updateResult = await updateInvoice(db, {
      ...invoice,
      status: InvoiceStatus.closed,
      bankId: undefined,
      invoiceBankSnapshot: undefined,
      invoicePayments: [
        { ...existingPayment, amountCents: '6000', notes: 'Updated deposit' },
        {
          id: 0,
          parentInvoiceId: invoice.id as number,
          amountCents: '1000',
          paidAt: now,
          paymentMethod: 'cash' as PaymentType,
          createdAt: now,
          updatedAt: now
        }
      ],
      invoiceAttachments: [],
      invoiceCustomization: {
        ...invoice.invoiceCustomization!,
        color: '#abcdef'
      }
    });

    expect(updateResult.success).toBe(true);
    expect(updateResult.data).toMatchObject({
      status: InvoiceStatus.closed,
      paidAt: null,
      closedAt: expect.any(String),
      invoiceBankSnapshot: undefined,
      invoiceAttachments: [],
      invoiceCustomization: { color: '#abcdef' }
    });
    expect((updateResult.data as InvoiceRow).invoicePayments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ amountCents: '6000', notes: 'Updated deposit' }),
        expect.objectContaining({ amountCents: '1000', paymentMethod: 'cash' })
      ])
    );
  });

  it('returns unique custom headers from stored item metadata', async () => {
    const businessId = await insertBusiness(db, 'Header Business', 'HB');
    const clientId = await insertClient(db, 'Header Client', 'HC');
    const currencyId = await getCurrencyId(db, 'USD');
    const payload = createInvoicePayload(businessId, clientId, currencyId, 'headers');
    await addOptionalInvoiceData(db, payload);
    payload.invoiceItems.push({
      ...payload.invoiceItems[0],
      id: 0,
      customField: { header: 'Project', value: 'Beta', sortOrder: 6, alignment: Alignment.left }
    });
    payload.invoiceItems.push({ ...payload.invoiceItems[0], id: 0, customField: undefined });

    expect((await addInvoice(db, payload)).success).toBe(true);
    await expect(getCustomHeaders(db, InvoiceType.invoice)).resolves.toEqual({
      success: true,
      data: [{ header: 'Project', sortOrder: 6, alignment: Alignment.left }]
    });
  });

  it('persists, updates, duplicates, and converts invoice orderNumber', async () => {
    const businessId = await insertBusiness(db, 'Order Business', 'OB');
    const clientId = await insertClient(db, 'Order Client', 'OC');
    const currencyId = await getCurrencyId(db, 'USD');

    const invoicePayload = createInvoicePayload(businessId, clientId, currencyId, '10');
    invoicePayload.orderNumber = 'PO-2026-100';

    const added = await addInvoice(db, invoicePayload);
    expect(added.success).toBe(true);
    const savedInvoice = added.data as Invoice;
    expect(savedInvoice.orderNumber).toBe('PO-2026-100');

    const updated = await updateInvoice(db, { ...savedInvoice, orderNumber: 'PO-2026-101' });
    expect(updated.success).toBe(true);
    expect((updated.data as Invoice).orderNumber).toBe('PO-2026-101');

    const duplicated = await duplicateInvoice(db, savedInvoice.id, InvoiceType.invoice);
    expect(duplicated.success).toBe(true);
    expect((duplicated.data as Invoice).orderNumber).toBe('PO-2026-101');

    const quotePayload = createInvoicePayload(businessId, clientId, currencyId, '20', InvoiceType.quotation);
    quotePayload.orderNumber = 'PO-QUOTE-20';
    const addedQuote = await addInvoice(db, quotePayload);
    expect(addedQuote.success).toBe(true);

    const savedQuote = addedQuote.data as Invoice;
    const converted = await duplicateInvoice(db, savedQuote.id, InvoiceType.invoice);
    expect(converted.success).toBe(true);

    const allInvoices = await getAllInvoices(db, InvoiceType.invoice);
    const convertedInvoice = allInvoices.data.find(inv => inv.convertedFromQuotationId === savedQuote.id);
    expect(convertedInvoice?.orderNumber).toBe('PO-QUOTE-20');
  });
});

describe('invoice service errors', () => {
  let db: DatabaseAdapter;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(async () => {
    await db.close();
  });

  it('rolls back the invoice when a child insert fails', async () => {
    const businessId = await insertBusiness(db, 'Rollback Business', 'RB');
    const clientId = await insertClient(db, 'Rollback Client', 'RC');
    const currencyId = await getCurrencyId(db, 'USD');
    const payload = createInvoicePayload(businessId, clientId, currencyId, 'rollback-child');
    const now = new Date().toISOString();
    payload.invoicePayments = [
      {
        id: 0,
        parentInvoiceId: 0,
        amountCents: '100',
        paidAt: now,
        paymentMethod: undefined,
        createdAt: now,
        updatedAt: now
      } as unknown as InvoicePayment
    ];

    expect((await addInvoice(db, payload)).success).toBe(false);
    expect((await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM invoices'))?.count).toBe(0);
  });

  it.each([
    'invoice_style_profile_snapshots',
    'invoice_customizations',
    'invoice_currency_snapshots',
    'invoice_bank_snapshots',
    'invoice_business_snapshots',
    'invoice_layout_snapshots',
    'invoice_client_snapshots',
    'invoice_items',
    'invoice_item_snapshots',
    'attachments'
  ])('rolls back when inserting %s fails', async table => {
    const businessId = await insertBusiness(db, `Failure ${table}`, 'FB');
    const clientId = await insertClient(db, `Client ${table}`, 'FC');
    const currencyId = await getCurrencyId(db, 'USD');
    const payload = createInvoicePayload(businessId, clientId, currencyId, `fail-${table}`);
    await addOptionalInvoiceData(db, payload);

    const result = await addInvoice(failRunContaining(db, `INSERT INTO ${table}`), payload);

    expect(result.success).toBe(false);
    expect((await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM invoices'))?.count).toBe(0);
  });

  it('rejects duplicate invoice numbers and leaves the original invoice intact', async () => {
    const businessId = await insertBusiness(db, 'Unique Business', 'UB');
    const clientId = await insertClient(db, 'Unique Client', 'UC');
    const currencyId = await getCurrencyId(db, 'USD');
    const payload = createInvoicePayload(businessId, clientId, currencyId, 'duplicate-number');

    expect((await addInvoice(db, payload)).success).toBe(true);
    expect(
      (await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, 'duplicate-number'))).success
    ).toBe(false);
    expect((await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM invoices'))?.count).toBe(1);
  });

  it('reports missing invoices for update, duplicate, and XML generation', async () => {
    const businessId = await insertBusiness(db, 'Missing Business', 'MB');
    const clientId = await insertClient(db, 'Missing Client', 'MC');
    const currencyId = await getCurrencyId(db, 'USD');
    const payload = createInvoicePayload(businessId, clientId, currencyId, 'missing');

    await expect(updateInvoice(db, { ...payload, id: 999 })).resolves.toEqual({
      success: false,
      key: 'error.invoiceNotFound'
    });
    await expect(getInvoiceXML(db, { invoiceId: 999, einvoice: EInvoice.ubl21 })).rejects.toThrow(
      'error.invoiceNotFound'
    );
    await expect(duplicateInvoice(db, 999, InvoiceType.invoice)).resolves.toEqual({ success: false });
  });

  it('deletes an invoice and maps adapter deletion errors', async () => {
    const businessId = await insertBusiness(db, 'Delete Business', 'DB');
    const clientId = await insertClient(db, 'Delete Client', 'DC');
    const currencyId = await getCurrencyId(db, 'USD');
    const added = await addInvoice(db, createInvoicePayload(businessId, clientId, currencyId, 'delete-me'));
    const invoice = added.data as InvoiceRow;

    await expect(deleteInvoice(db, invoice.id as number)).resolves.toEqual({ success: true });
    await expect(getAllInvoices(db)).resolves.toEqual({ success: true, data: [] });

    const failingDb = {
      type: db.type,
      run: vi.fn().mockRejectedValue(Object.assign(new Error('SQLITE_IOERR: delete failed'), { code: 'SQLITE_IOERR' }))
    } as unknown as DatabaseAdapter;
    await expect(deleteInvoice(failingDb, 1)).resolves.toMatchObject({ success: false, key: 'error.diskIOError' });
  });
});

describe('invoice item descriptions', () => {
  let db: DatabaseAdapter;
  let payload: NewInvoicePayload;

  beforeEach(async () => {
    db = await createTestDatabase();

    const businessId = await insertBusiness(db, 'Description Business', 'DB');
    const clientId = await insertClient(db, 'Description Client', 'DC');
    const currencyId = await getCurrencyId(db, 'USD');

    payload = createInvoicePayload(businessId, clientId, currencyId, '100');
    await addOptionalInvoiceData(db, payload);
  });

  afterEach(async () => {
    await db.close();
  });

  it.each([undefined, false, true])('saves visibility %s and accepts older update payloads', async enabled => {
    payload.invoiceCustomization!.showItemDescriptions = enabled;

    const added = await addInvoice(db, payload);

    expect(added.success).toBe(true);

    const saved = added.data as Invoice;

    expect(saved.invoiceCustomization?.showItemDescriptions).toBe(enabled ?? false);
    expect(saved.invoiceItems[0].invoiceItemSnapshot.itemDescription).toBeNull();

    const updated = await updateInvoice(db, {
      ...saved,
      invoiceCustomization: {
        ...saved.invoiceCustomization!,
        showItemDescriptions: undefined
      }
    });

    expect(updated.success).toBe(true);
    expect(updated.data).toMatchObject({
      invoiceCustomization: {
        showItemDescriptions: false
      }
    });
  });

  it('preserves the saved description after catalog edits and invoice updates', async () => {
    payload.invoiceCustomization!.showItemDescriptions = true;
    payload.invoiceItems[0].invoiceItemSnapshot.itemDescription = 'Original description';

    const added = await addInvoice(db, payload);

    expect(added.success).toBe(true);

    const saved = added.data as Invoice;

    await db.run('UPDATE items SET "description" = ? WHERE "id" = ?', [
      'Changed catalog description',
      payload.invoiceItems[0].itemId
    ]);

    const reloaded = await getAllInvoices(db, InvoiceType.invoice);

    expect(reloaded.success).toBe(true);

    const invoice = reloaded.data.find(row => row.id === saved.id);

    expect(invoice?.invoiceItems[0].invoiceItemSnapshot?.itemDescription).toBe('Original description');

    const updated = await updateInvoice(db, {
      ...saved,
      invoiceCustomization: {
        ...saved.invoiceCustomization!,
        showItemDescriptions: false
      }
    });

    expect(updated.success).toBe(true);
    expect(updated.data).toMatchObject({
      invoiceCustomization: {
        showItemDescriptions: false
      },
      invoiceItems: [
        {
          invoiceItemSnapshot: {
            itemDescription: 'Original description'
          }
        }
      ]
    });
  });

  it.each([InvoiceType.invoice, InvoiceType.quotation])(
    'preserves descriptions when copying a %s to an invoice',
    async sourceType => {
      payload.invoiceType = sourceType;
      payload.invoiceCustomization!.showItemDescriptions = true;
      payload.invoiceItems[0].invoiceItemSnapshot.itemDescription = 'Saved description';

      const added = await addInvoice(db, payload);

      expect(added.success).toBe(true);

      const saved = added.data as Invoice;
      const copied = await duplicateInvoice(db, saved.id, InvoiceType.invoice);

      expect(copied.success).toBe(true);

      const reloaded = await getAllInvoices(db, InvoiceType.invoice);

      expect(reloaded.success).toBe(true);

      const createdInvoices = reloaded.data.filter(invoice => invoice.id !== saved.id);

      expect(createdInvoices).toHaveLength(1);
      expect(createdInvoices[0]).toMatchObject({
        invoiceType: InvoiceType.invoice,
        invoiceCustomization: {
          showItemDescriptions: true
        },
        invoiceItems: [
          {
            invoiceItemSnapshot: {
              itemDescription: 'Saved description'
            }
          }
        ]
      });
    }
  );
  it.each([
    { label: 'enabled descriptions', enabled: true, legacy: false },
    { label: 'hidden descriptions', enabled: false, legacy: false },
    { label: 'an older backup', enabled: true, legacy: true }
  ])('restores $label safely', async ({ enabled, legacy }) => {
    const description = 'Création graphique\nMise en page du dépliant';

    payload.invoiceCustomization!.showItemDescriptions = enabled;
    payload.invoiceItems[0].invoiceItemSnapshot.itemDescription = description;

    await db.run('UPDATE style_profiles SET "showItemDescriptions" = ? WHERE "id" = ?', [
      enabled ? 1 : 0,
      payload.styleProfilesId!
    ]);

    await db.run('UPDATE items SET "description" = ? WHERE "id" = ?', [
      'Current catalog description',
      payload.invoiceItems[0].itemId
    ]);

    const added = await addInvoice(db, payload);
    expect(added.success).toBe(true);

    const exported = await exportAllData(db);
    expect(exported.success).toBe(true);
    expect(exported.data).toBeDefined();
    expect(exported.data?.invoiceItemSnapshots).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          itemName: 'Consulting',
          itemDescription: description
        })
      ])
    );

    // Older backups contain neither the visibility fields nor snapshot descriptions.
    const backupJson = JSON.stringify(exported.data, (key, value: unknown) => {
      if (legacy && (key === 'showItemDescriptions' || key === 'itemDescription')) {
        return undefined;
      }

      return value;
    });

    const backup = JSON.parse(backupJson) as Record<string, unknown>;
    const restoredDb = await createTestDatabase();

    try {
      const imported = await importAllData(restoredDb, backup);
      expect(imported).toEqual({ success: true });

      const reloaded = await getAllInvoices(restoredDb, InvoiceType.invoice);
      expect(reloaded.success).toBe(true);
      expect(reloaded.data).toHaveLength(1);

      const restored = reloaded.data[0];

      expect(restored.invoiceCustomization?.showItemDescriptions).toBe(legacy ? false : enabled);
      expect(restored.invoiceItems).toHaveLength(1);
      expect(restored.invoiceItems[0].invoiceItemSnapshot?.itemDescription).toBe(legacy ? null : description);

      const profile = await restoredDb.get<{
        showItemDescriptions: boolean;
      }>('SELECT "showItemDescriptions" FROM style_profiles WHERE "id" = ?', [payload.styleProfilesId!]);

      expect(profile?.showItemDescriptions).toBe(legacy ? false : enabled);

      const catalogItem = await restoredDb.get<{
        description: string | null;
      }>('SELECT "description" FROM items WHERE "id" = ?', [payload.invoiceItems[0].itemId]);

      expect(catalogItem?.description).toBe('Current catalog description');
      expect(await restoredDb.all('PRAGMA foreign_key_check')).toEqual([]);
    } finally {
      await restoredDb.close();
    }
  });
});
