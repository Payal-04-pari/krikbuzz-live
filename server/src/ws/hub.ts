import type http from 'node:http';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import type { RealtimeEvent } from '../types.js';
import { buildLiveScoreSnapshot } from '../engine/scoring.js';
import type { AppStore } from '../store/interface.js';
import type { PubSubBus } from '../services/redis.js';

interface ClientState {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  lastSentSeq: number;
  liveBuffer: RealtimeEvent[];
}

/**
 * WebSocket hub at /ws?matchId=<id>&since=<seq>
 * Guarantees ordered replay of all missed balls BEFORE draining live frames,
 * strictly deduplicated by sequence number.
 */
export class MatchWebSocketHub {
  private wss: WebSocketServer;
  private rooms = new Map<string, Set<ClientState>>();
  private unsubscribeBus: (() => void) | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(
    server: http.Server,
    private readonly store: AppStore,
    private readonly bus: PubSubBus,
  ) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.unsubscribeBus = this.bus.subscribe((matchId, event) => {
      this.broadcast(matchId, event);
    });

    this.wss.on('connection', (ws, req) => {
      void this.handleConnection(ws, req);
    });

    // Keep idle mobile connections alive across proxies
    this.heartbeatTimer = setInterval(() => {
      for (const ws of this.wss.clients) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.ping();
        }
      }
    }, 25000);
  }

  getConnectionCount(matchId?: string): number {
    if (matchId) return this.rooms.get(matchId)?.size ?? 0;
    let total = 0;
    for (const set of this.rooms.values()) total += set.size;
    return total;
  }

  private async handleConnection(ws: WebSocket, req: http.IncomingMessage): Promise<void> {
    const parsedUrl = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const matchId = parsedUrl.searchParams.get('matchId') || 'demo';
    const sinceRaw = Number(parsedUrl.searchParams.get('since') ?? '0');
    const sinceSeq = Number.isFinite(sinceRaw) && sinceRaw >= 0 ? Math.floor(sinceRaw) : 0;

    const client: ClientState = {
      ws,
      matchId,
      replaying: true,
      lastSentSeq: sinceSeq,
      liveBuffer: [],
    };

    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(matchId, room);
    }
    room.add(client);

    ws.on('close', () => {
      room?.delete(client);
      if (room && room.size === 0) {
        this.rooms.delete(matchId);
      }
    });

    ws.on('error', () => {
      room?.delete(client);
    });

    // Allow client to request explicit catch-up over the open socket
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as { type?: string; since?: number };
        if (msg.type === 'ping') {
          this.sendJson(ws, { type: 'pong', ts: Date.now() });
        } else if (msg.type === 'resync' && typeof msg.since === 'number') {
          void this.replayMissedBalls(client, Math.max(0, Math.floor(msg.since)));
        }
      } catch {
        // Ignore non-JSON frames
      }
    });

    await this.replayMissedBalls(client, sinceSeq);
  }

  private async replayMissedBalls(client: ClientState, sinceSeq: number): Promise<void> {
    client.replaying = true;
    try {
      const match = await this.store.getMatch(client.matchId);
      if (!match) {
        this.sendJson(client.ws, { type: 'error', message: `Match '${client.matchId}' not found.` });
        client.ws.close(1008, 'Match not found');
        client.replaying = false;
        return;
      }

      const allBalls = await this.store.getBalls(client.matchId, 0);
      const missed = allBalls.filter((b) => b.seq > sinceSeq).sort((a, b) => a.seq - b.seq);

      const runningHistory = allBalls.filter((b) => b.seq <= sinceSeq);
      for (const ball of missed) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        runningHistory.push(ball);
        const score = buildLiveScoreSnapshot(match, runningHistory);
        this.sendJson(client.ws, {
          type: 'ball',
          matchId: client.matchId,
          seq: ball.seq,
          ball,
          score,
          replay: true,
        });
        if (ball.seq > client.lastSentSeq) {
          client.lastSentSeq = ball.seq;
        }
      }

      // Drain any live events that arrived while DB replay query ran, strictly deduplicated
      const pending = client.liveBuffer
        .splice(0, client.liveBuffer.length)
        .sort((a, b) => {
          if (a.type === 'ball' && b.type === 'ball') return a.seq - b.seq;
          if (a.type === 'ball') return -1;
          if (b.type === 'ball') return 1;
          return 0;
        });
      let highestBufferedBall = client.lastSentSeq;
      for (const event of pending) {
        if (event.type === 'ball') {
          if (event.seq <= highestBufferedBall) continue;
          highestBufferedBall = event.seq;
        }
        this.deliverToClient(client, event);
      }

      if (client.ws.readyState === WebSocket.OPEN) {
        this.sendJson(client.ws, {
          type: 'sync_complete',
          matchId: client.matchId,
          lastSeq: client.lastSentSeq,
          replayed: missed.length,
        });
      }
    } catch (err) {
      console.error('[ws] replay error:', err);
    } finally {
      client.replaying = false;
    }
  }

  private broadcast(matchId: string, event: RealtimeEvent): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    for (const client of room) {
      if (client.replaying) {
        client.liveBuffer.push(event);
      } else {
        this.deliverToClient(client, event);
      }
    }
  }

  private deliverToClient(client: ClientState, event: RealtimeEvent): void {
    if (client.ws.readyState !== WebSocket.OPEN) return;

    if (event.type === 'match_reset') {
      client.lastSentSeq = 0;
      this.sendJson(client.ws, event);
      return;
    }

    if (event.type === 'ball') {
      if (event.seq <= client.lastSentSeq) {
        return; // Prevent duplicate sequence numbers
      }
      client.lastSentSeq = event.seq;
    }

    this.sendJson(client.ws, event);
  }

  private sendJson(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.unsubscribeBus) {
      this.unsubscribeBus();
      this.unsubscribeBus = null;
    }
    for (const ws of this.wss.clients) {
      ws.close();
    }
    this.wss.close();
  }
}
