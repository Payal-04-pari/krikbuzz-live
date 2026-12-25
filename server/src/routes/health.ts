import { Router } from 'express';
import { config } from '../config.js';
import { isGeminiConfigured } from '../ai/gemini.js';
import type { PubSubBus } from '../services/redis.js';

export function createHealthRouter(bus: PubSubBus, getWsCount: () => number): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'krikbuzz-live-api',
      instanceId: config.instanceId,
      store: config.useInMemoryStore ? 'memory' : 'postgresql',
      pubsub: bus.mode,
      geminiConfigured: isGeminiConfigured(),
      wsClients: getWsCount(),
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
