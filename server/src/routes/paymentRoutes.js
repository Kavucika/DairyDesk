import { Router } from 'express';
import { bulkSavePayments, listPayments, paymentSummary } from '../services/paymentService.js';
import { parseMonthQuery } from '../utils/dates.js';

export const paymentRouter = Router();

// NOTE: '/summary' must be registered before any '/:id'-style route (none exist
// here, but ordering keeps intent clear).
paymentRouter.get('/summary', async (req, res, next) => {
  try {
    const summary = await paymentSummary();
    return res.json({ summary });
  } catch (err) { return next(err); }
});

paymentRouter.post('/bulk', async (req, res, next) => {
  try {
    const result = await bulkSavePayments(req.user, req.body || {});
    return res.status(201).json(result);
  } catch (err) { return next(err); }
});

paymentRouter.get('/', async (req, res, next) => {
  try {
    const parsed = parseMonthQuery(req.query);
    const payments = await listPayments({
      customerId: req.query.customerId,
      month: parsed?.month,
      year: parsed?.year,
    });
    return res.json({ payments });
  } catch (err) { return next(err); }
});
