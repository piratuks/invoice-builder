import type { DatabaseAdapter } from '../types/DatabaseAdapter';
import { getTableColumns } from '../utils/dbHelper';

const addColumns = async (db: DatabaseAdapter, table: string, definitions: Record<string, string>) => {
  const columns = await getTableColumns(db, table);

  for (const [name, definition] of Object.entries(definitions)) {
    if (!columns.some(column => column.name === name)) {
      await db.run(`ALTER TABLE "${table}" ADD COLUMN "${name}" ${definition}`);
    }
  }
};

export const up = async (db: DatabaseAdapter): Promise<void> => {
  await addColumns(db, 'businesses', {
    commercialRegisterNumber: 'TEXT',
    taxIdentificationNumber: 'TEXT',
    statisticalIdentificationNumber: 'TEXT',
    taxArticleNumber: 'TEXT',
    autoEntrepreneurRegistrationNumber: 'TEXT'
  });
  await addColumns(db, 'clients', {
    commercialRegisterNumber: 'TEXT',
    taxIdentificationNumber: 'TEXT',
    statisticalIdentificationNumber: 'TEXT',
    taxArticleNumber: 'TEXT',
    autoEntrepreneurRegistrationNumber: 'TEXT'
  });
  await addColumns(db, 'invoices', {
    withholdingRate: 'REAL DEFAULT 0',
    fiscalStampEnabled: 'INTEGER DEFAULT 0 CHECK ("fiscalStampEnabled" IS NULL OR "fiscalStampEnabled" IN (0,1))'
  });
  await addColumns(db, 'invoice_business_snapshots', {
    businessCommercialRegisterNumber: 'TEXT',
    businessTaxIdentificationNumber: 'TEXT',
    businessStatisticalIdentificationNumber: 'TEXT',
    businessTaxArticleNumber: 'TEXT',
    businessAutoEntrepreneurRegistrationNumber: 'TEXT'
  });
  await addColumns(db, 'invoice_client_snapshots', {
    clientCommercialRegisterNumber: 'TEXT',
    clientTaxIdentificationNumber: 'TEXT',
    clientStatisticalIdentificationNumber: 'TEXT',
    clientTaxArticleNumber: 'TEXT',
    clientAutoEntrepreneurRegistrationNumber: 'TEXT'
  });

  await db.run(
    `INSERT INTO currencies ("code", "symbol", "text", "format", "subunit")
     VALUES ('DZD', 'DA', 'Algerian dinar', '{amount} {symbol}', 100)
     ON CONFLICT ("code") DO NOTHING`
  );
};
