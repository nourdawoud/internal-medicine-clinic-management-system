/* The ERD, the mapping, the SQL files and docs/traceability-matrix.md must describe the same database. No server is needed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compare, matrix, MATRIX } from './design.mjs';

const result = compare();
test('the ERD, the mapping and the SQL files agree', () => assert.deepEqual(result.bad, []));
test('the traceability matrix is up to date', () => {
  const saved = readFileSync(new URL(`../${MATRIX}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(saved === matrix(result), 'Run: node tests/design.mjs --write');
});
