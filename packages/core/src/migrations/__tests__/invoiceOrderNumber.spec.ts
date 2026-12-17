import path from 'node:path';
import sqlite3 from 'sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSqliteAdapter } from '../../db/client';
import { runMigrations } from '../../db/migrationRunner';
import { initSchema } from '../../db/setup';
import type { DatabaseAdapter } from '../../types/DatabaseAdapter';
import { getTableColumns } from '../../utils/dbHelper';
import { up } from '../20261216-01-invoice-order-number';

describe('invoice orderNumber migration', () => {
  let db: DatabaseAdapter;

  beforeEach(() => {
    db = createSqliteAdapter(new sqlite3.Database(':memory:'));
  });

  afterEach(async () => {
    await db.close();
  });

  const createLegacyInvoicesTable = async () => {
    await db.run('CREATE TABLE migrations ("name" TEXT PRIMARY KEY)');
    await db.run('CREATE TABLE invoices ("id" INTEGER PRIMARY KEY, "invoiceNumber" TEXT NOT NULL)');
    await db.run('CREATE TABLE invoice_item_snapshots ("id" INTEGER PRIMARY KEY, "itemName" TEXT)');
    await db.run('CREATE TABLE invoice_customizations ("id" INTEGER PRIMARY KEY)');
    await db.run('CREATE TABLE style_profiles ("id" INTEGER PRIMARY KEY, "name" TEXT)');

    await db.run('INSERT INTO invoices ("id", "invoiceNumber") VALUES (1, ?)', ['INV-001']);
  };

  it('adds orderNumber to legacy invoices through the compiled migration runner and preserves rows', async () => {
    await createLegacyInvoicesTable();

    const migrationsPath = path.resolve(process.cwd(), 'dist-migrations');
    const result = await runMigrations(db, migrationsPath);

    expect(result?.success).toBe(true);

    expect(await db.get('SELECT "invoiceNumber", "orderNumber" FROM invoices WHERE "id" = 1')).toEqual({
      invoiceNumber: 'INV-001',
      orderNumber: null
    });

    expect(
      await db.get('SELECT "name" FROM migrations WHERE "name" = ?', ['20261216-01-invoice-order-number.cjs'])
    ).not.toBeNull();

    const secondRun = await runMigrations(db, migrationsPath);
    expect(secondRun?.success).toBe(true);
  });

  it('is idempotent when orderNumber already exists and preserves existing values', async () => {
    await createLegacyInvoicesTable();

    await up(db);
    await db.run('UPDATE invoices SET "orderNumber" = ? WHERE "id" = 1', ['PO-2026-01']);

    await up(db);

    expect(await db.get('SELECT "orderNumber" FROM invoices WHERE "id" = 1')).toEqual({
      orderNumber: 'PO-2026-01'
    });
  });

  it('succeeds on a fresh database with the current schema', async () => {
    await initSchema(db);
    await up(db);

    const columns = await getTableColumns(db, 'invoices');
    expect(columns.filter(column => column.name === 'orderNumber')).toHaveLength(1);
  });

  it('no-ops cleanly when the invoices table does not exist', async () => {
    await expect(up(db)).resolves.toBeUndefined();
  });
});
