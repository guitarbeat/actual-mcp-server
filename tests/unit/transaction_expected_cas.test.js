// tests/unit/transaction_expected_cas.test.js
// Verifies optional compare-and-set `expected` ({ category?, notes? }) forwarding
// and strict schema validation on actual_transactions_update and _update_batch.

process.env.ACTUAL_SERVER_URL     = process.env.ACTUAL_SERVER_URL     ?? 'http://localhost:5006';
process.env.ACTUAL_BUDGET_SYNC_ID = process.env.ACTUAL_BUDGET_SYNC_ID ?? '00000000-0000-0000-0000-000000000000';
process.env.ACTUAL_PASSWORD       = process.env.ACTUAL_PASSWORD       ?? 'dummy';
process.env.MCP_TOOL_SURFACE      = 'legacy';

import assert from 'node:assert/strict';

const ID1 = '50000000-0000-4000-8000-000000000001';
const CAT1 = '60000000-0000-4000-8000-000000000001';
const CAT2 = '60000000-0000-4000-8000-000000000002';

const manager = (await import('../../dist/src/actualToolsManager.js')).default;
await manager.initialize();
const adapter = (await import('../../dist/src/lib/actual-adapter.js')).default;

const origUpdate = adapter.updateTransaction;
const origBatch = adapter.updateTransactionBatch;

let passed = 0;
async function check(name, fn) {
  await fn();
  console.log(`  ok: ${name}`);
  passed++;
}

try {
  await check('actual_transactions_update forwards expected category and notes', async () => {
    let seen;
    adapter.updateTransaction = async (id, fields, opts) => { seen = { id, fields, opts }; return {}; };
    const res = await manager.callTool('actual_transactions_update', {
      id: ID1,
      fields: { category: CAT2 },
      expected: { category: CAT1, notes: 'old note' },
    });
    assert.deepEqual(res, { success: true });
    assert.deepEqual(seen.opts.expected, { category: CAT1, notes: 'old note' });
  });

  await check('actual_transactions_update allows null expected category/notes', async () => {
    let seen;
    adapter.updateTransaction = async (_id, _fields, opts) => { seen = opts; return {}; };
    await manager.callTool('actual_transactions_update', {
      id: ID1,
      fields: { notes: 'tagged' },
      expected: { category: null, notes: null },
    });
    assert.deepEqual(seen.expected, { category: null, notes: null });
  });

  await check('actual_transactions_update rejects unknown key in expected', async () => {
    let called = false;
    adapter.updateTransaction = async () => { called = true; return {}; };
    await assert.rejects(
      () => manager.callTool('actual_transactions_update', {
        id: ID1,
        fields: { notes: 'x' },
        expected: { amount: 100 },
      }),
      /Validation error/i
    );
    assert.equal(called, false);
  });

  await check('actual_transactions_update_batch forwards per-item expected', async () => {
    let seen;
    adapter.updateTransactionBatch = async (items) => {
      seen = items;
      return { succeeded: items.map((i) => ({ id: i.id })), failed: [] };
    };
    const res = await manager.callTool('actual_transactions_update_batch', {
      updates: [
        { id: ID1, fields: { category: CAT2 }, expected: { category: CAT1 } },
      ],
    });
    assert.equal(res.successCount, 1);
    assert.deepEqual(seen[0].expected, { category: CAT1 });
  });

  await check('actual_transactions_update_batch rejects unknown key in expected', async () => {
    let called = false;
    adapter.updateTransactionBatch = async () => { called = true; return { succeeded: [], failed: [] }; };
    await assert.rejects(
      () => manager.callTool('actual_transactions_update_batch', {
        updates: [{ id: ID1, fields: { notes: 'x' }, expected: { bogus: 'nope' } }],
      }),
      /Validation error/i
    );
    assert.equal(called, false);
  });

  console.log(`\ntransaction_expected_cas: ${passed} passed, 0 failed`);
} finally {
  adapter.updateTransaction = origUpdate;
  adapter.updateTransactionBatch = origBatch;
}
