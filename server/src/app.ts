import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { config } from './config.js';
import type { AppStore } from './store/interface.js';
import type { PubSubBus } from './services/redis.js';
import { MatchService } from './services/matchService.js';
import { PredictionService } from './services/predictions.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createChatRouter } from './routes/chat.js';
import { createAskRouter } from './routes/ask.js';

export interface AppDependencies {
  store: AppStore;
  bus: PubSubBus;
  matchService?: MatchService;
  getWsCount?: (matchId?: string) => number;
}

export function createApp(deps: AppDependencies) {
  const app = express();
  const predictions = new PredictionService(deps.store);
  const matchService = deps.matchService ?? new MatchService(deps.store, deps.bus, predictions);
  const getWsCount = deps.getWsCount ?? (() => 0);

  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((o) => o.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '512kb' }));

  app.use('/api/health', createHealthRouter(deps.bus, () => getWsCount()));
  app.use('/api/auth', createAuthRouter(deps.store));
  app.use('/api/matches', createMatchesRouter(matchService, (id) => getWsCount(id)));
  app.use('/api/admin/matches', createMatchesRouter(matchService, (id) => getWsCount(id)));
  app.use('/api/matches', createPredictionsRouter(deps.store, predictions));
  app.use('/api/matches', createChatRouter(deps.store, deps.bus));
  app.use('/api/matches', createAskRouter(deps.store));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[api] unhandled error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return { app, matchService, predictions };
}
