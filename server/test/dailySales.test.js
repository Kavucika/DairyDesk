import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestDb, stopTestDb, clearDb, createAndLoginOwner } from './helpers.js';
import { DailySale } from '../src/models/DailySale.js';

let owner;

async function makeCustomer(name, mobile, milkRate) {
  const res = await owner.post('/api/customers').send({ name, mobile, milkRate });
  assert.equal(res.status, 201);
  return res.body.customer;
}

before(async () => { await startTestDb(); });
after(async () => { await stopTestDb(); });
beforeEach(async () => { await clearDb(); ({ agent: owner } = await createAndLoginOwner()); });

test('bulk save creates entries with per-customer rates and correct amounts', async () => {
  const ravi = await makeCustomer('Ravi', '9000000101', 50);
  const kumar = await makeCustomer('Kumar', '9000000102', 40);
  const res = await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-02',
    entries: [
      { customerId: ravi.id, morning: 1, evening: 0.5 },
      { customerId: kumar.id, morning: 0.5, evening: 1 },
    ],
  });
  assert.equal(res.status, 200);
  const sales = await DailySale.find({ date: '2026-03-02' }).lean();
  assert.equal(sales.length, 2);
  const r = sales.find((s) => s.customer.toString() === ravi.id);
  assert.equal(r.morningMilliLitres, 1000);
  assert.equal(r.eveningMilliLitres, 500);
  assert.equal(r.ratePaise, 5000);
  const k = sales.find((s) => s.customer.toString() === kumar.id);
  assert.equal(k.ratePaise, 4000);
});

test('untouched fields are preserved on re-save; explicit zero is saved as zero', async () => {
  const ravi = await makeCustomer('Ravi', '9000000111', 50);
  const kumar = await makeCustomer('Kumar', '9000000112', 40);

  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-03',
    entries: [
      { customerId: ravi.id, morning: 1, evening: 1 },
      { customerId: kumar.id, morning: 1, evening: 0.5 },
    ],
  });

  // Change ONLY Ravi's morning. Kumar not mentioned at all; Ravi's evening absent.
  const res = await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-03',
    entries: [{ customerId: ravi.id, morning: 1.5 }],
  });
  assert.equal(res.status, 200);

  const raviSale = await DailySale.findOne({ customer: ravi.id, date: '2026-03-03' });
  assert.equal(raviSale.morningMilliLitres, 1500);
  assert.equal(raviSale.eveningMilliLitres, 1000, 'untouched evening must be preserved, never zeroed');
  const kumarSale = await DailySale.findOne({ customer: kumar.id, date: '2026-03-03' });
  assert.equal(kumarSale.morningMilliLitres, 1000);
  assert.equal(kumarSale.eveningMilliLitres, 500);

  // Explicit zero is deliberate and must be saved.
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-03',
    entries: [{ customerId: ravi.id, evening: 0 }],
  });
  const afterZero = await DailySale.findOne({ customer: ravi.id, date: '2026-03-03' });
  assert.equal(afterZero.eveningMilliLitres, 0, 'explicit zero must be saved as zero');
  assert.equal(afterZero.morningMilliLitres, 1500);
});

test('blank new entry creates no record and overwrites nothing', async () => {
  const ravi = await makeCustomer('Ravi', '9000000121', 50);
  const res = await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-04',
    entries: [{ customerId: ravi.id }],
  });
  assert.equal(res.status, 200);
  assert.equal(await DailySale.countDocuments({ customer: ravi.id, date: '2026-03-04' }), 0);
});

test('duplicate submission updates the single record (one per customer/date)', async () => {
  const ravi = await makeCustomer('Ravi', '9000000131', 50);
  const payload = { date: '2026-03-05', entries: [{ customerId: ravi.id, morning: 1, evening: 1 }] };
  await owner.post('/api/daily-sales/bulk').send(payload);
  await owner.post('/api/daily-sales/bulk').send(payload);
  assert.equal(await DailySale.countDocuments({ customer: ravi.id, date: '2026-03-05' }), 1);
});

test('inactive customer cannot receive new entries', async () => {
  const ch = await makeCustomer('Ex', '9000000141', 50);
  await owner.patch(`/api/customers/${ch.id}/status`).send({ status: 'inactive' });
  const res = await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-06',
    entries: [{ customerId: ch.id, morning: 1 }],
  });
  assert.equal(res.status, 400);
  assert.equal(await DailySale.countDocuments({ customer: ch.id }), 0);
});

test('rate snapshot: later rate change does not alter saved entry amounts', async () => {
  const ravi = await makeCustomer('Ravi', '9000000151', 50);
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-07', entries: [{ customerId: ravi.id, morning: 1, evening: 1 }],
  });
  await owner.put(`/api/customers/${ravi.id}`).send({ milkRate: 60 });
  const sale = await DailySale.findOne({ customer: ravi.id, date: '2026-03-07' });
  assert.equal(sale.ratePaise, 5000, 'saved entry keeps its rate snapshot');
  // A new entry after the change uses the new rate.
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-08', entries: [{ customerId: ravi.id, morning: 1 }],
  });
  const sale2 = await DailySale.findOne({ customer: ravi.id, date: '2026-03-08' });
  assert.equal(sale2.ratePaise, 6000);
});

test('negative and non-numeric quantities are rejected', async () => {
  const ravi = await makeCustomer('Ravi', '9000000161', 50);
  const neg = await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-09', entries: [{ customerId: ravi.id, morning: -1 }],
  });
  assert.equal(neg.status, 400);
  const nan = await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-09', entries: [{ customerId: ravi.id, morning: 'abc' }],
  });
  assert.equal(nan.status, 400);
});

test('get entries by date returns saved values', async () => {
  const ravi = await makeCustomer('Ravi', '9000000171', 50);
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-03-10', entries: [{ customerId: ravi.id, morning: 2, evening: 0.5 }],
  });
  const res = await owner.get('/api/daily-sales/by-date/2026-03-10');
  assert.equal(res.status, 200);
  assert.equal(res.body.entries.length, 1);
  assert.equal(res.body.entries[0].totalMilliLitres, 2500);
  assert.equal(res.body.entries[0].amountPaise, Math.round(2.5 * 5000));
});
