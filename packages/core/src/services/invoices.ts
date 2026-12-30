import type {
  CustomField,
  CustomFieldMeta,
  EInvoice,
  FilterData,
  InvoiceAdd,
  InvoiceAttachment,
  InvoiceBankSnapshots,
  InvoiceBusinessSnapshots,
  InvoiceClientSnapshots,
  InvoiceCurrencySnapshots,
  InvoiceItemSnapshots,
  InvoicePayment,
  InvoiceStyleProfileSnapshots,
  InvoiceUpdate,
  Response
} from '@invoice-builder/contracts';
import { DatabaseType, InvoiceNumberingScope, InvoiceStatus, InvoiceType } from '@invoice-builder/contracts';

import type { DatabaseAdapter } from '../types/DatabaseAdapter';
import type { EntityInput, EntityWithId } from '../types/entityWithId';
import type {
  InvoiceCustomizationRow,
  InvoiceItemRow,
  InvoiceLayoutSnapshotRow,
  InvoiceRow,
  InvoiceSequence
} from '../types/invoice';

import { getDefaultValue } from '../utils/dbHelper';
import { generateInvoiceXML } from '../utils/einvoice/xmlProfiles';
import { mapDatabaseError } from '../utils/errorFunctions';
import { getWhereClauseFromFilters } from '../utils/filterFunctions';

type GetInvoicesOptions = {
  id?: number;
  type?: 'invoice' | 'quotation';
  filter?: FilterData[];
};

type NextSequenceData = {
  nextSequence: number;
  formattedSequence: string;
};

const numericInvoicePattern = /^\d+$/;

const invoiceCurrencySnapshotsFields: (keyof InvoiceCurrencySnapshots)[] = [
  'parentInvoiceId',
  'currencyCode',
  'currencySymbol',
  'currencySubunit'
];
const invoiceClientSnapshotsFields: (keyof InvoiceClientSnapshots)[] = [
  'parentInvoiceId',
  'clientName',
  'clientAddress',
  'clientEmail',
  'clientPhone',
  'clientCode',
  'clientAdditional',
  'clientVatCode',
  'clientPeppolEndpointId',
  'clientCountryCode',
  'clientPeppolEndpointSchemeId',
  'clientBuyerReference'
];
const invoiceBankSnapshotsFields: (keyof InvoiceBankSnapshots)[] = [
  'parentInvoiceId',
  'name',
  'bankName',
  'accountNumber',
  'swiftCode',
  'address',
  'branchCode',
  'type',
  'routingNumber',
  'accountHolder',
  'sortOrder',
  'upiCode',
  'qrCode',
  'qrCodeFileSize',
  'qrCodeFileType',
  'qrCodeFileName'
];
const invoiceBusinessSnapshotsFields: (keyof InvoiceBusinessSnapshots)[] = [
  'parentInvoiceId',
  'businessName',
  'businessAddress',
  'businessRole',
  'businessShortName',
  'businessEmail',
  'businessPhone',
  'businessAdditional',
  'businessVatCode',
  'businessPeppolEndpointId',
  'businessCountryCode',
  'businessCode',
  'businessPeppolEndpointSchemeId',
  // Legacy payment info. New payment info is via Bank
  // 'businessPaymentInformation',
  'businessLogo',
  'businessFileSize',
  'businessFileType',
  'businessFileName'
];
const invoiceStyleProfileSnapshotsFields: (keyof InvoiceStyleProfileSnapshots)[] = [
  'parentInvoiceId',
  'styleProfileName'
];
const invoiceCustomizationFields: (keyof InvoiceCustomizationRow)[] = [
  'parentInvoiceId',
  'color',
  'logoSize',
  'fontSize',
  'fontFamily',
  'tableHeaderStyle',
  'tableRowStyle',
  'pageFormat',
  'labelUpperCase',
  'watermarkFileName',
  'watermarkFileType',
  'watermarkFileSize',
  'watermarkFileData',
  'paidWatermarkFileName',
  'paidWatermarkFileType',
  'paidWatermarkFileSize',
  'paidWatermarkFileData',
  'showQuantity',
  'showUnit',
  'showRowNo',
  'showItemDescriptions',
  'fieldSortOrders',
  'pdfTexts'
];
const invoiceFields: (keyof InvoiceRow)[] = [
  'invoiceType',
  'convertedFromQuotationId',
  'businessId',
  'clientId',
  'currencyId',
  'issuedAt',
  'dueDate',
  'bankId',
  'invoiceNumber',
  'orderNumber',
  'paidAt',
  'closedAt',
  'isArchived',
  'status',
  'customerNotes',
  'thanksNotes',
  'termsConditionNotes',
  'discountName',
  'invoicePrefix',
  'invoiceSuffix',
  'discountType',
  'discountAmountCents',
  'discountPercent',
  'shippingFeeCents',
  'surchargeName',
  'surchargeAmountCents',
  'surchargeType',
  'surchargePercent',
  'taxName',
  'taxRate',
  'taxType',
  'language',
  'signatureData',
  'signatureSize',
  'signatureType',
  'signatureName',
  'styleProfilesId',
  'layoutId'
];
const attachmentFields: (keyof InvoiceAttachment)[] = ['parentInvoiceId', 'fileSize', 'fileType', 'fileName', 'data'];
const paymentsFields: (keyof InvoicePayment)[] = ['parentInvoiceId', 'amountCents', 'paidAt', 'paymentMethod', 'notes'];
const itemsFields: (keyof InvoiceItemRow)[] = [
  'parentInvoiceId',
  'itemId',
  'quantity',
  'taxRate',
  'taxType',
  'discountType',
  'discountAmountCents',
  'discountPercent',
  'customField'
];
const itemsSnapshotFields: (keyof InvoiceItemSnapshots)[] = [
  'parentInvoiceItemId',
  'itemName',
  'itemDescription',
  'unitPriceCents',
  'unitName'
];
const layoutSnapshotFields: (keyof InvoiceLayoutSnapshotRow)[] = ['parentInvoiceId', 'layoutSchema'];
const invoiceSequencesFields: (keyof InvoiceSequence)[] = ['nextSequence', 'clientId', 'businessId', 'invoiceType'];

const serializeLayoutSnapshot = (snapshot: InvoiceLayoutSnapshotRow) => ({
  ...snapshot,
  layoutSchema:
    typeof snapshot.layoutSchema === 'string' ? snapshot.layoutSchema : JSON.stringify(snapshot.layoutSchema)
});

const handleEntity =
  <T extends EntityWithId>(db: DatabaseAdapter, table: string, fields: readonly (keyof T)[]) =>
  async (data: EntityInput<T>, isUpdate = false): Promise<Response<number>> => {
    const params = fields.map(key => (data[key] ?? null) as string | number | null);

    try {
      let lastID: number = -1;

      if (isUpdate) {
        const setClause =
          fields.map(f => `"${String(f)}" = ?`).join(', ') +
          `, "updatedAt" = ${getDefaultValue("(datetime('now'))", db.type)}`;

        await db.run(`UPDATE ${table} SET ${setClause} WHERE "id" = ?`, [...params, data.id ?? -1], true);
        lastID = data.id ?? -1;
      } else {
        lastID = await db.run(
          `INSERT INTO ${table} (${fields.map(f => `"${String(f)}"`).join(',')})
           VALUES (${fields.map(() => '?').join(',')})`,
          params,
          true
        );
      }

      return { success: true, data: lastID };
    } catch (error) {
      return { success: false, ...mapDatabaseError(error, db.type) };
    }
  };

const rollbackOrThrow = async (db: DatabaseAdapter) => {
  try {
    await db.run('ROLLBACK');
  } catch {
    throw new Error(`error.rollbackFailed`);
  }
};

