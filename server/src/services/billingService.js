import { MonthlyBill } from '../models/MonthlyBill.js';
import { computeMonthFigures, isApplicableForMonth, allCustomerIds } from './balanceService.js';
import { compareMonth, previousMonth, isCompletedMonth, toDateKey, monthOfDateKey } from '../utils/dates.js';

/**
 * Generate pending bills for one month for every applicable customer.
 * Idempotent: the unique {customer, month, year} index makes re-runs safe -
 * existing bills (pending or finalized) are returned untouched, never duplicated
 * and never silently modified.
 */
export async function generateBillsForMonth(year, month) {
  const summary = { created: 0, existing: 0, skipped: 0, bills: [] };
  const customerIds = await allCustomerIds();

  for (const customerId of customerIds) {
    const existing = await MonthlyBill.findOne({ customer: customerId, month, year }).lean();
    if (existing) {
      summary.existing += 1;
      summary.bills.push(existing);
      continue;
    }
    const applicable = await isApplicableForMonth(customerId, null, year, month);
    if (!applicable) {
      summary.skipped += 1;
      continue;
    }
    const figures = await computeMonthFigures(customerId, year, month);
    try {
      const bill = await MonthlyBill.create({
        customer: customerId,
        month,
        year,
        openingOutstandingPaise: figures.openingPaise,
        milkChargesPaise: figures.chargesPaise,
        paymentsPaise: figures.paymentsPaise,
        closingOutstandingPaise: figures.closingPaise,
        status: 'pending',
      });
      summary.created += 1;
      summary.bills.push(bill.toObject());
    } catch (err) {
      // Duplicate-key race: someone else generated it first. That is fine.
      if (err && err.code === 11000) {
        summary.existing += 1;
        const again = await MonthlyBill.findOne({ customer: customerId, month, year }).lean();
        if (again) summary.bills.push(again);
      } else {
        throw err;
      }
    }
  }
  return summary;
}

/**
 * On application start: generate any missing bills for completed months
 * (oldest first). This recovers month-end processing that was missed while
 * the server was offline - all source sales/payments are already persisted,
 * and generation is idempotent, so catching up is always safe.
 */
export async function recoverMissedBills() {
  const today = monthOfDateKey(toDateKey());

  // Earliest month that might need bills: the earliest bill or activity month.
  const earliestBill = await MonthlyBill.findOne({}).sort({ year: 1, month: 1 }).lean();
  let cursor;
  if (earliestBill) {
    cursor = { year: earliestBill.year, month: earliestBill.month };
  } else {
    // No bills yet: start from the previous month (there is nothing earlier
    // to generate until sales/opening balances exist, and generation is
    // applicability-checked, so starting here is safe and cheap).
    cursor = previousMonth(today.year, today.month);
  }

  const results = [];
  while (compareMonth(cursor, today) < 0) {
    if (isCompletedMonth(cursor.year, cursor.month)) {
      const summary = await generateBillsForMonth(cursor.year, cursor.month);
      if (summary.created > 0) {
        console.log(`[billing] Startup recovery generated ${summary.created} pending bill(s) for ${cursor.year}-${String(cursor.month).padStart(2, '0')}`);
      }
      results.push({ year: cursor.year, month: cursor.month, created: summary.created });
    }
    cursor = cursor.month === 12 ? { year: cursor.year + 1, month: 1 } : { year: cursor.year, month: cursor.month + 1 };
  }
  return results;
}

export function startBillingScheduler() {
  // Runs at 00:05 IST on the 1st of every month (cron expression is in server
  // local time; deployment should run with TZ=Asia/Kolkata).
  let cron;
  return import('node-cron').then((mod) => {
    cron = mod.default;
    cron.schedule('5 0 1 * *', async () => {
      try {
        const today = monthOfDateKey(toDateKey());
        const target = previousMonth(today.year, today.month);
        const summary = await generateBillsForMonth(target.year, target.month);
        console.log(`[billing] Month-end batch for ${target.year}-${String(target.month).padStart(2, '0')}: created=${summary.created} existing=${summary.existing} skipped=${summary.skipped}`);
      } catch (err) {
        console.error('[billing] Month-end batch failed:', err);
      }
    });
    console.log('[billing] Month-end scheduler started (01st 00:05 server time; run with TZ=Asia/Kolkata).');
    return cron;
  });
}
