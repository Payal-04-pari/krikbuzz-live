import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../store/memoryStore.js';
import { RedisBus } from '../services/redis.js';
import { createApp } from '../app.js';
import { scorePredictionBucket } from '../services/predictions.js';
import { bucketForRuns } from '../engine/scoring.js';

describe('Predictions and Leaderboard', () => {
  let store: MemoryStore;
  let bus: RedisBus;
  let app: ReturnType<typeof createApp>['app'];
  let matchService: ReturnType<typeof createApp>['matchService'];
  let fan1Token: string;
  let fan2Token: string;
  let fan3Token: string;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.init();
    bus = new RedisBus('', true);
    await bus.init();
    const created = createApp({ store, bus });
    app = created.app;
    matchService = created.matchService;
    await matchService.ensureDemoMatch();

    const s1 = await request(app).post('/api/auth/signup').send({ email: 'p1@test.com', password: 'password123', name: 'Aarav' });
    const s2 = await request(app).post('/api/auth/signup').send({ email: 'p2@test.com', password: 'password123', name: 'Diya' });
    const s3 = await request(app).post('/api/auth/signup').send({ email: 'p3@test.com', password: 'password123', name: 'Kabir' });
    fan1Token = s1.body.token;
    fan2Token = s2.body.token;
    fan3Token = s3.body.token;
  });

  it('scores 10 exact, 3 adjacent, and 0 opposite bucket', () => {
    expect(scorePredictionBucket('0-5', '0-5')).toBe(10);
    expect(scorePredictionBucket('6-10', '6-10')).toBe(10);
    expect(scorePredictionBucket('11+', '11+')).toBe(10);
    expect(scorePredictionBucket('0-5', '6-10')).toBe(3);
    expect(scorePredictionBucket('6-10', '11+')).toBe(3);
    expect(scorePredictionBucket('0-5', '11+')).toBe(0);
    expect(scorePredictionBucket('11+', '0-5')).toBe(0);
  });

  it('blocks duplicate predictions and locks predictions once the over starts', async () => {
    const first = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(first.status).toBe(201);

    const dup = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(dup.status).toBe(409);

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan3Token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });

    // Simulate 1 ball -> Over 1 is now locked!
    await matchService.simulateOneBall('demo', { skipAsyncCommentary: true });
    const lockedAttempt = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    expect(lockedAttempt.status).toBe(409);

    // Finish Over 1
    let safety = 0;
    while (safety < 20) {
      safety++;
      const balls = await store.getBalls('demo', 0);
      const legal = balls.filter((b) => b.innings === 1 && b.isLegal).length;
      if (legal >= 6) break;
      await matchService.simulateOneBall('demo', { skipAsyncCommentary: true });
    }

    // Wait briefly for async settlement
    await new Promise((r) => setTimeout(r, 80));

    const balls = await store.getBalls('demo', 0);
    const over1Runs = balls.filter((b) => b.innings === 1 && b.over === 0).reduce((s, b) => s + b.totalRuns, 0);
    const actualBucket = bucketForRuns(over1Runs);

    const lbRes = await request(app).get('/api/matches/demo/leaderboard');
    expect(lbRes.status).toBe(200);
    expect(lbRes.body.leaderboard).toHaveLength(3);

    const expectedMap = new Map<string, number>([
      ['Aarav', scorePredictionBucket('0-5', actualBucket)],
      ['Diya', scorePredictionBucket('6-10', actualBucket)],
      ['Kabir', scorePredictionBucket('11+', actualBucket)],
    ]);

    for (const entry of lbRes.body.leaderboard) {
      expect(entry.points).toBe(expectedMap.get(entry.name));
      expect(entry.settledCount).toBe(1);
    }
  });
});