const createInvoiceHandlers = (db: DatabaseAdapter) => ({
  handleInvoice: handleEntity<InvoiceRow>(db, 'invoices', invoiceFields),
  handleInvoiceBankSnapshots: handleEntity<InvoiceBankSnapshots>(
    db,
    'invoice_bank_snapshots',
    invoiceBankSnapshotsFields
  ),
  handleInvoiceBusinessSnapshots: handleEntity<InvoiceBusinessSnapshots>(
    db,
    'invoice_business_snapshots',
    invoiceBusinessSnapshotsFields
  ),
  handleInvoiceClientSnapshots: handleEntity<InvoiceClientSnapshots>(
    db,
    'invoice_client_snapshots',
    invoiceClientSnapshotsFields
  ),
  handleInvoiceCurrencySnapshots: handleEntity<InvoiceCurrencySnapshots>(
    db,
    'invoice_currency_snapshots',
    invoiceCurrencySnapshotsFields
  ),
  handleInvoiceCustomization: handleEntity<InvoiceCustomizationRow>(
    db,
    'invoice_customizations',
    invoiceCustomizationFields
  ),
  handleInvoiceStyleProfileSnapshots: handleEntity<InvoiceStyleProfileSnapshots>(
    db,
    'invoice_style_profile_snapshots',
    invoiceStyleProfileSnapshotsFields
  ),
  handleInvoiceItemSnapshots: handleEntity<InvoiceItemSnapshots>(db, 'invoice_item_snapshots', itemsSnapshotFields),
  handleInvoiceLayoutSnapshots: handleEntity<InvoiceLayoutSnapshotRow>(
    db,
    'invoice_layout_snapshots',
    layoutSnapshotFields
  ),
  handleInvoicePayments: handleEntity<InvoicePayment>(db, 'invoice_payments', paymentsFields),
  handleInvoiceItems: handleEntity<InvoiceItemRow>(db, 'invoice_items', itemsFields),
  handleAttachments: handleEntity<InvoiceAttachment>(db, 'attachments', attachmentFields),
  handleSequences: handleEntity<InvoiceSequence>(db, 'invoice_sequences', invoiceSequencesFields)
});

const parseNumericInvoiceNumber = (value?: string | null): { numericValue: number; width: number } | undefined => {
  if (!value) return undefined;

  const normalized = value.trim();
  if (!numericInvoicePattern.test(normalized)) return undefined;

  const numericValue = Number(normalized);
  if (!Number.isSafeInteger(numericValue)) return undefined;

  return { numericValue, width: normalized.length };
};

const formatSequenceWithWidth = (nextSequence: number, width?: number) => {
  const raw = nextSequence.toString();
  if (!width || width <= raw.length) return raw;
  return raw.padStart(width, '0');
};

/** Reads the numbers already used. A `clientId` of `null` reads every client of the business. */
const getSequenceScopeStats = async (
  db: DatabaseAdapter,
  businessId: number,
  clientId: number | null,
  invoiceType: InvoiceType
): Promise<{ maxNumericValue: number; maxWidth: number; usedNumbers: Set<number> }> => {
  const rows =
    clientId === null
      ? await db.all<{ invoiceNumber: string | null }>(
          `SELECT "invoiceNumber" FROM invoices WHERE "businessId" = ? AND "invoiceType" = ?`,
          [businessId, invoiceType]
        )
      : await db.all<{ invoiceNumber: string | null }>(
          `SELECT "invoiceNumber" FROM invoices WHERE "businessId" = ? AND "clientId" = ? AND "invoiceType" = ?`,
          [businessId, clientId, invoiceType]
        );

  const usedNumbers = new Set<number>();
  let maxNumericValue = 0;
  let maxWidth = 0;

  for (const row of rows) {
    const parsed = parseNumericInvoiceNumber(row.invoiceNumber);
    if (!parsed) continue;

    usedNumbers.add(parsed.numericValue);
    maxNumericValue = Math.max(maxNumericValue, parsed.numericValue);
    maxWidth = Math.max(maxWidth, parsed.width);
  }

  return { maxNumericValue, maxWidth, usedNumbers };
};

type SequenceHandler = (data: InvoiceSequence, isUpdate?: boolean) => Promise<Response<number>>;

const getNumberingScope = async (db: DatabaseAdapter, businessId: number): Promise<InvoiceNumberingScope> => {
  const row = await db.get<{ invoiceNumberingScope: string | null }>(
    `SELECT "invoiceNumberingScope" FROM businesses WHERE "id" = ?`,
    [businessId]
  );
  return row?.invoiceNumberingScope === InvoiceNumberingScope.business
    ? InvoiceNumberingScope.business
    : InvoiceNumberingScope.client;
};

/**
 * Next number when all clients of a business share one sequence. The sequence rows stay per client; the business
 * counter is the highest of them, and never below the highest number already used plus one, so switching a
 * business from per-client numbering continues after its highest number instead of repeating one.
 */
const getBusinessSequenceState = async (
  db: DatabaseAdapter,
  businessId: number,
  invoiceType: InvoiceType
): Promise<{ nextSequence: number; maxWidth: number; hasHistory: boolean; usedNumbers: Set<number> }> => {
  const stored = await db.get<{ nextSequence: number | string | null }>(
    `SELECT MAX("nextSequence") AS "nextSequence" FROM invoice_sequences WHERE "businessId" = ? AND "invoiceType" = ?`,
    [businessId, invoiceType]
  );
  const storedNext = Number(stored?.nextSequence ?? 0);
  const stats = await getSequenceScopeStats(db, businessId, null, invoiceType);

  return {
    nextSequence: Math.max(storedNext, stats.maxNumericValue + 1, 1),
    maxWidth: stats.maxWidth,
    usedNumbers: stats.usedNumbers,
    hasHistory: storedNext > 0 || stats.maxNumericValue > 0
  };
};

/**
 * Saves the business counter on the client's own row, only ever moving it forward. The highest row is the
 * business counter, and a later switch back to per-client numbering continues after this client's last number.
 */
const saveBusinessSequence = async (
  db: DatabaseAdapter,
  handleSequences: SequenceHandler,
  data: { businessId: number; clientId: number; invoiceType: InvoiceType; nextSequence: number }
): Promise<Response<number>> => {
  const row = await db.get<InvoiceSequence>(
    `SELECT * FROM invoice_sequences WHERE "businessId" = ? AND "clientId" = ? AND "invoiceType" = ?`,
    [data.businessId, data.clientId, data.invoiceType]
  );

  if (!row) return handleSequences({ ...data } as InvoiceSequence);
  if (Number(row.nextSequence) >= data.nextSequence) return { success: true } as Response<number>;

  return handleSequences({ ...data, id: row.id } as InvoiceSequence, true);
};

const getScopedNextSequence = async (
  db: DatabaseAdapter,
  data: { businessId: number; clientId: number; invoiceNumber?: string; invoiceType: InvoiceType }
): Promise<{ nextSequence: number; paddingWidth?: number }> => {
  const stats = await getSequenceScopeStats(db, data.businessId, data.clientId, data.invoiceType);
  const parsedInvoiceNumber = parseNumericInvoiceNumber(data.invoiceNumber);

  const nextFromHistory = stats.maxNumericValue + 1;
  const nextFromInput = parsedInvoiceNumber ? parsedInvoiceNumber.numericValue + 1 : 1;
  const nextSequence = Math.max(nextFromHistory, nextFromInput, 1);

  const paddingWidth = Math.max(stats.maxWidth, parsedInvoiceNumber?.width ?? 0);

  return {
    nextSequence,
    paddingWidth: paddingWidth > 0 ? paddingWidth : undefined
  };
};

