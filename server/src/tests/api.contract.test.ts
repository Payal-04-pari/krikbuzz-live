import request from 'supertest';
import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../store/memoryStore.js';
import { RedisBus } from '../services/redis.js';
import { createApp } from '../app.js';

describe('API Contract Tests', () => {
  let store: MemoryStore;
  let bus: RedisBus;
  let app: ReturnType<typeof createApp>['app'];
  let matchService: ReturnType<typeof createApp>['matchService'];
  let adminToken: string;
  let fanToken: string;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    bus = new RedisBus('', true);
    await bus.init();

    const created = createApp({ store, bus });
    app = created.app;
    matchService = created.matchService;
    await matchService.ensureDemoMatch();

    await store.createUser({
      email: 'admin@krikbuzz.live',
      name: 'Admin',
      passwordHash: await bcrypt.hash('Admin@12345', 10),
      role: 'admin',
    });

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@krikbuzz.live', password: 'Admin@12345' });
    adminToken = adminLogin.body.token;

    const fanSignup = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'fan1@test.com', password: 'password123', name: 'Fan One', role: 'admin' });
    expect(fanSignup.status).toBe(201);
    // Server must enforce fan role even if client passes role: admin
    expect(fanSignup.body.user.role).toBe('fan');
    fanToken = fanSignup.body.token;
  });

  it('GET /api/health returns status ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('handles signup/login contract and rejects bad credentials', async () => {
    const dup = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'fan1@test.com', password: 'password123', name: 'Dup' });
    expect(dup.status).toBe(409);

    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'fan1@test.com', password: 'wrong' });
    expect(badLogin.status).toBe(401);

    const okLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'fan1@test.com', password: 'password123' });
    expect(okLogin.status).toBe(200);
    expect(typeof okLogin.body.token).toBe('string');
    expect(okLogin.body.user.email).toBe('fan1@test.com');
  });

  it('enforces admin role on POST /api/matches/:id/simulate', async () => {
    const unauth = await request(app).post('/api/matches/demo/simulate').send({});
    expect(unauth.status).toBe(401);

    const asFan = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ action: 'step' });
    expect(asFan.status).toBe(403);

    const asAdmin = await request(app)
      .post('/api/admin/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', count: 3 });
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body.count).toBe(3);

    const since1 = await request(app).get('/api/matches/demo/balls?since=1');
    expect(since1.status).toBe(200);
    expect(since1.body.balls.map((b: { seq: number }) => b.seq)).toEqual([2, 3]);

    const scorecard = await request(app).get('/api/matches/demo/scorecard');
    expect(scorecard.status).toBe(200);
    expect(scorecard.body.matchId).toBe('demo');
    expect(scorecard.body.innings).toHaveLength(1);

    const matches = await request(app).get('/api/matches');
    expect(matches.status).toBe(200);
    expect(matches.body.matches.some((m: { id: string }) => m.id === 'demo')).toBe(true);
  });
});
