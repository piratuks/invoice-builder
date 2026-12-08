/* eslint-disable no-undef, @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { getLatestVersionFromHistory } = require('../sync-version.cjs');

test('reads the version from a history entry with the date placeholder', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'version-sync-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const historyPath = path.join(directory, 'history.md');
  await writeFile(historyPath, '## [DATE], version 3.3.1\n\n## 2026-11-13, version 3.3.0\n');

  assert.equal(getLatestVersionFromHistory(historyPath), '3.3.1');
});

test('reads the version from a history entry with an actual date', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'version-sync-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const historyPath = path.join(directory, 'history.md');
  await writeFile(historyPath, '## 2026-12-08, version 3.3.1\n\n## 2026-11-13, version 3.3.0\n');

  assert.equal(getLatestVersionFromHistory(historyPath), '3.3.1');
});