const processItems = async (
  db: DatabaseAdapter,
  handlers: {
    handleInvoiceItems: (data: InvoiceItemRow) => Promise<Response<number>>;
    handleInvoiceItemSnapshots: (data: InvoiceItemSnapshots) => Promise<Response<number>>;
  },
  parentInvoiceId: number,
  items?: InvoiceItemRow[] | null
) => {
  for (const item of items ?? []) {
    const r = await handlers.handleInvoiceItems({
      ...item,
      parentInvoiceId,
      customField: item.customField ? JSON.stringify(item.customField) : undefined
    } as unknown as InvoiceItemRow);
    if (!r.success) {
      await rollbackOrThrow(db);
      return r;
    }
    const newItemId = r.data;
    if (newItemId && item.invoiceItemSnapshot) {
      const ibs = await handlers.handleInvoiceItemSnapshots({
        ...item.invoiceItemSnapshot,
        parentInvoiceItemId: newItemId
      } as unknown as InvoiceItemSnapshots);
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return ibs;
      }
    }
  }
  return { success: true } as Response<number>;
};

const processPayments = async (
  db: DatabaseAdapter,
  handlers: { handleInvoicePayments: (data: InvoicePayment, isUpdate?: boolean) => Promise<Response<number>> },
  parentInvoiceId: number,
  payments?: InvoicePayment[] | null
) => {
  for (const payment of payments ?? []) {
    if (payment.id) {
      const existing = await db.get(`SELECT "id" FROM invoice_payments WHERE "id" = ?`, [payment.id]);
      if (existing) {
        const r = await handlers.handleInvoicePayments({ ...payment, parentInvoiceId } as InvoicePayment, true);
        if (!r.success) {
          await rollbackOrThrow(db);
          return r;
        }
        continue;
      }
    }

    const r = await handlers.handleInvoicePayments({ ...payment, parentInvoiceId } as InvoicePayment);
    if (!r.success) {
      await rollbackOrThrow(db);
      return r;
    }
  }
  return { success: true } as Response<number>;
};

const processAttachments = async (
  db: DatabaseAdapter,
  handlers: { handleAttachments: (data: InvoiceAttachment) => Promise<Response<number>> },
  parentInvoiceId: number,
  attachments?: InvoiceAttachment[] | null
) => {
  for (const attachment of attachments ?? []) {
    const r = await handlers.handleAttachments({ ...attachment, parentInvoiceId } as InvoiceAttachment);
    if (!r.success) {
      await rollbackOrThrow(db);
      return r;
    }
  }
  return { success: true } as Response<number>;
};

const processSequence = async (
  db: DatabaseAdapter,
  handlers: { handleSequences: (data: InvoiceSequence, isUpdate?: boolean) => Promise<Response<number>> },
  data: { clientId?: number; businessId?: number; invoiceNumber?: string; invoiceType?: InvoiceType }
) => {
  const { clientId, businessId, invoiceType } = data;
  if (clientId == undefined || businessId == undefined || !invoiceType) return { success: true } as Response<number>;

  if ((await getNumberingScope(db, businessId)) === InvoiceNumberingScope.business) {
    // The invoice is already saved, so the business state already counts its number.
    const { nextSequence } = await getBusinessSequenceState(db, businessId, invoiceType);
    const r = await saveBusinessSequence(db, handlers.handleSequences, {
      businessId,
      clientId,
      invoiceType,
      nextSequence
    });
    if (!r.success) {
      await rollbackOrThrow(db);
      return r;
    }
    return { success: true } as Response<number>;
  }

  const currentSequence = await db.get<InvoiceSequence>(
    `SELECT * FROM invoice_sequences WHERE "businessId" = ? and "clientId" = ? and "invoiceType" = ?`,
    [businessId, clientId, invoiceType]
  );

  if (currentSequence) {
    const r = await handlers.handleSequences(
      {
        id: currentSequence.id,
        businessId: currentSequence.businessId,
        clientId: currentSequence.clientId,
        nextSequence: Number(currentSequence.nextSequence) + 1,
        invoiceType: currentSequence.invoiceType
      } as InvoiceSequence,
      true
    );
    if (!r.success) {
      await rollbackOrThrow(db);
      return r;
    }
  } else {
    const sequenceData = await getScopedNextSequence(db, { ...data, clientId, businessId, invoiceType });
    const r = await handlers.handleSequences({
      businessId,
      clientId,
      nextSequence: sequenceData.nextSequence,
      invoiceType
    } as InvoiceSequence);
    if (!r.success) {
      await rollbackOrThrow(db);
      return r;
    }
  }

  return { success: true } as Response<number>;
};

const processSequenceOnUpdate = async (
  db: DatabaseAdapter,
  handlers: { handleSequences: (data: InvoiceSequence, isUpdate?: boolean) => Promise<Response<number>> },
  data: {
    previousInvoiceNumber?: string;
    previousClientId: number;
    previousBusinessId: number;
    invoiceNumber?: string;
    clientId: number;
    businessId: number;
    invoiceType: InvoiceType;
  }
) => {
  if (
    data.previousInvoiceNumber === data.invoiceNumber &&
    data.previousClientId === data.clientId &&
    data.previousBusinessId === data.businessId
  ) {
    return { success: true } as Response<number>;
  }

  const parsedInvoiceNumber = parseNumericInvoiceNumber(data.invoiceNumber);
  if (!parsedInvoiceNumber) {
    return { success: true } as Response<number>;
  }

  const currentSequence = await db.get<InvoiceSequence>(
    `SELECT * FROM invoice_sequences WHERE "businessId" = ? and "clientId" = ? and "invoiceType" = ?`,
    [data.businessId, data.clientId, data.invoiceType]
  );

  const desiredNextSequence = parsedInvoiceNumber.numericValue + 1;

  if (currentSequence) {
    if (Number(currentSequence.nextSequence) >= desiredNextSequence) {
      return { success: true } as Response<number>;
    }

    const r = await handlers.handleSequences(
      {
        id: currentSequence.id,
        businessId: currentSequence.businessId,
        clientId: currentSequence.clientId,
        nextSequence: desiredNextSequence,
        invoiceType: data.invoiceType
      } as InvoiceSequence,
      true
    );
    if (!r.success) {
      await rollbackOrThrow(db);
      return r;
    }
  } else {
    const r = await handlers.handleSequences({
      businessId: data.businessId,
      clientId: data.clientId,
      nextSequence: desiredNextSequence,
      invoiceType: data.invoiceType
    } as InvoiceSequence);
    if (!r.success) {
      await rollbackOrThrow(db);
      return r;
    }
  }

  return { success: true } as Response<number>;
};

const setPaidAtAndClosedAt = <T extends { status?: InvoiceStatus; paidAt?: string; closedAt?: string }>(
  invoice: T
): T => {
  const now = new Date().toISOString();
  if (invoice.status === InvoiceStatus.paid) {
    invoice.paidAt = now;
    invoice.closedAt = undefined;
  } else if (invoice.status === InvoiceStatus.closed) {
    invoice.closedAt = now;
    invoice.paidAt = undefined;
  } else {
    invoice.paidAt = undefined;
    invoice.closedAt = undefined;
  }

  return invoice;
};

