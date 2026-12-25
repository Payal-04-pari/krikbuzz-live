import http from 'node:http';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { isGeminiConfigured } from './ai/gemini.js';
import { PrismaStore } from './store/prismaStore.js';
import { MemoryStore } from './store/memoryStore.js';
import type { AppStore } from './store/interface.js';
import { RedisBus } from './services/redis.js';
import { PredictionService } from './services/predictions.js';
import { MatchService } from './services/matchService.js';
import { MatchWebSocketHub } from './ws/hub.js';
import { createApp } from './app.js';

async function bootstrap() {
  let store: AppStore;

  if (config.useInMemoryStore) {
    console.warn('[db] USE_IN_MEMORY_STORE=true — running with isolated in-memory store (dev/test only).');
    store = new MemoryStore();
  } else {
    store = new PrismaStore();
  }

  await store.init();

  const bus = new RedisBus(config.redisUrl, true);
  await bus.init();
  console.log(`[pubsub] mode=${bus.mode}${bus.isRedisConnected ? ' (connected)' : ' (local fallback)'}`);

  if (!isGeminiConfigured()) {
    console.warn('[ai] GEMINI_API_KEY is not set. Using grounded deterministic stats/commentary fallbacks until configured.');
  }

  const predictions = new PredictionService(store);
  const matchService = new MatchService(store, bus, predictions);
  await matchService.ensureDemoMatch();

  // Seed default accounts in memory-preview mode so devs can sign in right away
  if (config.useInMemoryStore) {
    const adminEmail = config.seedAdminEmail || 'admin@krikbuzz.live';
    if (!(await store.findUserByEmail(adminEmail))) {
      await store.createUser({
        email: adminEmail,
        name: 'Match Admin',
        passwordHash: await bcrypt.hash(config.seedAdminPassword || 'Admin@12345', 10),
        role: 'admin',
      });
    }
    if (!(await store.findUserByEmail('fan@krikbuzz.live'))) {
      await store.createUser({
        email: 'fan@krikbuzz.live',
        name: 'Virat Fan',
        passwordHash: await bcrypt.hash('Fan@12345', 10),
        role: 'fan',
      });
    }
  }

  let wsHub: MatchWebSocketHub | null = null;
  const { app } = createApp({
    store,
    bus,
    matchService,
    getWsCount: (matchId) => wsHub?.getConnectionCount(matchId) ?? 0,
  });

  const server = http.createServer(app);
  wsHub = new MatchWebSocketHub(server, store, bus);

  server.listen(config.port, () => {
    console.log(`[server] Krikbuzz Live API & WS listening on http://localhost:${config.port} (instance ${config.instanceId})`);
    matchService.startDemoSimulator();
  });

  const shutdown = async () => {
    console.log('[server] shutting down...');
    matchService.stopDemoSimulator();
    wsHub?.close();
    server.close();
    await bus.close();
    await store.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('[server] fatal startup error:', err);
  process.exit(1);
});
