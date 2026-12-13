import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';

let replSet = null;
let app = null;

export async function startTestDb() {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const uri = replSet.getUri('dairydesk-test');
  await mongoose.connect(uri);
  app = createApp();
  return app;
}

export async function stopTestDb() {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
  replSet = null;
}

export function getApp() {
  if (!app) throw new Error('Test DB not started');
  return app;
}

export async function clearDb() {
  const collections = await mongoose.connection.db.collections();
  for (const c of collections) {
    await c.deleteMany({});
  }
}

/** Create an owner user directly and log in via the API; returns {agent-less request with cookie jar via supertest agent}. */
export async function createAndLoginOwner({ email = 'owner@test.local', password = 'owner-pass-123' } = {}) {
  const user = new User({ name: 'Test Owner', email, role: 'owner', loginEnabled: true });
  await user.setPassword(password);
  await user.save();
  const agent = request.agent(getApp());
  const res = await agent.post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`Owner login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { user, agent };
}

export async function createCustomerUser(customer, password = 'cust-pass-123') {
  const user = new User({
    name: customer.name,
    mobile: customer.mobile,
    role: 'customer',
    customerId: customer._id,
    loginEnabled: customer.loginEnabled !== false,
  });
  await user.setPassword(password);
  await user.save();
  customer.userId = user._id;
  await customer.save();
  return user;
}

export async function loginCustomerAgent(mobile, password = 'cust-pass-123') {
  const agent = request.agent(getApp());
  const res = await agent.post('/api/auth/customer-login').send({ mobile, password });
  if (res.status !== 200) throw new Error(`Customer login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export function ownerAgent(user) {
  // Helper marker: agents returned by createAndLoginOwner already carry the cookie.
  return user;
}
