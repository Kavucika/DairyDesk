import { Router } from 'express';
import { listIssues, resolveIssue } from '../services/issueService.js';

export const issueRouter = Router();

issueRouter.get('/', async (req, res, next) => {
  try {
    const issues = await listIssues({ status: req.query.status });
    return res.json({ issues });
  } catch (err) { return next(err); }
});

issueRouter.put('/:id/resolve', async (req, res, next) => {
  try {
    const result = await resolveIssue(req.user, req.params.id, req.body || {});
    return res.json(result);
  } catch (err) { return next(err); }
});
