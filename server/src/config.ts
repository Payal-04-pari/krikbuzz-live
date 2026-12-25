import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const isTest = process.env.NODE_ENV === 'test';
const devFallbackSecret = crypto
  .createHash('sha256')
  .update(`krikbuzz-ephemeral-${process.pid}`)
  .digest('hex');

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isTest,
  instanceId: process.env.INSTANCE_ID || `api-${process.pid}`,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || '',
  redisUrl: process.env.REDIS_URL || '',
  jwtSecret:
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV === 'production'
      ? ''
      : devFallbackSecret),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
  simulatorIntervalMs: Math.max(1000, Number(process.env.SIMULATOR_INTERVAL_MS || 2800)),
  demoMatchId: process.env.DEMO_MATCH_ID || 'demo',
  demoOversPerInnings: Math.max(2, Math.min(20, Number(process.env.DEMO_OVERS_PER_INNINGS || 20))),
  useInMemoryStore: process.env.USE_IN_MEMORY_STORE === 'true' || isTest,
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL || 'admin@krikbuzz.live',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || '',
};

if (config.nodeEnv === 'production' && !config.jwtSecret) {
  throw new Error('JWT_SECRET must be set in production.');
}
