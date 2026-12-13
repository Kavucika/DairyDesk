import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './config/env.js';
import { authMiddleware, requireOwner, requireCustomer } from './services/authService.js';
import { errorHandler } from './utils/errors.js';
import { authRouter } from './routes/authRoutes.js';
import { customerRouter } from './routes/customerRoutes.js';
import { adjustmentRouter } from './routes/adjustmentRoutes.js';
import { dailySaleRouter } from './routes/dailySaleRoutes.js';
import { dashboardRouter, monthlyRecordsRouter } from './routes/dashboardRoutes.js';
import { billRouter } from './routes/billRoutes.js';
import { paymentRouter } from './routes/paymentRoutes.js';
import { customerPortalRouter } from './routes/customerPortalRoutes.js';
import { issueRouter } from './routes/issueRoutes.js';

export function createApp() {
  const app = express();
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());
  app.use(authMiddleware);

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.use('/api/auth', authRouter);

  // Feature routers are mounted in their build phases.
  const notYet = (req, res) => res.status(501).json({ error: 'Not implemented yet.' });
  app.use('/api/customers', requireOwner, customerRouter);
  app.use('/api/adjustments', requireOwner, adjustmentRouter);
  app.use('/api/daily-sales', requireOwner, dailySaleRouter);
  app.use('/api/dashboard', requireOwner, dashboardRouter);
  app.use('/api/monthly-records', requireOwner, monthlyRecordsRouter);
  app.use('/api/bills', requireOwner, billRouter);
  app.use('/api/payments', requireOwner, paymentRouter);
  app.use('/api/customer', requireCustomer, customerPortalRouter);
  app.use('/api/issues', requireOwner, issueRouter);

  app.use(errorHandler);
  return app;
}
