import { Router } from 'express';
import {
  getPortalMonthlyView, getPortalPayments, getPortalBalance, submitPortalIssue,
} from '../services/customerPortalService.js';

export const customerPortalRouter = Router();

// Every handler resolves the customer from the authenticated session only.
customerPortalRouter.get('/monthly-view', async (req, res, next) => {
  try {
    const view = await getPortalMonthlyView(req);
    return res.json(view);
  } catch (err) { return next(err); }
});

customerPortalRouter.get('/payments', async (req, res, next) => {
  try {
    const payments = await getPortalPayments(req);
    return res.json({ payments });
  } catch (err) { return next(err); }
});

customerPortalRouter.get('/balance', async (req, res, next) => {
  try {
    const balance = await getPortalBalance(req);
    return res.json(balance);
  } catch (err) { return next(err); }
});

customerPortalRouter.post('/issues', async (req, res, next) => {
  try {
    const issue = await submitPortalIssue(req);
    return res.status(201).json({ issue });
  } catch (err) { return next(err); }
});
