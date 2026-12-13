import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestDb, stopTestDb, clearDb, createAndLoginOwner } from './helpers.js';
import { toDateKey } from '../src/utils/dates.js';

let owner;

async function makeCustomer(name, mobile, milkRate) {
  const res = await owner.post('/api/customers').send({ name, mobile, milkRate });
  assert.equal(res.status, 201);
  return res.body.customer;
}

before(async () => { await startTestDb(); });
after(async () => { await stopTestDb(); });
beforeEach(async () => { await clearDb(); ({ agent: owner } = await createAndLoginOwner()); });

test('dashboard stats reflect seeded records', async () => {
  const ravi = await makeCustomer('Ravi', '9000000201', 50);
  const kumar = await makeCustomer('Kumar', '9000000202', 40);
  const today = toDateKey();
  await owner.post('/api/daily-sales/bulk').send({
    date: today,
    entries: [
      { customerId: ravi.id, morning: 1, evening: 0.5 },
      { customerId: kumar.id, morning: 0.5, evening: 1.5 },
    ],
  });

  const res = await owner.get('/api/dashboard/stats');
  assert.equal(res.status, 200);
  const s = res.body.stats;
  assert.equal(s.activeCustomerCount, 2);
  assert.equal(s.todayMorningMilliLitres, 1500);
  assert.equal(s.todayEveningMilliLitres, 2000);
  assert.equal(s.todayTotalMilliLitres, 3500);
  assert.ok(s.currentMonthQuantityMilliLitres >= 3500);
  // outstanding = charges (no payments yet): ravi 1.5*50=75, kumar 2*40=80 -> 15500 paise
  assert.equal(s.totalOutstandingPaise, 15500);
});

test('matrix shows every date, grouped Morning/Evening per customer, with totals', async () => {
  const ravi = await makeCustomer('Ravi', '9000000211', 50);
  const kumar = await makeCustomer('Kumar', '9000000212', 40);
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-02-01',
    entries: [
      { customerId: ravi.id, morning: 1, evening: 0.5 },
      { customerId: kumar.id, morning: 1, evening: 1 },
    ],
  });
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-02-02',
    entries: [{ customerId: ravi.id, morning: 0.5, evening: 0.5 }],
  });

  const res = await owner.get('/api/dashboard/matrix?month=2&year=2026');
  assert.equal(res.status, 200);
  const m = res.body.matrix;
  assert.equal(m.month, 2);
  assert.equal(m.year, 2026);
  assert.equal(m.dates.length, 28, 'Feb 2026 has 28 days, all shown including zero days');
  assert.equal(m.customers.length, 2);
  const raviIdx = m.customers.findIndex((c) => c.id === ravi.id);
  assert.ok(raviIdx >= 0);
  const day1 = m.rows[0];
  assert.equal(day1.date, '2026-02-01');
  assert.equal(day1.cells[raviIdx].morningMilliLitres, 1000);
  assert.equal(day1.cells[raviIdx].eveningMilliLitres, 500);
  const day3 = m.rows[2];
  assert.equal(day3.cells[raviIdx].morningMilliLitres, 0, 'zero-supply date shows 0');
  const raviTotal = m.totals.find((t) => t.customerId === ravi.id);
  assert.equal(raviTotal.morningMilliLitres, 1500);
  assert.equal(raviTotal.eveningMilliLitres, 1000);
});

test('matrix default month is the current month', async () => {
  await makeCustomer('Ravi', '9000000221', 50);
  const res = await owner.get('/api/dashboard/matrix');
  assert.equal(res.status, 200);
  const now = new Date();
  assert.equal(res.body.matrix.year, now.getUTCFullYear());
  assert.equal(res.body.matrix.month, now.getUTCMonth() + 1);
});

test('previous month matrix includes inactive customer with historical sales; current excludes them', async () => {
  const old = await makeCustomer('Old', '9000000231', 50);
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-01-15', entries: [{ customerId: old.id, morning: 1, evening: 1 }],
  });
  await owner.patch(`/api/customers/${old.id}/status`).send({ status: 'inactive' });

  const prev = await owner.get('/api/dashboard/matrix?month=1&year=2026');
  assert.equal(prev.status, 200);
  assert.ok(prev.body.matrix.customers.some((c) => c.id === old.id), 'inactive customer with Jan sales appears in Jan view');

  const now = new Date();
  const cur = await owner.get(`/api/dashboard/matrix?month=${now.getUTCMonth() + 1}&year=${now.getUTCFullYear()}`);
  assert.ok(!cur.body.matrix.customers.some((c) => c.id === old.id), 'inactive customer absent from current month entry view');
});

test('individual customer monthly records show all dates with rate and totals', async () => {
  const ravi = await makeCustomer('Ravi', '9000000241', 50);
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-02-03', entries: [{ customerId: ravi.id, morning: 1.5, evening: 0.5 }],
  });
  await owner.put(`/api/customers/${ravi.id}`).send({ milkRate: 60 });
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-02-04', entries: [{ customerId: ravi.id, morning: 1, evening: 1 }],
  });

  const res = await owner.get(`/api/monthly-records/customer/${ravi.id}?month=2&year=2026`);
  assert.equal(res.status, 200);
  const r = res.body.records;
  assert.equal(r.days.length, 28);
  const d3 = r.days[2];
  assert.equal(d3.ratePaise, 5000, 'rate snapshot preserved');
  assert.equal(d3.amountPaise, 10000, '2L x 50 = 10000 paise');
  const d4 = r.days[3];
  assert.equal(d4.ratePaise, 6000, 'new rate applies from change onwards');
  assert.equal(r.totals.totalMilliLitres, 4000);
});
