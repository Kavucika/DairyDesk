import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startTestDb, stopTestDb, clearDb, getApp, createAndLoginOwner, createCustomerUser, loginCustomerAgent } from './helpers.js';
import { Customer } from '../src/models/Customer.js';
import { User } from '../src/models/User.js';

let ownerAgentRef;

before(async () => { await startTestDb(); });
after(async () => { await stopTestDb(); });
beforeEach(async () => { await clearDb(); });

test('owner can log in with email + password', async () => {
  const { agent } = await createAndLoginOwner();
  const res = await agent.get('/api/auth/me');
  assert.equal(res.status, 200);
  assert.equal(res.body.user.role, 'owner');
});

test('owner login rejects wrong password', async () => {
  const user = new User({ name: 'O', email: 'o@test.local', role: 'owner', loginEnabled: true });
  await user.setPassword('right-password');
  await user.save();
  const res = await request(getApp()).post('/api/auth/login').send({ email: 'o@test.local', password: 'wrong-password' });
  assert.equal(res.status, 401);
});

test('customer can log in with mobile + owner-set password', async () => {
  const customer = await Customer.create({ name: 'Ravi', mobile: '9876543210', milkRatePaise: 5000, status: 'active', loginEnabled: true });
  await createCustomerUser(customer, 'ravi-secret');
  const res = await request(getApp()).post('/api/auth/customer-login').send({ mobile: '9876543210', password: 'ravi-secret' });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.role, 'customer');
  assert.equal(res.body.user.customerId, customer._id.toString());
});

test('customer cannot access owner routes (403)', async () => {
  const customer = await Customer.create({ name: 'Ravi', mobile: '9876543210', milkRatePaise: 5000, status: 'active', loginEnabled: true });
  await createCustomerUser(customer);
  const agent = await loginCustomerAgent('9876543210');
  const res = await agent.get('/api/customers');
  assert.equal(res.status, 403);
});

test('owner cannot access customer portal routes (403)', async () => {
  const { agent } = await createAndLoginOwner();
  const res = await agent.get('/api/customer/balance');
  assert.equal(res.status, 403);
});

test('unauthenticated request to protected route returns 401', async () => {
  const res = await request(getApp()).get('/api/customers');
  assert.equal(res.status, 401);
});

test('disabled customer login is rejected but records remain', async () => {
  const customer = await Customer.create({ name: 'Kumar', mobile: '9000000001', milkRatePaise: 4000, status: 'active', loginEnabled: false });
  await createCustomerUser(customer);
  const res = await request(getApp()).post('/api/auth/customer-login').send({ mobile: '9000000001', password: 'cust-pass-123' });
  assert.equal(res.status, 401);
  const stillThere = await Customer.findById(customer._id);
  assert.ok(stillThere, 'customer record must survive login disable');
});

test('disabling login after issuance revokes existing session', async () => {
  const customer = await Customer.create({ name: 'Mani', mobile: '9000000002', milkRatePaise: 5000, status: 'active', loginEnabled: true });
  const user = await createCustomerUser(customer);
  const agent = await loginCustomerAgent('9000000002');
  const ok = await agent.get('/api/auth/me');
  assert.equal(ok.status, 200);
  user.loginEnabled = false;
  await user.save();
  const afterDisable = await agent.get('/api/auth/me');
  assert.equal(afterDisable.status, 401);
});
