import sqlite3 from 'sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSqliteAdapter } from '../../db/client';
import { initSchema } from '../../db/setup';
import type { DatabaseAdapter } from '../../types/DatabaseAdapter';
import { getTableColumns } from '../../utils/dbHelper';
import { up } from '../20261229-01-item-discounts';

describe('item discounts migration', () => {
  let db: DatabaseAdapter;

  beforeEach(() => {
    db = createSqliteAdapter(new sqlite3.Database(':memory:'));
  });

  afterEach(async () => {
    await db.close();
  });

  it('adds the discount columns to existing items without giving them a discount', async () => {
    await db.run('CREATE TABLE invoice_items ("id" INTEGER PRIMARY KEY, "quantity" TEXT)');
    await db.run('INSERT INTO invoice_items ("id", "quantity") VALUES (1, ?)', ['2']);

    await up(db);
    await up(db);

    expect(await db.get('SELECT * FROM invoice_items')).toEqual({
      id: 1,
      quantity: '2',
      discountType: null,
      discountAmountCents: null,
      discountPercent: null
    });
    await expect(db.run(`UPDATE invoice_items SET "discountType" = 'other'`)).rejects.toThrow();
  });

  it('leaves a new database as it is', async () => {
    await initSchema(db);
    const before = await getTableColumns(db, 'invoice_items');
    await up(db);

    expect(await getTableColumns(db, 'invoice_items')).toEqual(before);
    expect(before.map(column => column.name)).toEqual(
      expect.arrayContaining(['discountType', 'discountAmountCents', 'discountPercent'])
    );
  });

  it('does nothing without an invoice_items table', async () => {
    await expect(up(db)).resolves.toBeUndefined();
  });
});