const getBusinessDuplicateInvoiceNumber = async (
  db: DatabaseAdapter,
  handleSequences: SequenceHandler,
  data: {
    businessId: number;
    clientId: number;
    originalInvoiceNumber?: string;
    originalInvoiceType: InvoiceType;
    isQuotationConversion: boolean;
  }
): Promise<Response<string>> => {
  const { businessId, clientId, originalInvoiceNumber, originalInvoiceType, isQuotationConversion } = data;

  if (isQuotationConversion) {
    if (!originalInvoiceNumber) return { success: false };

    const parsedOriginalNumber = parseNumericInvoiceNumber(originalInvoiceNumber);
    if (!parsedOriginalNumber) return { success: true, data: originalInvoiceNumber };

    // Any client of the business may already hold the quote's number as an invoice number.
    const state = await getBusinessSequenceState(db, businessId, InvoiceType.invoice);
    const existingInvoice = state.usedNumbers.has(parsedOriginalNumber.numericValue);
    const invoiceNumber = existingInvoice ? state.nextSequence : parsedOriginalNumber.numericValue;

    const saved = await saveBusinessSequence(db, handleSequences, {
      businessId,
      clientId,
      invoiceType: InvoiceType.invoice,
      nextSequence: invoiceNumber + 1
    });
    if (!saved.success) return { success: false };

    return {
      success: true,
      data: existingInvoice
        ? formatSequenceWithWidth(invoiceNumber, Math.max(parsedOriginalNumber.width, state.maxWidth))
        : originalInvoiceNumber
    };
  }

  const state = await getBusinessSequenceState(db, businessId, originalInvoiceType);
  const saved = await saveBusinessSequence(db, handleSequences, {
    businessId,
    clientId,
    invoiceType: originalInvoiceType,
    nextSequence: state.nextSequence + 1
  });
  if (!saved.success) return { success: false };

  return {
    success: true,
    data: formatSequenceWithWidth(state.nextSequence, state.maxWidth > 0 ? state.maxWidth : undefined)
  };
};

const getDuplicateInvoiceNumber = async (
  db: DatabaseAdapter,
  handleSequences: SequenceHandler,
  data: {
    businessId: number;
    clientId: number;
    originalInvoiceNumber?: string;
    originalInvoiceType: InvoiceType;
    targetInvoiceType: InvoiceType;
  }
): Promise<Response<string>> => {
  const { businessId, clientId, originalInvoiceNumber, originalInvoiceType, targetInvoiceType } = data;
  const isQuotationConversion =
    originalInvoiceType === InvoiceType.quotation && targetInvoiceType === InvoiceType.invoice;

  if ((await getNumberingScope(db, businessId)) === InvoiceNumberingScope.business) {
    return getBusinessDuplicateInvoiceNumber(db, handleSequences, { ...data, isQuotationConversion });
  }

  if (isQuotationConversion) {
    if (!originalInvoiceNumber) return { success: false };

    const parsedOriginalNumber = parseNumericInvoiceNumber(originalInvoiceNumber);
    if (!parsedOriginalNumber) return { success: true, data: originalInvoiceNumber };

    const existingInvoice = await db.get<{ id: number }>(
      `SELECT "id" FROM invoices WHERE "businessId" = ? AND "clientId" = ? AND "invoiceType" = ? AND "invoiceNumber" = ?`,
      [businessId, clientId, InvoiceType.invoice, originalInvoiceNumber]
    );
    const invoiceSequence = await db.get<InvoiceSequence>(
      `SELECT * FROM invoice_sequences WHERE "businessId" = ? AND "clientId" = ? AND "invoiceType" = ?`,
      [businessId, clientId, InvoiceType.invoice]
    );
    const invoiceNumber = existingInvoice
      ? Math.max(Number(invoiceSequence?.nextSequence ?? 1), parsedOriginalNumber.numericValue + 1)
      : parsedOriginalNumber.numericValue;
    const nextSequence = invoiceNumber + 1;

    if (invoiceSequence) {
      if (Number(invoiceSequence.nextSequence) < nextSequence) {
        const result = await handleSequences(
          {
            id: invoiceSequence.id,
            businessId,
            clientId,
            nextSequence,
            invoiceType: InvoiceType.invoice
          } as InvoiceSequence,
          true
        );
        if (!result.success) return { success: false };
      }
    } else {
      const result = await handleSequences({
        businessId,
        clientId,
        nextSequence,
        invoiceType: InvoiceType.invoice
      } as InvoiceSequence);
      if (!result.success) return { success: false };
    }

    const width = existingInvoice
      ? Math.max(
          parsedOriginalNumber.width,
          invoiceSequence ? (await getSequenceScopeStats(db, businessId, clientId, InvoiceType.invoice)).maxWidth : 0
        )
      : parsedOriginalNumber.width;

    return {
      success: true,
      data: existingInvoice ? formatSequenceWithWidth(invoiceNumber, width) : originalInvoiceNumber
    };
  }

  const sequenceRow = await db.get<InvoiceSequence>(
    `SELECT * FROM invoice_sequences WHERE "businessId" = ? AND "clientId" = ? AND "invoiceType" = ?`,
    [businessId, clientId, originalInvoiceType]
  );

  if (sequenceRow) {
    const nextSequence = Number(sequenceRow.nextSequence);
    const { maxWidth } = await getSequenceScopeStats(db, businessId, clientId, originalInvoiceType);
    const result = await handleSequences(
      {
        id: sequenceRow.id,
        businessId: sequenceRow.businessId,
        clientId: sequenceRow.clientId,
        nextSequence: nextSequence + 1,
        invoiceType: sequenceRow.invoiceType
      } as InvoiceSequence,
      true
    );
    if (!result.success) return { success: false };
    return { success: true, data: formatSequenceWithWidth(nextSequence, maxWidth > 0 ? maxWidth : undefined) };
  }

  const sequenceData = await getScopedNextSequence(db, {
    businessId,
    clientId,
    invoiceNumber: originalInvoiceNumber,
    invoiceType: originalInvoiceType
  });
  const result = await handleSequences({
    businessId,
    clientId,
    nextSequence: sequenceData.nextSequence + 1,
    invoiceType: originalInvoiceType
  } as InvoiceSequence);
  if (!result.success) return { success: false };

  return { success: true, data: formatSequenceWithWidth(sequenceData.nextSequence, sequenceData.paddingWidth) };
};

