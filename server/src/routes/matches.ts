import { Router } from 'express';
import { z } from 'zod';
import { buildFullScorecard, buildLiveScoreSnapshot } from '../engine/scoring.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import type { MatchService } from '../services/matchService.js';

const simulateSchema = z
  .object({
    action: z.enum(['step', 'start', 'stop', 'reset']).optional().default('step'),
    count: z.number().int().min(1).max(24).optional().default(1),
  })
  .optional();

export function createMatchesRouter(matchService: MatchService, getWsCount: (matchId: string) => number): Router {
  const router = Router();
  const { store } = matchService;

  router.get('/', async (_req, res, next) => {
    try {
      const matches = await store.listMatches();
      const enriched = await Promise.all(
        matches.map(async (match) => {
          const balls = await store.getBalls(match.id, 0);
          const live = buildLiveScoreSnapshot(match, balls);
          return {
            ...match,
            live,
            activeViewers: getWsCount(match.id),
          };
        }),
      );
      res.json({ matches: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const match = await store.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const [balls, summaries] = await Promise.all([
        store.getBalls(match.id, 0),
        store.getInningsSummaries(match.id),
      ]);
      const live = buildLiveScoreSnapshot(match, balls);
      res.json({
        match: {
          ...match,
          activeViewers: getWsCount(match.id),
        },
        live,
        inningsSummaries: summaries,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/balls', async (req, res, next) => {
    try {
      const match = await store.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const sinceRaw = Number(req.query.since ?? '0');
      const since = Number.isFinite(sinceRaw) && sinceRaw >= 0 ? Math.floor(sinceRaw) : 0;
      const balls = await store.getBalls(match.id, since);
      res.json({
        matchId: match.id,
        since,
        lastSeq: match.lastSeq,
        balls,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/scorecard', async (req, res, next) => {
    try {
      const match = await store.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const [balls, summaries] = await Promise.all([
        store.getBalls(match.id, 0),
        store.getInningsSummaries(match.id),
      ]);
      const scorecard = buildFullScorecard(match, balls, summaries);
      res.json(scorecard);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = simulateSchema.safeParse(req.body);
      const action = parsed.success ? parsed.data?.action ?? 'step' : 'step';
      const count = parsed.success ? parsed.data?.count ?? 1 : 1;

      if (action === 'start') {
        const updated = await matchService.setSimulatorRunning(match.id, true);
        res.json({ status: 'started', match: updated });
        return;
      }

      if (action === 'stop') {
        const updated = await matchService.setSimulatorRunning(match.id, false);
        res.json({ status: 'stopped', match: updated });
        return;
      }

      if (action === 'reset') {
        const updated = await matchService.resetMatch(match.id);
        res.json({ status: 'reset', match: updated });
        return;
      }

      const generated = [];
      for (let i = 0; i < count; i++) {
        const ball = await matchService.simulateOneBall(match.id);
        if (!ball) break;
        generated.push(ball);
      }
      const latestMatch = await store.getMatch(match.id);
      const allBalls = await store.getBalls(match.id, 0);
      const live = latestMatch ? buildLiveScoreSnapshot(latestMatch, allBalls) : null;

      res.json({
        status: 'simulated',
        count: generated.length,
        ball: generated[generated.length - 1] ?? null,
        balls: generated,
        live,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
