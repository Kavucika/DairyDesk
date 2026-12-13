import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 4000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dairydesk',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  ownerEmail: process.env.OWNER_EMAIL || 'owner@dairydesk.local',
  ownerPassword: process.env.OWNER_PASSWORD || 'owner1234',
  ownerName: process.env.OWNER_NAME || 'Owner',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  runScheduler: process.env.RUN_SCHEDULER !== 'false',
};

if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  console.warn('[config] JWT_SECRET is not set - using an insecure development secret. Set it in production.');
}
