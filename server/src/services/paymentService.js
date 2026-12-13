import mongoose from 'mongoose';
import { Payment, PAYMENT_METHODS } from '../models/Payment.js';
import { Customer } from '../models/Customer.js';
import { badRequest, notFound } from '../utils/errors.js';
import { isValidDateKey, monthOfDateKey } from '../utils/dates.js';
import { rupeesToPaise } from '../utils/money.js';

/**
 * Quick bulk payment entry.
 *
 * Reliability contract (plan Phase 6):
 *  - The whole bulk save runs inside ONE MongoDB session transaction:
 *    every payment commits together or the entire batch rolls back.
 *  - Duplicate submissions are impossible: each payment carries the
 *    client-generated bulkRequestId, and {bulkRequestId, customer} is unique.
 *    A retry with the same key returns the already-saved payments.
 *  - Payments are individual, never edited/deleted records; corrections are
 *    Adjustment records. Excess amounts become credit through derivation.
 */
export async function bulkSavePayments(ownerUser, body) {
  const { date, payments, clientRequestId } = body || {};
  if (!isValidDateKey(date)) throw badRequest('date must be a valid YYYY-MM-DD date.');
  if (!clientRequestId || typeof clientRequestId !== 'string' || clientRequestId.length < 8) {
    throw badRequest('clientRequestId (idempotency key) is required.');
  }
  if (!Array.isArray(payments) || payments.length === 0) {
    throw badRequest('payments must be a non-empty array.');
  }

  // Idempotent retry: this exact submission was already applied.
  const already = await Payment.find({ bulkRequestId: clientRequestId }).lean();
  if (already.length > 0) {
    return { date, clientRequestId, duplicatesPrevented: true, payments: already.map(viewOf) };
  }

  // Validate every row BEFORE opening the transaction.
  const validated = [];
  for (const row of payments) {
    const { customerId, amount, method, remarks } = row || {};
    if (!customerId) throw badRequest('Each payment needs a customerId.');
    const customer = await Customer.findById(customerId);
    if (!customer) throw notFound('Customer');
    if (customer.status !== 'active') {
      throw badRequest(`Customer "${customer.name}" is inactive and cannot receive new payments.`);
    }
    if (!PAYMENT_METHODS.includes(method)) {
      throw badRequest(`Payment method for ${customer.name} must be one of: ${PAYMENT_METHODS.join(', ')}.`);
    }
    const amountPaise = rupeesToPaise(amount);
    if (amountPaise === null || amountPaise <= 0) {
      throw badRequest(`Payment amount for ${customer.name} must be greater than zero.`);
    }
    validated.push({
      customer: customer._id,
      customerName: customer.name,
      amountPaise,
      date,
      method,
      remarks: typeof remarks === 'string' ? remarks.trim().slice(0, 200) : '',
      bulkRequestId: clientRequestId,
      recordedBy: ownerUser._id,
    });
  }

  // One customer can appear only once in a single bulk submission.
  const seen = new Set();
  for (const v of validated) {
    const key = v.customer.toString();
    if (seen.has(key)) throw badRequest(`Duplicate row for customer ${v.customerName} in this submission.`);
    seen.add(key);
  }

  const session = await mongoose.startSession();
  try {
    let created = [];
    await session.withTransaction(async () => {
      created = await Payment.create(validated, { session, ordered: true });
    });
    return {
      date,
      clientRequestId,
      duplicatesPrevented: false,
      payments: created.map(viewOf),
    };
  } catch (err) {
    // Transaction aborted: nothing was written. If the failure was a
    // duplicate-key race with an identical retry, return the saved records.
    const existing = await Payment.find({ bulkRequestId: clientRequestId }).lean();
    if (existing.length > 0 && err && err.code === 11000) {
      return { date, clientRequestId, duplicatesPrevented: true, payments: existing.map(viewOf) };
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

function viewOf(p) {
  return {
    id: p._id.toString(),
    customerId: p.customer.toString(),
    amountPaise: p.amountPaise,
    date: p.date,
    method: p.method,
    remarks: p.remarks || '',
    createdAt: p.createdAt,
  };
}

export async function listPayments({ customerId, month, year } = {}) {
  const filter = {};
  if (customerId) filter.customer = customerId;
  if (month && year) {
    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    filter.date = { $gte: `${prefix}-01`, $lte: `${prefix}-31` };
  }
  const docs = await Payment.find(filter).sort({ date: -1, createdAt: -1 }).lean();
  return docs.map(viewOf);
}

/** Payment summary per customer (totals), derived from preserved records. */
export async function paymentSummary() {
  const groups = await Payment.aggregate([
    {
      $group: {
        _id: '$customer',
        totalPaise: { $sum: '$amountPaise' },
        count: { $sum: 1 },
      },
    },
  ]);
  const out = [];
  for (const g of groups) {
    const customer = await Customer.findById(g._id).select('name').lean();
    out.push({
      customerId: g._id.toString(),
      customerName: customer ? customer.name : null,
      totalPaise: g.totalPaise,
      paymentCount: g.count,
    });
  }
  return out;
}

export { monthOfDateKey };
