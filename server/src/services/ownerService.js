import { config } from '../config/env.js';
import { User } from '../models/User.js';

/** Create the single owner account from environment values if none exists. */
export async function ensureOwner() {
  const existing = await User.findOne({ role: 'owner' });
  if (existing) return existing;
  const user = new User({
    name: config.ownerName,
    email: config.ownerEmail.toLowerCase(),
    role: 'owner',
    loginEnabled: true,
  });
  await user.setPassword(config.ownerPassword);
  await user.save();
  console.log(`[owner] Created owner account ${user.email} (change the password after first login is not required - it comes from OWNER_PASSWORD)`);
  return user;
}
