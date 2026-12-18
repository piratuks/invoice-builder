import path from 'node:path';
import sqlite3 from 'sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSqliteAdapter } from '../../db/client';
import { runMigrations } from '../../db/migrationRunner';
import { initSchema } from '../../db/setup';
import type { DatabaseAdapter } from '../../types/DatabaseAdapter';
import { getTableColumns } from '../../utils/dbHelper';
import { up } from '../20261218-01-business-invoice-numbering-scope';

describe('business invoiceNumberingScope migration', () => {
  let db: DatabaseAdapter;

  beforeEach(() => {
    db = createSqliteAdapter(new sqlite3.Database(':memory:'));
  });

  afterEach(async () => {
    await db.close();
  });

  const createLegacyBusinessesTable = async () => {
    await db.run('CREATE TABLE migrations ("name" TEXT PRIMARY KEY)');
    await db.run('CREATE TABLE invoices ("id" INTEGER PRIMARY KEY, "invoiceNumber" TEXT NOT NULL)');
    await db.run('CREATE TABLE invoice_item_snapshots ("id" INTEGER PRIMARY KEY, "itemName" TEXT)');
    await db.run('CREATE TABLE invoice_customizations ("id" INTEGER PRIMARY KEY)');
    await db.run('CREATE TABLE style_profiles ("id" INTEGER PRIMARY KEY, "name" TEXT)');
    await db.run('CREATE TABLE businesses ("id" INTEGER PRIMARY KEY, "name" TEXT NOT NULL)');
    await db.run('INSERT INTO businesses ("id", "name") VALUES (1, ?)', ['Existing Business']);
  };

  it('gives existing businesses per-client numbering through the compiled migration runner', async () => {
    await createLegacyBusinessesTable();

    const migrationsPath = path.resolve(process.cwd(), 'dist-migrations');
    const result = await runMigrations(db, migrationsPath);

    expect(result?.success).toBe(true);
    expect(await db.get('SELECT "name", "invoiceNumberingScope" FROM businesses WHERE "id" = 1')).toEqual({
      name: 'Existing Business',
      invoiceNumberingScope: 'client'
    });
    expect(
      await db.get('SELECT "name" FROM migrations WHERE "name" = ?', [
        '20261218-01-business-invoice-numbering-scope.cjs'
      ])
    ).not.toBeNull();

    const secondRun = await runMigrations(db, migrationsPath);
    expect(secondRun?.success).toBe(true);
  });

  it('is idempotent and keeps a chosen scope', async () => {
    await createLegacyBusinessesTable();

    await up(db);
    await db.run(`UPDATE businesses SET "invoiceNumberingScope" = 'business' WHERE "id" = 1`);
    await up(db);

    expect(await db.get('SELECT "invoiceNumberingScope" FROM businesses WHERE "id" = 1')).toEqual({
      invoiceNumberingScope: 'business'
    });
  });

  it('rejects unknown scopes', async () => {
    await createLegacyBusinessesTable();
    await up(db);

    await expect(db.run(`UPDATE businesses SET "invoiceNumberingScope" = 'global' WHERE "id" = 1`)).rejects.toThrow();
  });

  it('succeeds on a fresh database with the current schema', async () => {
    await initSchema(db);
    await up(db);

    const columns = await getTableColumns(db, 'businesses');
    expect(columns.filter(column => column.name === 'invoiceNumberingScope')).toHaveLength(1);
  });

  it('no-ops cleanly when the businesses table does not exist', async () => {
    await expect(up(db)).resolves.toBeUndefined();
  });
});
