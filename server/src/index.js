import { config } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';
import { ensureOwner } from './services/ownerService.js';
import { recoverMissedBills, startBillingScheduler } from './services/billingService.js';

async function main() {
  await connectDb(config.mongoUri);
  console.log('[db] Connected to MongoDB');

  await ensureOwner();

  // Recover any month-end billing missed while the server was offline.
  try {
    await recoverMissedBills();
  } catch (err) {
    console.error('[billing] Startup recovery failed (server still starts):', err);
  }

  if (config.runScheduler) {
    await startBillingScheduler();
  }

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`[server] DairyDesk API listening on http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error('[server] Failed to start:', err);
  process.exit(1);
});