const getInvoices = async (db: DatabaseAdapter, options: GetInvoicesOptions) => {
  const { id, type, filter } = options;

  const whereClause = filter
    ? getWhereClauseFromFilters({
        filters: filter,
        businessNameSnapshotColumn: 'ibs."businessName"',
        clientNameSnapshotColumn: 'ics."clientName"',
        archivedColumn: 'i."isArchived"',
        issuedAtColumn: 'i."issuedAt"',
        statusColumn: 'i."status"'
      })
    : '';

  const conditions: string[] = [];
  if (id) conditions.push(`i."id" = ${id}`);
  if (type) conditions.push(`i."invoiceType" = '${type}'`);
  if (whereClause) conditions.push(whereClause);
  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const invoicesSql = `
        SELECT i.*, c."format" as "currencyFormat"
        FROM invoices i
        INNER JOIN currencies as c on c."id" = i."currencyId"
        INNER JOIN invoice_business_snapshots as ibs on ibs."parentInvoiceId" = i."id"
        INNER JOIN invoice_client_snapshots as ics on ics."parentInvoiceId" = i."id"
        ${whereSql}
        ORDER BY i."createdAt" DESC
      `;
  const invoices = await db.all<InvoiceRow>(invoicesSql);

  const invoiceIds = invoices.map(i => i.id) as number[];

  if (invoiceIds.length === 0) {
    return [];
  }

  const placeholders = invoiceIds.map(() => '?').join(', ');

  const [
    invoicePayments,
    invoiceItems,
    invoiceAttachments,
    invoiceBusinessSnapshots,
    invoiceClientSnapshots,
    invoiceCurrencySnapshots,
    invoiceCustomization,
    invoiceStyleProfileSnapshots,
    invoiceBankSnapshots,
    invoiceLayoutSnapshots
  ] = await Promise.all([
    db.all<InvoicePayment>(`SELECT * FROM invoice_payments WHERE "parentInvoiceId" IN (${placeholders})`, invoiceIds),
    db.all<InvoiceItemRow>(`SELECT * FROM invoice_items WHERE "parentInvoiceId" IN (${placeholders})`, invoiceIds),
    db.all<InvoiceAttachment>(`SELECT * FROM attachments WHERE "parentInvoiceId" IN (${placeholders})`, invoiceIds),
    db.all<InvoiceBusinessSnapshots>(
      `SELECT * FROM invoice_business_snapshots WHERE "parentInvoiceId" IN (${placeholders})`,
      invoiceIds
    ),
    db.all<InvoiceClientSnapshots>(
      `SELECT * FROM invoice_client_snapshots WHERE "parentInvoiceId" IN (${placeholders})`,
      invoiceIds
    ),
    db.all<InvoiceCurrencySnapshots>(
      `SELECT * FROM invoice_currency_snapshots WHERE "parentInvoiceId" IN (${placeholders})`,
      invoiceIds
    ),
    db.all<InvoiceCustomizationRow>(
      `SELECT * FROM invoice_customizations WHERE "parentInvoiceId" IN (${placeholders})`,
      invoiceIds
    ),
    db.all<InvoiceStyleProfileSnapshots>(
      `SELECT * FROM invoice_style_profile_snapshots WHERE "parentInvoiceId" IN (${placeholders})`,
      invoiceIds
    ),
    db.all<InvoiceBankSnapshots>(
      `SELECT * FROM invoice_bank_snapshots WHERE "parentInvoiceId" IN (${placeholders})`,
      invoiceIds
    ),
    db.all<InvoiceLayoutSnapshotRow>(
      `SELECT * FROM invoice_layout_snapshots WHERE "parentInvoiceId" IN (${placeholders})`,
      invoiceIds
    )
  ]);

  const invoiceItemIds = invoiceItems.map(i => i.id) as number[];
  const placeholdersItems = invoiceItemIds.map(() => '?').join(', ');
  const invoiceItemSnapshots = invoiceItemIds.length
    ? await db.all<InvoiceItemSnapshots>(
        `SELECT sps.* FROM invoice_item_snapshots as sps WHERE "parentInvoiceItemId" IN (${placeholdersItems})`,
        invoiceItemIds
      )
    : [];

  return invoices.map(invoice => {
    const specificCustomization = invoiceCustomization.find(p => p.parentInvoiceId === invoice.id);
    const layoutSnapshot = invoiceLayoutSnapshots.find(snapshot => snapshot.parentInvoiceId === invoice.id);

    return {
      ...invoice,
      invoicePayments: invoicePayments.filter(p => p.parentInvoiceId === invoice.id),
      invoiceItems: invoiceItems
        .filter(p => p.parentInvoiceId === invoice.id)
        .map(p => {
          return {
            ...p,
            invoiceItemSnapshot: invoiceItemSnapshots.find(iis => iis.parentInvoiceItemId === p.id),
            customField: p.customField && typeof p.customField === 'string' ? JSON.parse(p.customField) : p.customField
          };
        }),
      invoiceAttachments: invoiceAttachments.filter(p => p.parentInvoiceId === invoice.id),
      invoiceBankSnapshot: invoiceBankSnapshots.find(p => p.parentInvoiceId === invoice.id),
      invoiceBusinessSnapshot: invoiceBusinessSnapshots.find(p => p.parentInvoiceId === invoice.id),
      invoiceClientSnapshot: invoiceClientSnapshots.find(p => p.parentInvoiceId === invoice.id),
      invoiceCurrencySnapshot: invoiceCurrencySnapshots.find(p => p.parentInvoiceId === invoice.id),
      invoiceCustomization: specificCustomization
        ? {
            ...specificCustomization,
            pdfTexts:
              specificCustomization.pdfTexts && typeof specificCustomization.pdfTexts === 'string'
                ? JSON.parse(specificCustomization.pdfTexts)
                : specificCustomization.pdfTexts,
            fieldSortOrders:
              specificCustomization.fieldSortOrders && typeof specificCustomization.fieldSortOrders === 'string'
                ? JSON.parse(specificCustomization.fieldSortOrders)
                : specificCustomization.fieldSortOrders
          }
        : specificCustomization,
      invoiceLayoutSnapshot: layoutSnapshot
        ? {
            ...layoutSnapshot,
            layoutSchema:
              typeof layoutSnapshot.layoutSchema === 'string'
                ? JSON.parse(layoutSnapshot.layoutSchema)
                : layoutSnapshot.layoutSchema
          }
        : undefined,
      invoiceStyleProfileSnapshot: invoiceStyleProfileSnapshots.find(p => p.parentInvoiceId === invoice.id)
    };
  });
};

export const getInvoiceXML = async (db: DatabaseAdapter, data: { invoiceId: number; einvoice: EInvoice }) => {
  const { invoiceId, einvoice } = data;
  const invoiceResult = await getInvoices(db, { id: invoiceId });

  if (invoiceResult.length <= 0) {
    throw new Error('error.invoiceNotFound');
  }

  const invoice = invoiceResult[0];
  const xmlData = generateInvoiceXML(einvoice, invoice);

  return { success: true, data: xmlData };
};

export const getNextSequence = async (
  db: DatabaseAdapter,
  data: { businessId: number; clientId: number; invoiceType: InvoiceType }
): Promise<Response<NextSequenceData | undefined>> => {
  if ((await getNumberingScope(db, data.businessId)) === InvoiceNumberingScope.business) {
    const state = await getBusinessSequenceState(db, data.businessId, data.invoiceType);
    if (!state.hasHistory) return { success: true, data: undefined };

    return {
      success: true,
      data: {
        nextSequence: state.nextSequence,
        formattedSequence: formatSequenceWithWidth(state.nextSequence, state.maxWidth > 0 ? state.maxWidth : undefined)
      }
    };
  }

  const currentSequence = await db.get<InvoiceSequence>(
    `SELECT * FROM invoice_sequences WHERE "businessId" = ? and "clientId" = ? and "invoiceType" = ?`,
    [data.businessId, data.clientId, data.invoiceType]
  );

  if (!currentSequence) {
    return { success: true, data: undefined };
  }

  const nextSequence = Number(currentSequence.nextSequence);
  const { maxWidth } = await getSequenceScopeStats(db, data.businessId, data.clientId, data.invoiceType);

  return {
    success: true,
    data: {
      nextSequence,
      formattedSequence: formatSequenceWithWidth(nextSequence, maxWidth > 0 ? maxWidth : undefined)
    }
  };
};

export const getCustomHeaders = async (db: DatabaseAdapter, type: 'invoice' | 'quotation') => {
  const rows = await db.all<{ customField: string | null }>(
    `
    SELECT ii."customField"
      FROM invoice_items ii
      INNER JOIN invoices as i on i."id" = ii."parentInvoiceId"
      WHERE i."invoiceType" = ?
      GROUP BY ii."customField"
    `,
    [type]
  );
  const headersMeta: CustomFieldMeta[] = [];
  rows.map(row => {
    const parsed = row.customField ? (JSON.parse(row.customField) as CustomField) : null;
    if (parsed && !headersMeta.some(h => h.header === parsed.header)) {
      headersMeta.push({
        header: parsed.header,
        sortOrder: parsed.sortOrder,
        alignment: parsed.alignment
      });
    }
  });
  return { success: true, data: headersMeta };
};

export const getAllInvoices = async (db: DatabaseAdapter, type?: 'invoice' | 'quotation', filter?: FilterData[]) => {
  const finalInvoices = await getInvoices(db, { type, filter });
  return { success: true, data: finalInvoices };
};

