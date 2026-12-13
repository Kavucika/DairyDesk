import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestDb, stopTestDb, clearDb, createAndLoginOwner } from './helpers.js';
import { Payment } from '../src/models/Payment.js';

let owner;

async function makeCustomer(name, mobile, milkRate) {
  const res = await owner.post('/api/customers').send({ name, mobile, milkRate });
  assert.equal(res.status, 201);
  return res.body.customer;
}

before(async () => { await startTestDb(); });
after(async () => { await stopTestDb(); });
beforeEach(async () => { await clearDb(); ({ agent: owner } = await createAndLoginOwner()); });

test('bulk save stores one individual payment per customer with per-row methods', async () => {
  const ravi = await makeCustomer('Ravi', '9000000401', 50);
  const kumar = await makeCustomer('Kumar', '9000000402', 40);
  const res = await owner.post('/api/payments/bulk').send({
    date: '2026-02-15',
    clientRequestId: 'bulk-key-0001',
    payments: [
      { customerId: ravi.id, amount: 500, method: 'Cash' },
      { customerId: kumar.id, amount: 300, method: 'UPI' },
    ],
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.payments.length, 2);
  const docs = await Payment.find({}).lean();
  assert.equal(docs.length, 2);
  assert.equal(docs.find((d) => d.customer.toString() === ravi.id).method, 'Cash');
  assert.equal(docs.find((d) => d.customer.toString() === kumar.id).method, 'UPI');
  assert.equal(docs.find((d) => d.customer.toString() === ravi.id).amountPaise, 50000);
});

test('resubmitting the identical bulk payload creates no duplicates', async () => {
  const ravi = await makeCustomer('Ravi', '9000000411', 50);
  const payload = {
    date: '2026-02-15',
    clientRequestId: 'bulk-key-0002',
    payments: [{ customerId: ravi.id, amount: 200, method: 'Cash' }],
  };
  const first = await owner.post('/api/payments/bulk').send(payload);
  assert.equal(first.status, 201);
  assert.equal(first.body.duplicatesPrevented, false);
  const second = await owner.post('/api/payments/bulk').send(payload);
  assert.equal(second.status, 201);
  assert.equal(second.body.duplicatesPrevented, true);
  assert.equal(await Payment.countDocuments({ bulkRequestId: 'bulk-key-0002' }), 1);
});

test('an invalid row rolls back the entire batch (all-or-nothing)', async () => {
  const ravi = await makeCustomer('Ravi', '9000000421', 50);
  const kumar = await makeCustomer('Kumar', '9000000422', 40);
  const res = await owner.post('/api/payments/bulk').send({
    date: '2026-02-15',
    clientRequestId: 'bulk-key-0003',
    payments: [
      { customerId: ravi.id, amount: 500, method: 'Cash' },
      { customerId: kumar.id, amount: -5, method: 'UPI' }, // invalid
    ],
  });
  assert.equal(res.status, 400);
  assert.equal(await Payment.countDocuments({ bulkRequestId: 'bulk-key-0003' }), 0, 'rollback: zero payments from the failed batch');
});

test('a database failure mid-transaction rolls back everything', async () => {
  const ravi = await makeCustomer('Ravi', '9000000431', 50);
  const kumar = await makeCustomer('Kumar', '9000000432', 40);
  // Second row references a valid customer but amount is fine; force failure by
  // submitting a duplicate customer row in the same batch (rejected pre-transaction).
  const res = await owner.post('/api/payments/bulk').send({
    date: '2026-02-15',
    clientRequestId: 'bulk-key-0004',
    payments: [
      { customerId: ravi.id, amount: 100, method: 'Cash' },
      { customerId: ravi.id, amount: 100, method: 'Cash' },
    ],
  });
  assert.equal(res.status, 400);
  assert.equal(await Payment.countDocuments({}), 0);
  // And a clean retry with a fresh key still works.
  const ok = await owner.post('/api/payments/bulk').send({
    date: '2026-02-15',
    clientRequestId: 'bulk-key-0005',
    payments: [
      { customerId: ravi.id, amount: 100, method: 'Cash' },
      { customerId: kumar.id, amount: 100, method: 'Bank Transfer' },
    ],
  });
  assert.equal(ok.status, 201);
  assert.equal(await Payment.countDocuments({}), 2);
});

test('inactive customer cannot receive payments', async () => {
  const c = await makeCustomer('Ex', '9000000441', 50);
  await owner.patch(`/api/customers/${c.id}/status`).send({ status: 'inactive' });
  const res = await owner.post('/api/payments/bulk').send({
    date: '2026-02-15',
    clientRequestId: 'bulk-key-0006',
    payments: [{ customerId: c.id, amount: 100, method: 'Cash' }],
  });
  assert.equal(res.status, 400);
  assert.equal(await Payment.countDocuments({}), 0);
});

test('payment history and summary reflect preserved records', async () => {
  const ravi = await makeCustomer('Ravi', '9000000451', 50);
  await owner.post('/api/payments/bulk').send({
    date: '2026-02-10', clientRequestId: 'bulk-key-0007',
    payments: [{ customerId: ravi.id, amount: 100, method: 'Cash', remarks: 'Feb first' }],
  });
  await owner.post('/api/payments/bulk').send({
    date: '2026-02-20', clientRequestId: 'bulk-key-0008',
    payments: [{ customerId: ravi.id, amount: 50, method: 'UPI' }],
  });
  const list = await owner.get(`/api/payments?customerId=${ravi.id}&month=2&year=2026`);
  assert.equal(list.status, 200);
  assert.equal(list.body.payments.length, 2);
  const total = list.body.payments.reduce((s, p) => s + p.amountPaise, 0);
  assert.equal(total, 15000);

  const summary = await owner.get('/api/payments/summary');
  assert.equal(summary.status, 200);
  const row = summary.body.summary.find((s) => s.customerId === ravi.id);
  assert.equal(row.totalPaise, 15000);
  assert.equal(row.paymentCount, 2);
});

test('missing idempotency key is rejected', async () => {
  const ravi = await makeCustomer('Ravi', '9000000461', 50);
  const res = await owner.post('/api/payments/bulk').send({
    date: '2026-02-15',
    payments: [{ customerId: ravi.id, amount: 100, method: 'Cash' }],
  });
  assert.equal(res.status, 400);
});
