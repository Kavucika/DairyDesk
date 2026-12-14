import { Router } from 'express';
import { createAdjustment, listAdjustments } from '../services/adjustmentService.js';

export const adjustmentRouter = Router();

adjustmentRouter.get('/', async (req, res, next) => {
  try {
    const adjustments = await listAdjustments(req.query.customerId);
    return res.json({ adjustments });
  } catch (err) { return next(err); }
});

adjustmentRouter.post('/', async (req, res, next) => {
  try {
    const adjustment = await createAdjustment(req.user, req.body || {});
    return res.status(201).json({ adjustment: adjustment.toJSONView() });
  } catch (err) { return next(err); }
});
