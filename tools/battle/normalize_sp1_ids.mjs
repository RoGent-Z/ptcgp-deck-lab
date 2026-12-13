// The shipped browser build includes extra replay and batch APIs absent from
// the CLI bridge. Normalize only its fixed-width First Partners ID table.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { instantiateBattle } from '../../public/battle/runtime.mjs';

const file = new URL('../../public/battle/deckgym.wasm', import.meta.url);
const bytes = readFileSync(file);
const original = 'SP1 -03SP1 -02SP1 -01';
const canonical = 'SP1 028SP1 029SP1 030';
const ids = ['SP1-028', 'SP1-029', 'SP1-030', 'ZZ-999'];
const offset = bytes.indexOf(original);
const check = async data => {
  const run = await instantiateBattle(data);
  const { coverage } = run({ op: 'coverage', ids });
  for (const id of ids.slice(0, 3)) assert.equal(coverage[id], 'Fully implemented', id);
  assert.equal(coverage['ZZ-999'], 'Unknown card');
};

if (offset === -1) {
  await check(bytes);
} else {
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    'cc7a62271c8eed0cb3c99401eb2e95537a45b1ea286c34eb5e4203d063322c64');
  assert.equal(bytes.lastIndexOf(original), offset);
  assert.equal(original.length, canonical.length);
  bytes.write(canonical, offset, 'ascii');
  await check(bytes);
  writeFileSync(file, bytes);
}
