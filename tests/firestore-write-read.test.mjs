import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runWriteReadTest } from '../public/utils/firebase/write-read-test.mjs';

function simulate({ readBack = 'probe', removeFails = false, writeError = null } = {}) {
  const calls = [];
  let deleted = false;
  return {
    calls, nonce: 'probe',
    write: async (value) => { calls.push(['write', value]); if (writeError) throw writeError; },
    read: async () => { calls.push('read'); return deleted ? null : readBack; },
    remove: async () => { calls.push('remove'); if (removeFails) throw new Error('delete blocked'); deleted = true; }
  };
}
test('writes the nonce, reads it back, deletes, and verifies removal', async () => {
  const fixture = simulate();
  await runWriteReadTest(fixture);
  assert.deepEqual(fixture.calls, [['write', 'probe'], 'read', 'remove', 'read']);
});
test('reports a mismatch after cleaning up', async () => {
  const fixture = simulate({ readBack: 'wrong' });
  await assert.rejects(runWriteReadTest(fixture), /did not return/);
  assert.deepEqual(fixture.calls, [['write', 'probe'], 'read', 'remove', 'read']);
});
test('does not report a clean pass when deletion fails', async () => {
  await assert.rejects(runWriteReadTest(simulate({ removeFails: true })), { code: 'diagnostics-cleanup-unconfirmed' });
});
test('preserves permission errors', async () => {
  const error = Object.assign(new Error('denied'), { code: 'permission-denied' });
  await assert.rejects(runWriteReadTest(simulate({ removeFails: true, writeError: error })), { code: 'permission-denied' });
});