export const deleteInvoice = async (db: DatabaseAdapter, id: number) => {
  try {
    await db.run('DELETE FROM invoices WHERE "id" = ?;', [id]);
    return { success: true };
  } catch (error) {
    return { success: false, ...mapDatabaseError(error, db.type) };
  }
};

const sqliteInvoiceWrites = new WeakMap<DatabaseAdapter, Promise<void>>();

const runInvoiceWrite = async <T>(db: DatabaseAdapter, write: (connection: DatabaseAdapter) => Promise<T>) => {
  if (db.withTransactionConnection) return db.withTransactionConnection(write);
  if (db.type !== DatabaseType.sqlite) return write(db);

  // SQLite cannot overlap transactions on a single connection.
  const previous = sqliteInvoiceWrites.get(db);
  let release!: () => void;
  const queued = new Promise<void>(resolve => {
    release = resolve;
  });
  sqliteInvoiceWrites.set(db, queued);
  await previous;
  try {
    return await write(db);
  } finally {
    release();
    if (sqliteInvoiceWrites.get(db) === queued) sqliteInvoiceWrites.delete(db);
  }
};

const beginInvoiceWrite = (db: DatabaseAdapter) =>
  db.run(db.type === DatabaseType.sqlite ? 'BEGIN IMMEDIATE' : 'BEGIN');

const lockInvoiceBusiness = async (db: DatabaseAdapter, businessId?: number) => {
  if (db.type === DatabaseType.postgre && businessId != undefined) {
    await db.get('SELECT "id" FROM businesses WHERE "id" = ? FOR UPDATE', [businessId]);
  }
};

// Reads an invoice for a write that depends on its business, client or number. Another writer can change them while
// this one waits for the business lock, so the row is read again, and locked, once the lock is held. Locks are always
// taken business first, then invoice: if the invoice moved to another business meanwhile, start over with that one.
const lockInvoice = async (db: DatabaseAdapter, id: number, targetBusinessId?: number): Promise<InvoiceRow | null> => {
  const sql = 'SELECT * FROM invoices WHERE "id" = ?';
  let invoice = await db.get<InvoiceRow>(sql, [id]);
  if (db.type !== DatabaseType.postgre) return invoice;

  while (invoice) {
    const businessId = targetBusinessId ?? invoice.businessId;
    await lockInvoiceBusiness(db, businessId);
    invoice = await db.get<InvoiceRow>(`${sql} FOR UPDATE`, [id]);
    if (!invoice || businessId === (targetBusinessId ?? invoice.businessId)) return invoice;
    await db.run('ROLLBACK');
    await beginInvoiceWrite(db);
  }
  return null;
};

const addInvoiceOnConnection = async (db: DatabaseAdapter, data: InvoiceAdd) => {
  const {
    handleInvoice,
    handleInvoiceBankSnapshots,
    handleInvoiceBusinessSnapshots,
    handleInvoiceClientSnapshots,
    handleInvoiceCurrencySnapshots,
    handleInvoiceCustomization,
    handleInvoiceStyleProfileSnapshots,
    handleInvoiceLayoutSnapshots,
    handleInvoiceItemSnapshots,
    handleInvoicePayments,
    handleInvoiceItems,
    handleAttachments,
    handleSequences
  } = createInvoiceHandlers(db);

  let transactionStarted = false;
  try {
    await beginInvoiceWrite(db);
    transactionStarted = true;

    await lockInvoiceBusiness(db, data.businessId);
    if (
      data.useSuggestedInvoiceNumber &&
      data.businessId != undefined &&
      data.invoiceType &&
      (await getNumberingScope(db, data.businessId)) === InvoiceNumberingScope.business
    ) {
      const state = await getBusinessSequenceState(db, data.businessId, data.invoiceType);
      const suggestedWidth = parseNumericInvoiceNumber(data.invoiceNumber)?.width ?? 0;
      data = {
        ...data,
        invoiceNumber: formatSequenceWithWidth(state.nextSequence, Math.max(state.maxWidth, suggestedWidth))
      };
    }

    const formatedData = setPaidAtAndClosedAt(data);

    const result = await handleInvoice(formatedData);

    if (!result.success || result.data == undefined) {
      await rollbackOrThrow(db);
      return { success: false, key: result.key };
    }

    const newId = result.data;
    if (data.styleProfilesId != undefined && data.invoiceStyleProfileSnapshot) {
      const ibs = await handleInvoiceStyleProfileSnapshots({
        ...data.invoiceStyleProfileSnapshot,
        parentInvoiceId: newId
      });
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.invoiceCustomization) {
      const ibs = await handleInvoiceCustomization({
        ...data.invoiceCustomization,
        showItemDescriptions: data.invoiceCustomization.showItemDescriptions ?? false,
        parentInvoiceId: newId,
        fieldSortOrders: JSON.stringify(data.invoiceCustomization.fieldSortOrders),
        pdfTexts: JSON.stringify(data.invoiceCustomization.pdfTexts)
      });
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.currencyId != undefined && data.invoiceCurrencySnapshot) {
      const ibs = await handleInvoiceCurrencySnapshots({
        ...data.invoiceCurrencySnapshot,
        parentInvoiceId: newId
      });
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.bankId != undefined && data.invoiceBankSnapshot) {
      const ibs = await handleInvoiceBankSnapshots({
        ...data.invoiceBankSnapshot,
        parentInvoiceId: newId
      });
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.businessId != undefined && data.invoiceBusinessSnapshot) {
      const ibs = await handleInvoiceBusinessSnapshots({
        ...data.invoiceBusinessSnapshot,
        parentInvoiceId: newId
      });
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.layoutId != undefined && data.invoiceLayoutSnapshot) {
      const ibs = await handleInvoiceLayoutSnapshots({
        ...serializeLayoutSnapshot(data.invoiceLayoutSnapshot),
        parentInvoiceId: newId
      });
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.clientId != undefined && data.invoiceClientSnapshot) {
      const ibs = await handleInvoiceClientSnapshots({
        ...data.invoiceClientSnapshot,
        parentInvoiceId: newId
      });
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }

    const itemsResult = await processItems(
      db,
      { handleInvoiceItems, handleInvoiceItemSnapshots },
      newId,
      data.invoiceItems
    );
    if (!itemsResult.success) {
      return { success: false, key: itemsResult.key, message: itemsResult.message };
    }

    const paymentsResult = await processPayments(db, { handleInvoicePayments }, newId, data.invoicePayments);
    if (!paymentsResult.success) {
      return { success: false, key: paymentsResult.key, message: paymentsResult.message };
    }

    const attachmentsResult = await processAttachments(db, { handleAttachments }, newId, data.invoiceAttachments);
    if (!attachmentsResult.success) {
      return { success: false, key: attachmentsResult.key, message: attachmentsResult.message };
    }

    const resultSequence = await processSequence(
      db,
      { handleSequences },
      {
        clientId: data.clientId,
        businessId: data.businessId,
        invoiceNumber: data.invoiceNumber,
        invoiceType: data.invoiceType
      }
    );
    if (!resultSequence.success) {
      return { success: false, key: resultSequence.key, message: resultSequence.message };
    }

    const newResult = await getInvoices(db, { id: newId });
    await db.run('COMMIT');
    return { success: true, data: newResult.length > 0 ? newResult[0] : newResult };
  } catch (error) {
    if (transactionStarted) await rollbackOrThrow(db);
    return { success: false, ...mapDatabaseError(error, db.type) };
  }
};

