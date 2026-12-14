import { config } from '../src/config/env.js';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { ensureOwner } from '../src/services/ownerService.js';

await connectDb(config.mongoUri);
const owner = await ensureOwner();
console.log(`Owner ready: ${owner.email}`);
await disconnectDb();
process.exit(0);
