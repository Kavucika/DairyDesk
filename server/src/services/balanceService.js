import mongoose from 'mongoose';
import { Customer } from '../models/Customer.js';
import { DailySale } from '../models/DailySale.js';
import { Payment } from '../models/Payment.js';
import { Adjustment } from '../models/Adjustment.js';
import { OpeningBalance } from '../models/OpeningBalance.js';
import { MonthlyBill } from '../models/MonthlyBill.js';
import { monthKeyOf, previousMonth, compareMonth, monthIndex } from '../utils/dates.js';

/**
 * The single source of truth for money math.
 *
 * Balance for a customer up to (and including) a month =
 *   opening balance (first applicable month only, counted once)
 *   + sum of all milk charges up to that month
 *   - sum of all payments up to that month
 *   + sum of all adjustment deltas effective up to that month
 *
 * Once a month is finalized, its bill snapshot is that month's truth; later
 * corrections never rewrite it - adjustments take effect in their own month.
 * Excess payments therefore appear naturally as a negative (credit) balance.
 */

export function saleAmountPaise(sale) {
  const totalMl = sale.morningMilliLitres + sale.eveningMilliLitres;
  return Math.round((totalMl * sale.ratePaise) / 1000);
}

export async function getOpeningBalance(customerId) {
  const ob = await OpeningBalance.findOne({ customer: customerId }).lean();
  return ob || null;
}

/** Opening-balance amount plus any opening-balance adjustments, for its effective month. */
export async function getOpeningAmountPaise(customerId) {
  const ob = await getOpeningBalance(customerId);
  if (!ob) return 0;
  const adjs = await Adjustment.find({
    customer: customerId,
    entityType: 'opening-balance',
    effectiveYear: ob.effectiveYear,
    effectiveMonth: ob.effectiveMonth,
  }).lean();
  return ob.amountPaise + adjs.reduce((s, a) => s + a.deltaPaise, 0);
}

export async function sumChargesPaise(customerId, fromDateKey, toDateKey) {
  const sales = await DailySale.find({
    customer: customerId,
    date: { $gte: fromDateKey, $lte: toDateKey },
  }).lean();
  return sales.reduce((s, sale) => s + saleAmountPaise(sale), 0);
}

export async function sumPaymentsPaise(customerId, fromDateKey, toDateKey) {
  const payments = await Payment.find({
    customer: customerId,
    date: { $gte: fromDateKey, $lte: toDateKey },
  }).lean();
  return payments.reduce((s, p) => s + p.amountPaise, 0);
}

export async function sumAdjustmentsPaise(customerId, year, month, { upToMonth = false } = {}) {
  const idx = monthIndex(year, month);
  const adjs = await Adjustment.find({ customer: customerId }).lean();
  return adjs
    // Opening-balance adjustments are folded into the opening amount itself
    // (getOpeningAmountPaise), so they must not be counted again here.
    .filter((a) => a.entityType !== 'opening-balance')
    .filter((a) => (upToMonth ? monthIndex(a.effectiveYear, a.effectiveMonth) <= idx : monthIndex(a.effectiveYear, a.effectiveMonth) === idx))
    .reduce((s, a) => s + a.deltaPaise, 0);
}

async function hasAnyActivityBefore(customerId, year, month) {
  const idx = monthIndex(year, month);
  const [sales, payments, adjustments, bills, ob] = await Promise.all([
    DailySale.find({ customer: customerId }).select('date').lean(),
    Payment.find({ customer: customerId }).select('date').lean(),
    Adjustment.find({ customer: customerId }).select('effectiveYear effectiveMonth').lean(),
    MonthlyBill.find({ customer: customerId }).select('year month').lean(),
    OpeningBalance.findOne({ customer: customerId }).lean(),
  ]);
  const before = (y, m) => monthIndex(y, m) < idx;
  if (sales.some((s) => { const [y, mo] = s.date.split('-').map(Number); return before(y, mo); })) return true;
  if (payments.some((p) => { const [y, mo] = p.date.split('-').map(Number); return before(y, mo); })) return true;
  if (adjustments.some((a) => before(a.effectiveYear, a.effectiveMonth))) return true;
  if (bills.some((b) => before(b.year, b.month))) return true;
  if (ob && before(ob.effectiveYear, ob.effectiveMonth)) return true;
  return false;
}

