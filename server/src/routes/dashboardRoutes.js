import { Router } from 'express';
import { getDashboardStats, getMonthlyMatrix, getCustomerMonthlyRecords } from '../services/dashboardService.js';
import { getCustomerOr404 } from '../services/customerService.js';
import { parseMonthQuery, currentMonth } from '../utils/dates.js';
import { badRequest } from '../utils/errors.js';

export const dashboardRouter = Router();

function resolveMonth(req) {
  const parsed = parseMonthQuery(req.query);
  if (parsed) return parsed;
  // Default to the current month when month/year are not supplied.
  if (req.query.month === undefined && req.query.year === undefined) return currentMonth();
  throw badRequest('month (1-12) and year are required.');
}

dashboardRouter.get('/stats', async (req, res, next) => {
  try {
    const stats = await getDashboardStats();
    return res.json({ stats });
  } catch (err) { return next(err); }
});

dashboardRouter.get('/matrix', async (req, res, next) => {
  try {
    const { year, month } = resolveMonth(req);
    const matrix = await getMonthlyMatrix(year, month);
    return res.json({ matrix });
  } catch (err) { return next(err); }
});

// Mounted separately in app.js under /api/monthly-records
export const monthlyRecordsRouter = Router();

monthlyRecordsRouter.get('/customer/:customerId', async (req, res, next) => {
  try {
    const { year, month } = resolveMonth(req);
    const customer = await getCustomerOr404(req.params.customerId);
    const records = await getCustomerMonthlyRecords(customer, year, month);
    return res.json({ records });
  } catch (err) { return next(err); }
});
