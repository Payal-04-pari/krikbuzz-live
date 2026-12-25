import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { MemoryStore } from '../store/memoryStore.js';
import { RedisBus } from '../services/redis.js';
import { MatchWebSocketHub } from '../ws/hub.js';
import { createApp } from '../app.js';

function openSocket(url: string): Promise<{ ws: WebSocket; messages: Array<Record<string, unknown>> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: Array<Record<string, unknown>> = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()) as Record<string, unknown>);
    });
    ws.on('open', () => resolve({ ws, messages }));
    ws.on('error', reject);
  });
}

function waitForBall(
  messages: Array<Record<string, unknown>>,
  targetSeq: number,
  timeoutMs = 1500,
): Promise<number> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (messages.some((m) => m.type === 'ball' && m.seq === targetSeq)) {
        resolve(Date.now() - start);
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`Timed out waiting for ball seq=${targetSeq}`));
        return;
      }
      setTimeout(check, 10);
    };
    check();
  });
}

describe('WebSocket 50-client Fan-Out & Reconnect Replay', () => {
  let server: http.Server;
  let store: MemoryStore;
  let bus: RedisBus;
  let hub: MatchWebSocketHub;
  let matchService: ReturnType<typeof createApp>['matchService'];
  let port: number;

  beforeAll(async () => {
    store = new MemoryStore();
    await store.init();
    bus = new RedisBus('', true);
    await bus.init();
    const created = createApp({ store, bus });
    matchService = created.matchService;
    await matchService.ensureDemoMatch();

    server = http.createServer(created.app);
    hub = new MatchWebSocketHub(server, store, bus);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    port = typeof addr === 'object' && addr ? addr.port : 0;
  });

  afterAll(async () => {
    hub.close();
    server.close();
    await bus.close();
    await store.close();
  });

  it('delivers every committed ball to 50 concurrent clients within 1 second', async () => {
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => openSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`)),
    );
    expect(hub.getConnectionCount('demo')).toBe(50);

    try {
      const start = Date.now();
      const committed = await matchService.simulateOneBall('demo', { skipAsyncCommentary: true });
      expect(committed).not.toBeNull();
      const targetSeq = committed!.seq;

      await Promise.all(clients.map((c) => waitForBall(c.messages, targetSeq, 1000)));
      const elapsedMs = Date.now() - start;
      console.log(`[loadtest] 50 clients received seq=${targetSeq} in ${elapsedMs}ms`);
      expect(elapsedMs).toBeLessThan(1000);
    } finally {
      for (const c of clients) c.ws.close();
    }
  });

  it('replays missed balls in strict ascending order without duplicates before live balls', async () => {
    // Emit 4 more balls while client is offline (current seq is 1 -> now seq becomes 5)
    for (let i = 0; i < 4; i++) {
      await matchService.simulateOneBall('demo', { skipAsyncCommentary: true });
    }

    // Reconnect claiming last seen seq = 1
    const client = await openSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=1`);
    try {
      await new Promise<void>((resolve, reject) => {
        const start = Date.now();
        const check = () => {
          if (client.messages.some((m) => m.type === 'sync_complete')) return resolve();
          if (Date.now() - start > 1500) return reject(new Error('sync_complete timeout'));
          setTimeout(check, 10);
        };
        check();
      });

      // Now push a live ball (seq 6)
      await matchService.simulateOneBall('demo', { skipAsyncCommentary: true });
      await waitForBall(client.messages, 6, 1000);

      const ballSeqs = client.messages
        .filter((m) => m.type === 'ball')
        .map((m) => m.seq as number);
      expect(ballSeqs).toEqual([2, 3, 4, 5, 6]);
    } finally {
      client.ws.close();
    }
  });
});
