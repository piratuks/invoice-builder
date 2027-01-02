import type { DatabaseAdapter } from '../types/DatabaseAdapter';
import { getTableColumns, isTableExists } from '../utils/dbHelper';

const newColumns = [
  {
    name: 'discountType',
    definition: `TEXT CHECK("discountType" IN ('fixed','percentage') OR "discountType" IS NULL)`
  },
  { name: 'discountAmountCents', definition: 'TEXT' },
  { name: 'discountPercent', definition: 'REAL' }
];

export const up = async (db: DatabaseAdapter): Promise<void> => {
  if (!(await isTableExists(db, 'invoice_items'))) return;

  const columns = await getTableColumns(db, 'invoice_items');

  for (const { name, definition } of newColumns) {
    if (!columns.some(column => column.name === name)) {
      await db.run(`ALTER TABLE invoice_items ADD COLUMN "${name}" ${definition}`);
    }
  }
};
