import type { DatabaseAdapter } from '../types/DatabaseAdapter';
import { getTableColumns, isTableExists } from '../utils/dbHelper';

export const up = async (db: DatabaseAdapter): Promise<void> => {
  if (!(await isTableExists(db, 'invoices'))) return;

  const columns = await getTableColumns(db, 'invoices');

  if (!columns.some(column => column.name === 'orderNumber')) {
    await db.run('ALTER TABLE invoices ADD COLUMN "orderNumber" TEXT');
  }
};
