import type { DatabaseAdapter } from '../types/DatabaseAdapter';
import { getTableColumns, isTableExists } from '../utils/dbHelper';

export const up = async (db: DatabaseAdapter): Promise<void> => {
  if (!(await isTableExists(db, 'businesses'))) return;

  const columns = await getTableColumns(db, 'businesses');

  if (!columns.some(column => column.name === 'invoiceNumberingScope')) {
    await db.run(
      `ALTER TABLE businesses ADD COLUMN "invoiceNumberingScope" TEXT NOT NULL DEFAULT 'client' CHECK ("invoiceNumberingScope" IN ('client','business'))`
    );
  }
};
