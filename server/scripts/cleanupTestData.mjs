/**
 * Cleanup script: removes all data created by the e2e test runs.
 * Deletes TestArjun, TestBhavya, TestCharan customers and all their
 * DailySales, MonthlyBills, Payments, OpeningBalances, Adjustments,
 * CustomerIssueReports directly from MongoDB.
 */

import { connectDb, disconnectDb } from '../src/config/db.js';
import { config } from '../src/config/env.js';
import { Customer } from '../src/models/Customer.js';
import { User } from '../src/models/User.js';
import { DailySale } from '../src/models/DailySale.js';
import { MonthlyBill } from '../src/models/MonthlyBill.js';
import { Payment } from '../src/models/Payment.js';
import { OpeningBalance } from '../src/models/OpeningBalance.js';
import { Adjustment } from '../src/models/Adjustment.js';
import { CustomerIssueReport } from '../src/models/CustomerIssueReport.js';

await connectDb(config.mongoUri);

// Find all test customers (names starting with "Test")
const testCustomers = await Customer.find({ name: /^Test/ }).lean();

if (testCustomers.length === 0) {
  console.log('No test customers found — nothing to clean up.');
  await disconnectDb();
  process.exit(0);
}

console.log(`Found ${testCustomers.length} test customer(s): ${testCustomers.map(c => c.name).join(', ')}`);

for (const c of testCustomers) {
  const id = c._id;
  const name = c.name;

  const [sales, bills, payments, ob, adjs, issues] = await Promise.all([
    DailySale.deleteMany({ customer: id }),
    MonthlyBill.deleteMany({ customer: id }),
    Payment.deleteMany({ customer: id }),
    OpeningBalance.deleteMany({ customer: id }),
    Adjustment.deleteMany({ customer: id }),
    CustomerIssueReport.deleteMany({ customer: id }),
  ]);

  console.log(`  ${name}: deleted ${sales.deletedCount} sales, ${bills.deletedCount} bills, ${payments.deletedCount} payments, ${ob.deletedCount} opening balances, ${adjs.deletedCount} adjustments, ${issues.deletedCount} issues`);

  // Delete the linked login User if one exists
  if (c.userId) {
    await User.deleteOne({ _id: c.userId });
    console.log(`  ${name}: deleted linked User`);
  }

  // Delete the customer itself
  await Customer.deleteOne({ _id: id });
  console.log(`  ${name}: customer record deleted`);
}

console.log('\n✅ All test data removed.');
await disconnectDb();
process.exit(0);
