import { Router } from 'express';
import { bulkSaveDailyEntries, getEntriesForDate, getTodayEntries } from '../services/dailySaleService.js';
import { badRequest } from '../utils/errors.js';

export const dailySaleRouter = Router();

dailySaleRouter.get('/by-date/:date', async (req, res, next) => {
  try {
    const entries = await getEntriesForDate(req.params.date);
    return res.json({ date: req.params.date, entries });
  } catch (err) { return next(err); }
});

dailySaleRouter.get('/today', async (req, res, next) => {
  try {
    const entries = await getTodayEntries();
    return res.json({ entries });
  } catch (err) { return next(err); }
});

dailySaleRouter.post('/bulk', async (req, res, next) => {
  try {
    const { date, entries } = req.body || {};
    if (!date) throw badRequest('date is required (YYYY-MM-DD).');
    const results = await bulkSaveDailyEntries(date, entries);
    return res.json({ date, results });
  } catch (err) { return next(err); }
});
