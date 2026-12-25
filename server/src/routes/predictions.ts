import { Router } from 'express';
import { z } from 'zod';
import { DuplicateError, type AppStore } from '../store/interface.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { PredictionError, type PredictionService } from '../services/predictions.js';

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

export function createPredictionsRouter(store: AppStore, predictions: PredictionService): Router {
  const router = Router({ mergeParams: true });

  router.post('/:id/predictions', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = predictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid prediction payload.' });
        return;
      }

      const saved = await predictions.submitPrediction(
        match,
        req.user!.id,
        parsed.data.innings,
        parsed.data.over,
        parsed.data.bucket,
      );

      res.status(201).json({ prediction: saved });
    } catch (err) {
      if (err instanceof PredictionError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      if (err instanceof DuplicateError) {
        res.status(409).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  router.get('/:id/predictions/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const list = await store.getPredictionsForUser(match.id, req.user!.id);
      res.json({ predictions: list });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/leaderboard', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const leaderboard = await predictions.getLeaderboard(match.id);
      res.json({ matchId: match.id, leaderboard });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
