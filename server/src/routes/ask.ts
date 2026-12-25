import { Router } from 'express';
import { z } from 'zod';
import type { AppStore } from '../store/interface.js';
import { askTheMatch } from '../ai/askMatch.js';

const askSchema = z.object({
  question: z.string().trim().min(2, 'Please ask a short question.').max(300, 'Question is too long.'),
});

export function createAskRouter(store: AppStore): Router {
  const router = Router({ mergeParams: true });

  router.post('/:id/ask', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = askSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid question.' });
        return;
      }

      const balls = await store.getBalls(match.id, 0);
      const result = await askTheMatch(match, balls, parsed.data.question);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