const updateInvoiceOnConnection = async (db: DatabaseAdapter, data: InvoiceUpdate) => {
  const {
    handleInvoice,
    handleInvoicePayments,
    handleAttachments,
    handleInvoiceBusinessSnapshots,
    handleInvoiceBankSnapshots,
    handleInvoiceStyleProfileSnapshots,
    handleInvoiceClientSnapshots,
    handleInvoiceCurrencySnapshots,
    handleInvoiceCustomization,
    handleInvoiceItems,
    handleInvoiceItemSnapshots,
    handleSequences,
    handleInvoiceLayoutSnapshots
  } = createInvoiceHandlers(db);

  let transactionStarted = false;
  try {
    await beginInvoiceWrite(db);
    transactionStarted = true;

    const currentInvoice = data.id == undefined ? null : await lockInvoice(db, data.id, data.businessId);
    if (!currentInvoice) {
      await rollbackOrThrow(db);
      return { success: false, key: 'error.invoiceNotFound' };
    }

    const formatedData = setPaidAtAndClosedAt(data);

    const result = await handleInvoice(formatedData, true);
    if (!result.success || !data.id) {
      await rollbackOrThrow(db);
      return { success: false, key: result.key };
    }

    if (data.styleProfilesId != undefined && data.invoiceStyleProfileSnapshot) {
      const ibs = await handleInvoiceStyleProfileSnapshots(
        {
          ...data.invoiceStyleProfileSnapshot,
          parentInvoiceId: data.id
        },
        data.invoiceStyleProfileSnapshot.id != undefined
      );
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.invoiceCustomization) {
      const ibs = await handleInvoiceCustomization(
        {
          ...data.invoiceCustomization,
          showItemDescriptions: data.invoiceCustomization.showItemDescriptions ?? false,
          parentInvoiceId: data.id,
          fieldSortOrders: JSON.stringify(data.invoiceCustomization.fieldSortOrders),
          pdfTexts: JSON.stringify(data.invoiceCustomization.pdfTexts)
        },
        data.invoiceCustomization.id != undefined
      );
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.currencyId != undefined && data.invoiceCurrencySnapshot) {
      const ibs = await handleInvoiceCurrencySnapshots(
        {
          ...data.invoiceCurrencySnapshot,
          parentInvoiceId: data.id
        },
        data.invoiceCurrencySnapshot.id != undefined
      );
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.bankId != undefined && data.invoiceBankSnapshot) {
      const ibs = await handleInvoiceBankSnapshots(
        {
          ...data.invoiceBankSnapshot,
          parentInvoiceId: data.id
        },
        data.invoiceBankSnapshot.id != undefined
      );
      if (!ibs.success) {
        await rollbackOrThrow(db);
        return { success: false, key: ibs.key, message: ibs.message };
      }
    } else if (data.bankId == undefined) {
      // Bank was cleared from the invoice; drop the stale snapshot row.
      await db.run('DELETE FROM invoice_bank_snapshots WHERE "parentInvoiceId" = ?;', [data.id]);
    }
    if (data.businessId != undefined && data.invoiceBusinessSnapshot) {
      const ibs = await handleInvoiceBusinessSnapshots(
        {
          ...data.invoiceBusinessSnapshot,
          parentInvoiceId: data.id
        },
        data.invoiceBusinessSnapshot.id != undefined
      );
      if (!ibs.success) {
        try {
          await db.run('ROLLBACK');
        } catch {
          throw new Error(`error.rollbackFailed`);
        }
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.clientId != undefined && data.invoiceClientSnapshot) {
      const ibs = await handleInvoiceClientSnapshots(
        {
          ...data.invoiceClientSnapshot,
          parentInvoiceId: data.id
        },
        data.invoiceClientSnapshot.id != undefined
      );
      if (!ibs.success) {
        try {
          await db.run('ROLLBACK');
        } catch {
          throw new Error(`error.rollbackFailed`);
        }
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }
    if (data.layoutId != undefined && data.invoiceLayoutSnapshot) {
      const ibs = await handleInvoiceLayoutSnapshots(
        {
          ...serializeLayoutSnapshot(data.invoiceLayoutSnapshot),
          parentInvoiceId: data.id
        },
        data.invoiceLayoutSnapshot.id != undefined
      );
      if (!ibs.success) {
        try {
          await db.run('ROLLBACK');
        } catch {
          throw new Error(`error.rollbackFailed`);
        }
        return { success: false, key: ibs.key, message: ibs.message };
      }
    }

    await db.run('DELETE FROM invoice_items WHERE "parentInvoiceId" = ?;', [data.id]);

    const itemsResult = await processItems(
      db,
      { handleInvoiceItems, handleInvoiceItemSnapshots },
      data.id,
      data.invoiceItems
    );
    if (!itemsResult.success) {
      return { success: false, key: itemsResult.key, message: itemsResult.message };
    }

    const ids = (data.invoicePayments ?? []).map(p => p.id).filter(Boolean);
    if (ids.length > 0) {
      await db.run(
        `DELETE FROM invoice_payments WHERE "parentInvoiceId" = ? AND "id" NOT IN (${ids.map(() => '?').join(',')})`,
        [data.id, ...ids]
      );
    } else {
      await db.run(`DELETE FROM invoice_payments WHERE "parentInvoiceId" = ?`, [data.id]);
    }

    const paymentsResult = await processPayments(db, { handleInvoicePayments }, data.id, data.invoicePayments);
    if (!paymentsResult.success) {
      return { success: false, key: paymentsResult.key, message: paymentsResult.message };
    }

    await db.run('DELETE FROM attachments WHERE "parentInvoiceId" = ?;', [data.id]);
    const attachmentsResult = await processAttachments(db, { handleAttachments }, data.id, data.invoiceAttachments);
    if (!attachmentsResult.success) {
      return { success: false, key: attachmentsResult.key, message: attachmentsResult.message };
    }

    const resultSequence = await processSequenceOnUpdate(
      db,
      { handleSequences },
      {
        previousInvoiceNumber: currentInvoice.invoiceNumber,
        previousClientId: currentInvoice.clientId,
        previousBusinessId: currentInvoice.businessId,
        invoiceNumber: data.invoiceNumber,
        clientId: data.clientId ?? currentInvoice.clientId,
        businessId: data.businessId ?? currentInvoice.businessId,
        invoiceType: data.invoiceType ?? currentInvoice.invoiceType
      }
    );
    if (!resultSequence.success) {
      return { success: false, key: resultSequence.key, message: resultSequence.message };
    }

    const newResult = await getInvoices(db, { id: data.id });
    await db.run('COMMIT');
    return { success: true, data: newResult.length > 0 ? newResult[0] : newResult };
  } catch (error) {
    if (transactionStarted) await rollbackOrThrow(db);
    return { success: false, ...mapDatabaseError(error, db.type) };
  }
};

const duplicateInvoiceOnConnection = async (
  db: DatabaseAdapter,
  invoiceId: number,
  invoiceType: 'quotation' | 'invoice'
) => {
  let transactionStarted = false;
  try {
    await beginInvoiceWrite(db);
    transactionStarted = true;

    const original = await lockInvoice(db, invoiceId);

    if (!original) {
      await rollbackOrThrow(db);
      return { success: false };
    }

    const businessId = Number(original.businessId);
    const clientId = Number(original.clientId);
    const originalInvoiceNumber = typeof original.invoiceNumber === 'string' ? original.invoiceNumber : undefined;

    let convertedFromQuotationId: number | null = original.convertedFromQuotationId as number | null;
    const status: string = InvoiceStatus.unpaid;
    const isQuotationConversion = original.invoiceType === 'quotation' && invoiceType === 'invoice';
    if (isQuotationConversion) {
      convertedFromQuotationId = original.id as number;
      await db.run(`UPDATE invoices SET "status" = 'closed' WHERE "id" = ?;`, [original.id as number]);
    }

    const handleSequences = handleEntity<InvoiceSequence>(db, 'invoice_sequences', invoiceSequencesFields);
    const numberResult = await getDuplicateInvoiceNumber(db, handleSequences, {
      businessId,
      clientId,
      originalInvoiceNumber,
      originalInvoiceType: original.invoiceType as InvoiceType,
      targetInvoiceType: invoiceType as InvoiceType
    });
    if (!numberResult.success || numberResult.data === undefined) {
      await rollbackOrThrow(db);
      return { success: false };
    }
    const newInvoiceNumber = numberResult.data;

    const insertInvoiceSQL = `
        INSERT INTO invoices (
          "invoiceType", "convertedFromQuotationId", "businessId", "clientId", "currencyId",
          "issuedAt", "dueDate", "invoiceNumber", "orderNumber", "isArchived", "status", "customerNotes",
          "thanksNotes", "termsConditionNotes", "discountName", "language", 
          "discountType", "discountAmountCents", "discountPercent", "shippingFeeCents",
          "invoicePrefix", "invoiceSuffix", "taxName", "taxRate", "taxType", "signatureData",
          "signatureSize", "signatureType", "signatureName", "styleProfilesId", "bankId", 
          "surchargeName", "surchargeAmountCents", "surchargePercent", "surchargeType", "layoutId"
        )
        SELECT
          ?, ?, "businessId", "clientId", "currencyId",
          ${getDefaultValue("(datetime('now'))", db.type)},  
          CASE 
            WHEN "dueDate" IS NULL THEN NULL
            ELSE ${getDefaultValue("date('now','start of month','+2 months','-1 day')", db.type)}
            END, ?, "orderNumber", 0, ?, "customerNotes",
          "thanksNotes", "termsConditionNotes", "discountName", "language", 
          "discountType", "discountAmountCents", "discountPercent", "shippingFeeCents",
          "invoicePrefix", "invoiceSuffix", "taxName", "taxRate", "taxType", "signatureData",
          "signatureSize", "signatureType", "signatureName", "styleProfilesId", "bankId",
          "surchargeName", "surchargeAmountCents", "surchargePercent", "surchargeType", "layoutId"
        FROM invoices WHERE "id" = ?
      `;

    let duplicatedRowID: number | void = await db.run(
      insertInvoiceSQL,
      [invoiceType, convertedFromQuotationId, newInvoiceNumber, status, invoiceId],
      true
    );
    duplicatedRowID = typeof duplicatedRowID === 'number' ? duplicatedRowID : -1;

    const duplicateSnapshot = async (table: string, columns: string[]) => {
      const columnList = columns.map(c => `"${c}"`).join(', ');

      const sql = `
        INSERT INTO ${table} ("parentInvoiceId", ${columnList})
        SELECT ?, ${columnList}
        FROM ${table}
        WHERE "parentInvoiceId" = ?;
      `;

      await db.run(sql, [duplicatedRowID, invoiceId]);
    };

    await duplicateSnapshot('invoice_bank_snapshots', [
      'name',
      'bankName',
      'accountNumber',
      'swiftCode',
      'address',
      'branchCode',
      'type',
      'routingNumber',
      'accountHolder',
      'sortOrder',
      'upiCode',
      'qrCode',
      'qrCodeFileSize',
      'qrCodeFileType',
      'qrCodeFileName'
    ]);
    await duplicateSnapshot('invoice_business_snapshots', [
      'businessName',
      'businessShortName',
      'businessAddress',
      'businessRole',
      'businessEmail',
      'businessPhone',
      'businessAdditional',
      'businessVatCode',
      'businessPeppolEndpointId',
      'businessCountryCode',
      'businessCode',
      'businessPeppolEndpointSchemeId',
      // Legacy payment info. New payment info is via Bank
      // 'businessPaymentInformation',
      'businessLogo',
      'businessFileSize',
      'businessFileType',
      'businessFileName'
    ]);
    await duplicateSnapshot('invoice_client_snapshots', [
      'clientName',
      'clientAddress',
      'clientEmail',
      'clientPhone',
      'clientCode',
      'clientVatCode',
      'clientPeppolEndpointId',
      'clientCountryCode',
      'clientPeppolEndpointSchemeId',
      'clientBuyerReference',
      'clientAdditional'
    ]);
    await duplicateSnapshot('invoice_currency_snapshots', ['currencyCode', 'currencySymbol', 'currencySubunit']);
    await duplicateSnapshot('invoice_customizations', [
      'color',
      'logoSize',
      'fontSize',
      'fontFamily',
      'tableHeaderStyle',
      'tableRowStyle',
      'pageFormat',
      'labelUpperCase',
      'watermarkFileName',
      'watermarkFileType',
      'watermarkFileSize',
      'watermarkFileData',
      'paidWatermarkFileName',
      'paidWatermarkFileType',
      'paidWatermarkFileSize',
      'paidWatermarkFileData',
      'showQuantity',
      'showUnit',
      'showRowNo',
      'showItemDescriptions',
      'fieldSortOrders',
      'pdfTexts'
    ]);
    await duplicateSnapshot('invoice_style_profile_snapshots', ['styleProfileName']);
    await duplicateSnapshot('invoice_layout_snapshots', ['layoutSchema']);

    await db.run(
      `INSERT INTO invoice_items (
        "parentInvoiceId", "itemId", "quantity", "taxRate", "taxType",
        "discountType", "discountAmountCents", "discountPercent", "customField"
       )
       SELECT ?, "itemId", "quantity", "taxRate", "taxType",
        "discountType", "discountAmountCents", "discountPercent", "customField"
       FROM invoice_items WHERE "parentInvoiceId" = ?;`,
      [duplicatedRowID, invoiceId]
    );

    await db.run(
      `INSERT INTO invoice_item_snapshots (
        "parentInvoiceItemId",
        "itemName",
        "itemDescription",
        "unitPriceCents",
        "unitName"
      )
      SELECT
        "newItems"."id",
        snap."itemName",
        snap."itemDescription",
        snap."unitPriceCents",
        snap."unitName"
      FROM invoice_item_snapshots AS snap
      JOIN invoice_items AS "oldItems"
        ON snap."parentInvoiceItemId" = "oldItems"."id"
      JOIN invoice_items AS "newItems"
       ON "newItems"."itemId" = "oldItems"."itemId"
       AND "newItems"."parentInvoiceId" = ?
      WHERE "oldItems"."parentInvoiceId" = ?;`,
      [duplicatedRowID, invoiceId]
    );

    await db.run(
      `INSERT INTO attachments ("parentInvoiceId", "fileName", "fileType", "fileSize", "data")
       SELECT ?, "fileName", "fileType", "fileSize", "data" FROM attachments WHERE "parentInvoiceId" = ?;`,
      [duplicatedRowID, invoiceId]
    );

    let duplicated = [];
    if (isQuotationConversion) {
      duplicated = await getInvoices(db, { id: original.id as number });
    } else {
      duplicated = await getInvoices(db, { id: duplicatedRowID });
    }
    await db.run('COMMIT');
    return { success: true, data: duplicated.length > 0 ? duplicated[0] : duplicated };
  } catch (error) {
    if (transactionStarted) await rollbackOrThrow(db);
    return { success: false, ...mapDatabaseError(error, db.type) };
  }
};

export const addInvoice = (db: DatabaseAdapter, data: InvoiceAdd) =>
  runInvoiceWrite(db, connection => addInvoiceOnConnection(connection, data));

export const updateInvoice = (db: DatabaseAdapter, data: InvoiceUpdate) =>
  runInvoiceWrite(db, connection => updateInvoiceOnConnection(connection, data));

export const duplicateInvoice = (db: DatabaseAdapter, invoiceId: number, invoiceType: 'quotation' | 'invoice') =>
  runInvoiceWrite(db, connection => duplicateInvoiceOnConnection(connection, invoiceId, invoiceType));
