import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestDb, stopTestDb, clearDb, createAndLoginOwner, loginCustomerAgent, createCustomerUser } from './helpers.js';
import { OpeningBalance } from '../src/models/OpeningBalance.js';
import { Adjustment } from '../src/models/Adjustment.js';
import { Customer } from '../src/models/Customer.js';
import { User } from '../src/models/User.js';

let owner;

before(async () => { await startTestDb(); });
after(async () => { await stopTestDb(); });
beforeEach(async () => { await clearDb(); });

test('owner can add a customer with unique mobile and individual rate', async () => {
  ({ agent: owner } = await createAndLoginOwner());
  const res = await owner.post('/api/customers').send({ name: 'Ravi', mobile: '9876543210', milkRate: 50 });
  assert.equal(res.status, 201);
  assert.equal(res.body.customer.milkRatePaise, 5000);
  assert.equal(res.body.customer.status, 'active');
});

test('duplicate mobile number is rejected', async () => {
  ({ agent: owner } = await createAndLoginOwner());
  await owner.post('/api/customers').send({ name: 'Ravi', mobile: '9876543210', milkRate: 50 });
  const res = await owner.post('/api/customers').send({ name: 'Ravi Two', mobile: '9876543210', milkRate: 55 });
  assert.equal(res.status, 409);
});

test('owner can edit customer details and rate; other customer unaffected', async () => {
  ({ agent: owner } = await createAndLoginOwner());
  const a = await owner.post('/api/customers').send({ name: 'A', mobile: '9000000010', milkRate: 50 });
  const b = await owner.post('/api/customers').send({ name: 'B', mobile: '9000000011', milkRate: 40 });
  const upd = await owner.put(`/api/customers/${a.body.customer.id}`).send({ milkRate: 60 });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.customer.milkRatePaise, 6000);
  const bNow = await Customer.findById(b.body.customer.id);
  assert.equal(bNow.milkRatePaise, 4000);
});

test('opening balance is stored once and counted in the derived balance', async () => {
  ({ agent: owner } = await createAndLoginOwner());
  const res = await owner.post('/api/customers').send({
    name: 'Old Customer', mobile: '9000000020', milkRate: 50,
    openingBalance: { amount: 300, effectiveMonth: 11, effectiveYear: 2025 },
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.customer.balancePaise, 30000, 'opening balance effective in a past month is the current derived balance');
  assert.equal(res.body.customer.outstandingPaise, 30000);
  const obs = await OpeningBalance.find({ customer: res.body.customer.id });
  assert.equal(obs.length, 1);
  assert.equal(obs[0].amountPaise, 30000);
});

test('opening balance cannot be edited directly; correction creates an adjustment with audit fields', async () => {
  ({ agent: owner } = await createAndLoginOwner());
  const created = await owner.post('/api/customers').send({
    name: 'Old Customer', mobile: '9000000021', milkRate: 50,
    openingBalance: { amount: 300, effectiveMonth: 11, effectiveYear: 2025 },
  });
  const customerId = created.body.customer.id;
  const obBefore = await OpeningBalance.findOne({ customer: customerId });

  const adj = await owner.post('/api/adjustments').send({
    customerId, entityType: 'opening-balance',
    correctedValuePaise: 35000, reason: 'Checked passbook - actual due was 350',
  });
  assert.equal(adj.status, 201);
  assert.equal(adj.body.adjustment.originalValuePaise, 30000);
  assert.equal(adj.body.adjustment.deltaPaise, 5000);
  assert.equal(adj.body.adjustment.effectiveMonth, 11);
  assert.ok(adj.body.adjustment.createdBy);

  const obAfter = await OpeningBalance.findOne({ customer: customerId });
  assert.equal(obAfter.amountPaise, obBefore.amountPaise, 'original opening balance must remain unchanged');
  assert.equal(await Adjustment.countDocuments({ customer: customerId }), 1);
});

test('owner can set a customer password; customer logs in; reset works and old password dies', async () => {
  ({ agent: owner } = await createAndLoginOwner());
  const created = await owner.post('/api/customers').send({
    name: 'Suresh', mobile: '9000000030', milkRate: 50, password: 'first-pass',
  });
  assert.equal(created.status, 201);
  const agent = await loginCustomerAgent('9000000030', 'first-pass');
  assert.equal((await agent.get('/api/auth/me')).status, 200);

  const reset = await owner.post(`/api/customers/${created.body.customer.id}/reset-password`).send({ password: 'second-pass' });
  assert.equal(reset.status, 200);

  const res = await agent.post('/api/auth/customer-login').send({ mobile: '9000000030', password: 'first-pass' });
  // supertest agent keeps old cookie; use fresh login attempt via me after logout semantics:
  const me = await agent.get('/api/auth/me');
  assert.equal(me.status, 200, 'existing session cookie still resolves the same user');
  assert.equal(res.status, 401, 'old password must be rejected');
  const agent2 = await loginCustomerAgent('9000000030', 'second-pass');
  assert.equal((await agent2.get('/api/auth/me')).status, 200);
});

test('enable/disable login access blocks login without deleting records', async () => {
  ({ agent: owner } = await createAndLoginOwner());
  const created = await owner.post('/api/customers').send({
    name: 'Mani', mobile: '9000000040', milkRate: 50, password: 'mani-pass',
  });
  const id = created.body.customer.id;
  const off = await owner.patch(`/api/customers/${id}/login-access`).send({ enabled: false });
  assert.equal(off.status, 200);
  assert.equal(off.body.customer.loginEnabled, false);
  const login = await owner.post('/api/auth/customer-login').send({ mobile: '9000000040', password: 'mani-pass' });
  assert.equal(login.status, 401);
  assert.ok(await Customer.findById(id), 'customer record must survive login disable');
  const on = await owner.patch(`/api/customers/${id}/login-access`).send({ enabled: true });
  assert.equal(on.status, 200);
  const agent = await loginCustomerAgent('9000000040', 'mani-pass');
  assert.equal((await agent.get('/api/auth/me')).status, 200);
});

test('deactivate customer keeps record; there is no hard delete endpoint', async () => {
  ({ agent: owner } = await createAndLoginOwner());
  const created = await owner.post('/api/customers').send({ name: 'Gone', mobile: '9000000050', milkRate: 50 });
  const id = created.body.customer.id;
  const res = await owner.patch(`/api/customers/${id}/status`).send({ status: 'inactive' });
  assert.equal(res.status, 200);
  assert.equal(res.body.customer.status, 'inactive');
  const del = await owner.delete(`/api/customers/${id}`);
  assert.equal(del.status, 404);
  assert.ok(await Customer.findById(id));
  const user = await User.findOne({ customerId: id });
  assert.equal(user, null, 'no login was created for this customer');
});

test('passwords are hashed, never stored in plain text', async () => {
  ({ agent: owner } = await createAndLoginOwner());
  await owner.post('/api/customers').send({ name: 'Hash Test', mobile: '9000000060', milkRate: 50, password: 'plain-text-1' });
  const user = await User.findOne({ mobile: '9000000060' });
  assert.ok(user.passwordHash);
  assert.notEqual(user.passwordHash, 'plain-text-1');
  assert.ok(user.passwordHash.startsWith('$2'));
});