function toDateRange(year, month) {
  const from = `${monthKeyOf(year, month)}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const to = `${monthKeyOf(year, month)}-${String(lastDay).padStart(2, '0')}`;
  return { from, to };
}

/**
 * Compute the figures for one customer's bill for (year, month).
 * opening = previous month's closing (recursively derived, preferring the
 * finalized snapshot when one exists) or the opening balance in its
 * effective month. Adjustments effective in this month are folded into
 * paymentsPaise-equivalent so the formula stays:
 *   closing = opening + charges - payments + adjustmentsDelta
 * We return them separately for display and fold them into closing.
 */
export async function computeMonthFigures(customerId, year, month) {
  const { from, to } = toDateRange(year, month);
  const prev = previousMonth(year, month);

  const prevFinalized = await MonthlyBill.findOne({
    customer: customerId, month: prev.month, year: prev.year, status: 'finalized',
  }).lean();

  let openingPaise;
  if (prevFinalized) {
    openingPaise = prevFinalized.closingOutstandingPaise;
  } else {
    const ob = await getOpeningBalance(customerId);
    const obMonth = ob ? { year: ob.effectiveYear, month: ob.effectiveMonth } : null;
    if (obMonth && compareMonth(obMonth, { year, month }) === 0) {
      // First applicable month: the immutable opening balance (plus its
      // adjustments), counted exactly once.
      openingPaise = await getOpeningAmountPaise(customerId);
    } else if (obMonth && compareMonth(obMonth, { year, month }) > 0) {
      openingPaise = 0; // this month is before the opening balance takes effect
    } else if (await hasAnyActivityBefore(customerId, year, month)) {
      // No finalized previous bill: derive the opening from the previous
      // month's computed closing so history always carries forward.
      const prevFigures = await computeMonthFigures(customerId, prev.year, prev.month);
      openingPaise = prevFigures.closingPaise;
    } else {
      openingPaise = 0;
    }
  }

  const chargesPaise = await sumChargesPaise(customerId, from, to);
  const paymentsPaise = await sumPaymentsPaise(customerId, from, to);
  const adjustmentsPaise = await sumAdjustmentsPaise(customerId, year, month);
  const closingPaise = openingPaise + chargesPaise - paymentsPaise + adjustmentsPaise;

  return {
    openingPaise,
    chargesPaise,
    paymentsPaise,
    adjustmentsPaise,
    closingPaise,
  };
}

/** Derived current balance (negative = customer credit). */
export async function getCustomerBalancePaise(customerId, upTo = null) {
  const today = upTo || new Date();
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth() + 1;
  const figures = await computeMonthFigures(customerId, y, m);
  // Add partial current-month activity after "today" is not needed: the month
  // figures already include everything recorded to date in this month.
  return figures.closingPaise;
}

/** Is this customer applicable for billing in (year, month)? */
export async function isApplicableForMonth(customerId, customer, year, month) {
  const { from, to } = toDateRange(year, month);
  const [salesCount, paymentsCount, adjsCount] = await Promise.all([
    DailySale.countDocuments({ customer: customerId, date: { $gte: from, $lte: to } }),
    Payment.countDocuments({ customer: customerId, date: { $gte: from, $lte: to } }),
    Adjustment.countDocuments({
      customer: customerId,
      effectiveYear: year,
      effectiveMonth: month,
      entityType: { $ne: 'opening-balance' },
    }),
  ]);
  if (salesCount > 0 || paymentsCount > 0 || adjsCount > 0) return true;

  const ob = await getOpeningBalance(customerId);
  if (ob && ob.effectiveYear === year && ob.effectiveMonth === month) return true;

  // Carried-forward closing balance (a previous bill exists).
  const anyBill = await MonthlyBill.exists({
    customer: customerId,
    $or: [
      { year: { $lt: year } },
      { year, month: { $lt: month } },
    ],
  });
  return Boolean(anyBill);
}

export async function allCustomerIds() {
  const customers = await Customer.find({}).select('_id').lean();
  return customers.map((c) => c._id);
}

export function isValidObjectId(id) {
  return Boolean(id) && mongoose.Types.ObjectId.isValid(String(id));
}
