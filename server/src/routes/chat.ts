import { Router } from 'express';
import { z } from 'zod';
import type { AppStore } from '../store/interface.js';
import type { PubSubBus } from '../services/redis.js';
import { moderateChatMessage } from '../ai/moderation.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(280, 'Message must be 280 characters or fewer.'),
});

const CHAT_ONE_PER_WINDOW_MS = 5_000;
const CHAT_MAX_PER_10S = 5;
const CHAT_MAX_PER_MINUTE = 10;
const CHAT_10S_WINDOW_MS = 10_000;
const CHAT_1M_WINDOW_MS = 60_000;

export function createChatRouter(store: AppStore, bus: PubSubBus): Router {
  const router = Router({ mergeParams: true });

  router.get('/:id/chat', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const limitRaw = Number(req.query.limit ?? '80');
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(200, Math.floor(limitRaw)) : 80;
      const messages = await store.getChatMessages(match.id, limit);
      res.json({ matchId: match.id, messages });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/chat', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await store.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
        return;
      }

      // Enforce both anti-spam windows: one message per 5 seconds and 10 per minute.
      const cooldown = await bus.checkRateLimit(
        `chat:${match.id}:${req.user!.id}:cooldown`,
        1,
        CHAT_ONE_PER_WINDOW_MS,
      );
      if (!cooldown.allowed) {
        res.setHeader('Retry-After', String(cooldown.retryAfterSec));
        res.status(429).json({
          error: `Please wait ${cooldown.retryAfterSec}s before sending another message.`,
          retryAfterSec: cooldown.retryAfterSec,
        });
        return;
      }

      const tenSecondLimit = await bus.checkRateLimit(
        `chat:${match.id}:${req.user!.id}:10s`,
        CHAT_MAX_PER_10S,
        CHAT_10S_WINDOW_MS,
      );
      if (!tenSecondLimit.allowed) {
        res.setHeader('Retry-After', String(tenSecondLimit.retryAfterSec));
        res.status(429).json({
          error: `Rate limit exceeded: max ${CHAT_MAX_PER_10S} messages per 10 seconds. Try again in ${tenSecondLimit.retryAfterSec}s.`,
          retryAfterSec: tenSecondLimit.retryAfterSec,
        });
        return;
      }

      const minuteLimit = await bus.checkRateLimit(
        `chat:${match.id}:${req.user!.id}:1m`,
        CHAT_MAX_PER_MINUTE,
        CHAT_1M_WINDOW_MS,
      );
      if (!minuteLimit.allowed) {
        res.setHeader('Retry-After', String(minuteLimit.retryAfterSec));
        res.status(429).json({
          error: `Rate limit exceeded: max ${CHAT_MAX_PER_MINUTE} messages per minute. Try again in ${minuteLimit.retryAfterSec}s.`,
          retryAfterSec: minuteLimit.retryAfterSec,
        });
        return;
      }

      // Moderate BEFORE persistence and broadcasting
      const moderation = await moderateChatMessage(parsed.data.text);
      if (!moderation.allowed) {
        res.status(422).json({
          error: moderation.reason || 'Message rejected by moderation.',
          moderated: true,
          provider: moderation.provider,
        });
        return;
      }

      const message = await store.createChatMessage({
        matchId: match.id,
        userId: req.user!.id,
        userName: req.user!.name,
        userRole: req.user!.role,
        text: parsed.data.text,
        moderated: true,
      });

      await bus.publish(match.id, {
        type: 'chat',
        matchId: match.id,
        message,
      });

      res.status(201).json({
        message,
        rateLimitRemaining: minuteLimit.remaining,
        moderationProvider: moderation.provider,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
