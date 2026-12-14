import { Router } from 'express';
import {
  createCustomer, listCustomers, updateCustomer, setCustomerStatus,
  setLoginAccess, resetCustomerPassword, getCustomerOr404, customerWithBalance,
} from '../services/customerService.js';

export const customerRouter = Router();

customerRouter.get('/', async (req, res, next) => {
  try {
    const customers = await listCustomers({ status: req.query.status });
    return res.json({ customers });
  } catch (err) { return next(err); }
});

customerRouter.post('/', async (req, res, next) => {
  try {
    const customer = await createCustomer(req.user, req.body || {});
    return res.status(201).json({ customer });
  } catch (err) { return next(err); }
});

customerRouter.get('/:id', async (req, res, next) => {
  try {
    const customer = await getCustomerOr404(req.params.id);
    return res.json({ customer: await customerWithBalance(customer) });
  } catch (err) { return next(err); }
});

customerRouter.put('/:id', async (req, res, next) => {
  try {
    const customer = await updateCustomer(req.params.id, req.body || {});
    return res.json({ customer });
  } catch (err) { return next(err); }
});

customerRouter.patch('/:id/status', async (req, res, next) => {
  try {
    const customer = await setCustomerStatus(req.params.id, req.body?.status);
    return res.json({ customer });
  } catch (err) { return next(err); }
});

customerRouter.patch('/:id/login-access', async (req, res, next) => {
  try {
    const customer = await setLoginAccess(req.params.id, req.body?.enabled);
    return res.json({ customer });
  } catch (err) { return next(err); }
});

customerRouter.post('/:id/reset-password', async (req, res, next) => {
  try {
    const customer = await resetCustomerPassword(req.params.id, req.body?.password);
    return res.json({ customer });
  } catch (err) { return next(err); }
});
