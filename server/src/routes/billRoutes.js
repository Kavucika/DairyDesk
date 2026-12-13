import { Router } from 'express';
import { MonthlyBill } from '../models/MonthlyBill.js';
import { Customer } from '../models/Customer.js';
import { generateBillsForMonth } from '../services/billingService.js';
import { sumAdjustmentsPaise } from '../services/balanceService.js';
import { parseMonthQuery } from '../utils/dates.js';
import { badRequest, notFound, HttpError } from '../utils/errors.js';

export const billRouter = Router();

async function billView(bill) {
  const customer = bill.customer ? await Customer.findById(bill.customer).lean() : null;
  const adjustmentsPaise = await sumAdjustmentsPaise(bill.customer, bill.year, bill.month);
  return {
    id: bill._id.toString(),
    customerId: bill.customer.toString(),
    customerName: customer ? customer.name : null,
    month: bill.month,
    year: bill.year,
    openingOutstandingPaise: bill.openingOutstandingPaise,
    milkChargesPaise: bill.milkChargesPaise,
    paymentsPaise: bill.paymentsPaise,
    adjustmentsPaise,
    closingOutstandingPaise: bill.closingOutstandingPaise,
    isCredit: bill.closingOutstandingPaise < 0,
    status: bill.status,
    generatedAt: bill.generatedAt,
    finalizedAt: bill.finalizedAt,
  };
}

/** Manual trigger of the same idempotent batch used by the scheduler and startup recovery. */
billRouter.post('/generate-month', async (req, res, next) => {
  try {
    const parsed = parseMonthQuery(req.body || {});
    if (!parsed) throw badRequest('month (1-12) and year are required.');
    const summary = await generateBillsForMonth(parsed.year, parsed.month);
    const bills = [];
    for (const b of summary.bills) bills.push(await billView(b));
    return res.json({
      month: parsed.month,
      year: parsed.year,
      created: summary.created,
      existing: summary.existing,
      skipped: summary.skipped,
      bills,
    });
  } catch (err) { return next(err); }
});

billRouter.get('/', async (req, res, next) => {
  try {
    const filter = {};
    const parsed = parseMonthQuery(req.query);
    if (parsed) { filter.month = parsed.month; filter.year = parsed.year; }
    if (req.query.status === 'pending' || req.query.status === 'finalized') filter.status = req.query.status;
    if (req.query.customerId) filter.customer = req.query.customerId;
    const docs = await MonthlyBill.find(filter).sort({ year: -1, month: -1 }).lean();
    const bills = [];
    for (const d of docs) bills.push(await billView(d));
    return res.json({ bills });
  } catch (err) { return next(err); }
});

billRouter.get('/:id', async (req, res, next) => {
  try {
    const bill = await MonthlyBill.findById(req.params.id);
    if (!bill) throw notFound('Bill');
    return res.json({ bill: await billView(bill) });
  } catch (err) { return next(err); }
});

/**
 * Owner review -> finalize. A finalized bill can never be modified afterwards:
 * there is no edit endpoint, and re-finalizing is a safe no-op error.
 */
billRouter.post('/:id/finalize', async (req, res, next) => {
  try {
    const bill = await MonthlyBill.findById(req.params.id);
    if (!bill) throw notFound('Bill');
    if (bill.status === 'finalized') {
      throw new HttpError(409, 'This bill is already finalized and cannot be changed.');
    }
    bill.status = 'finalized';
    bill.finalizedAt = new Date();
    bill.finalizedBy = req.user._id;
    await bill.save();
    return res.json({ bill: await billView(bill) });
  } catch (err) { return next(err); }
});
