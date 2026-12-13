import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestDb, stopTestDb, clearDb, createAndLoginOwner, loginCustomerAgent } from './helpers.js';
import { CustomerIssueReport } from '../src/models/CustomerIssueReport.js';
import { Adjustment } from '../src/models/Adjustment.js';
import { generateBillsForMonth } from '../src/services/billingService.js';
import { MonthlyBill } from '../src/models/MonthlyBill.js';

let owner;

async function makeCustomerWithLogin(name, mobile, milkRate, password) {
  const res = await owner.post('/api/customers').send({ name, mobile, milkRate, password });
  assert.equal(res.status, 201);
  return res.body.customer;
}

before(async () => { await startTestDb(); });
after(async () => { await stopTestDb(); });
beforeEach(async () => { await clearDb(); ({ agent: owner } = await createAndLoginOwner()); });

test('customer sees own monthly table, totals, bill summary and outstanding', async () => {
  const ravi = await makeCustomerWithLogin('Ravi', '9000000501', 50, 'ravi-pass');
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-02-03', entries: [{ customerId: ravi.id, morning: 1.5, evening: 0.5 }],
  });
  await owner.post('/api/payments/bulk').send({
    date: '2026-02-10', clientRequestId: 'portal-key-01',
    payments: [{ customerId: ravi.id, amount: 40, method: 'UPI' }],
  });

  const agent = await loginCustomerAgent('9000000501', 'ravi-pass');
  const res = await agent.get('/api/customer/monthly-view?month=2&year=2026');
  assert.equal(res.status, 200);
  assert.equal(res.body.customer.id, ravi.id);
  assert.equal(res.body.days.length, 28);
  assert.equal(res.body.totals.totalMilliLitres, 2000);
  assert.equal(res.body.totals.amountPaise, 10000);
  assert.equal(res.body.bill.milkChargesPaise, 10000);
  assert.equal(res.body.bill.paymentsPaise, 4000);
  assert.equal(res.body.currentOutstandingPaise, 6000);

  const bal = await agent.get('/api/customer/balance');
  assert.equal(bal.status, 200);
  assert.equal(bal.body.outstandingPaise, 6000);

  const pays = await agent.get('/api/customer/payments');
  assert.equal(pays.status, 200);
  assert.equal(pays.body.payments.length, 1);
  assert.equal(pays.body.payments[0].method, 'UPI');
});

test('customer A cannot see customer B data even when supplying B id', async () => {
  const a = await makeCustomerWithLogin('A', '9000000511', 50, 'a-pass-1');
  const b = await makeCustomerWithLogin('B', '9000000512', 60, 'b-pass-1');
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-02-03', entries: [{ customerId: b.id, morning: 2, evening: 2 }],
  });
  await owner.post('/api/payments/bulk').send({
    date: '2026-02-10', clientRequestId: 'portal-key-02',
    payments: [{ customerId: b.id, amount: 999, method: 'Cash' }],
  });

  const agentA = await loginCustomerAgent('9000000511', 'a-pass-1');
  const view = await agentA.get(`/api/customer/monthly-view?month=2&year=2026&customerId=${b.id}`);
  assert.equal(view.status, 200);
  assert.equal(view.body.customer.id, a.id, 'identity comes from the session, not the query');
  assert.equal(view.body.totals.totalMilliLitres, 0, 'A has no sales; B sales must not leak');

  const pays = await agentA.get(`/api/customer/payments?customerId=${b.id}`);
  assert.equal(pays.body.payments.length, 0);

  const bal = await agentA.get(`/api/customer/balance?customerId=${b.id}`);
  assert.equal(bal.body.customerId, a.id);
  assert.equal(bal.body.outstandingPaise, 0);
});

test('customer can report an incorrect entry; owner sees and resolves it', async () => {
  const ravi = await makeCustomerWithLogin('Ravi', '9000000521', 50, 'ravi-pass');
  const agent = await loginCustomerAgent('9000000521', 'ravi-pass');
  const submitted = await agent.post('/api/customer/issues').send({
    date: '2026-02-03', description: 'Evening milk was 0, not 0.5 litres',
  });
  assert.equal(submitted.status, 201);
  assert.equal(submitted.body.issue.status, 'Open');
  assert.equal(submitted.body.issue.customerId, ravi.id);

  const list = await owner.get('/api/issues?status=Open');
  assert.equal(list.status, 200);
  assert.equal(list.body.issues.length, 1);
  assert.equal(list.body.issues[0].customerName, 'Ravi');

  const resolved = await owner.put(`/api/issues/${submitted.body.issue.id}/resolve`).send({
    resolutionNote: 'Verified and corrected',
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.issue.status, 'Resolved');
  const report = await CustomerIssueReport.findById(submitted.body.issue.id);
  assert.equal(report.status, 'Resolved');
  assert.ok(report.resolvedAt && report.resolvedBy);
});

test('resolving a finalized-month issue creates an adjustment and leaves the bill unchanged', async () => {
  const ravi = await makeCustomerWithLogin('Ravi', '9000000531', 50, 'ravi-pass');
  await owner.post('/api/daily-sales/bulk').send({
    date: '2026-02-03', entries: [{ customerId: ravi.id, morning: 1, evening: 1 }],
  }); // 10000 paise
  await generateBillsForMonth(2026, 2);
  const feb = await MonthlyBill.findOne({ customer: ravi.id, month: 2, year: 2026 }).lean();
  await owner.post(`/api/bills/${feb._id}/finalize`);

  const agent = await loginCustomerAgent('9000000531', 'ravi-pass');
  const submitted = await agent.post('/api/customer/issues').send({
    date: '2026-02-03', description: 'Morning was actually 1.5 litres',
  });
  assert.equal(submitted.status, 201);

  const resolved = await owner.put(`/api/issues/${submitted.body.issue.id}/resolve`).send({
    resolutionNote: 'Confirmed with customer',
    correction: { deltaPaise: 2500, reason: 'Morning short-recorded by 0.5L on 2026-02-03' },
  });
  assert.equal(resolved.status, 200);
  assert.ok(resolved.body.adjustment, 'adjustment must be created');
  assert.equal(resolved.body.adjustment.deltaPaise, 2500);
  assert.equal(resolved.body.adjustment.effectiveMonth, 2);

  const febAfter = await MonthlyBill.findById(feb._id).lean();
  assert.equal(febAfter.milkChargesPaise, 10000, 'finalized bill unchanged by the correction');
  assert.equal(await Adjustment.countDocuments({ customer: ravi.id }), 1);

  // Resolving again is rejected.
  const again = await owner.put(`/api/issues/${submitted.body.issue.id}/resolve`).send({});
  assert.equal(again.status, 409);
});

test('customer portal is writable only for issue reports (no edit endpoints)', async () => {
  const ravi = await makeCustomerWithLogin('Ravi', '9000000541', 50, 'ravi-pass');
  const agent = await loginCustomerAgent('9000000541', 'ravi-pass');
  const putSale = await agent.post('/api/daily-sales/bulk').send({
    date: '2026-02-03', entries: [{ customerId: ravi.id, morning: 5 }],
  });
  assert.equal(putSale.status, 403);
  const badIssue = await agent.post('/api/customer/issues').send({ date: 'not-a-date', description: 'x' });
  assert.equal(badIssue.status, 400);
});
