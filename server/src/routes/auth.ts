import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { DuplicateError, type AppStore } from '../store/interface.js';
import { requireAuth, signToken, type AuthenticatedRequest } from '../middleware/auth.js';

const signupSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export function createAuthRouter(store: AppStore): Router {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup payload.' });
        return;
      }

      const { email, password, name } = parsed.data;
      const passwordHash = await bcrypt.hash(password, 10);

      // Server always enforces default role = 'fan' on public signup
      const user = await store.createUser({
        email: email.toLowerCase(),
        name,
        passwordHash,
        role: 'fan',
      });

      const publicUser = { id: user.id, email: user.email, name: user.name, role: user.role };
      const token = signToken(publicUser);
      res.status(201).json({ token, user: publicUser });
    } catch (err) {
      if (err instanceof DuplicateError) {
        res.status(409).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login payload.' });
        return;
      }

      const { email, password } = parsed.data;
      const user = await store.findUserByEmail(email.toLowerCase());
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const publicUser = { id: user.id, email: user.email, name: user.name, role: user.role };
      const token = signToken(publicUser);
      res.json({ token, user: publicUser });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  return router;
}
