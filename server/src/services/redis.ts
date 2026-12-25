import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import type { RealtimeEvent } from '../types.js';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface PubSubBus {
  readonly mode: 'redis' | 'local';
  readonly isRedisConnected: boolean;
  init(): Promise<void>;
  close(): Promise<void>;
  publish(matchId: string, event: RealtimeEvent): Promise<void>;
  subscribe(handler: (matchId: string, event: RealtimeEvent) => void): () => void;
  checkRateLimit(key: string, maxRequests: number, windowMs: number): Promise<RateLimitResult>;
  acquireLock(lockKey: string, ownerId: string, ttlMs: number): Promise<boolean>;
  releaseLock(lockKey: string, ownerId: string): Promise<void>;
}

const CHANNEL_PREFIX = 'krikbuzz:match:';

/**
 * Redis-backed Pub/Sub, sliding-window rate limiter, and simulator leader lock.
 * Falls back cleanly to local in-process emitter/limiter when Redis URL is absent
 * or unreachable (e.g., unit tests or single-node dev without Docker).
 */
export class RedisBus implements PubSubBus {
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private localEmitter = new EventEmitter();
  private localHits = new Map<string, number[]>();
  private localLocks = new Map<string, { owner: string; expiresAt: number }>();
  private connected = false;

  constructor(private readonly redisUrl: string, private readonly enableFallback = true) {
    this.localEmitter.setMaxListeners(0);
  }

  get mode(): 'redis' | 'local' {
    return this.connected ? 'redis' : 'local';
  }

  get isRedisConnected(): boolean {
    return this.connected;
  }

  async init(): Promise<void> {
    if (!this.redisUrl) {
      this.connected = false;
      return;
    }

    try {
      const commonOpts = {
        maxRetriesPerRequest: 1,
        connectTimeout: 2500,
        lazyConnect: true,
        retryStrategy: (times: number) => (times > 3 ? null : Math.min(times * 250, 1000)),
      };
      this.pub = new Redis(this.redisUrl, commonOpts);
      this.sub = new Redis(this.redisUrl, commonOpts);

      this.pub.on('error', () => {
        // Handled cleanly via connected flag / fallback
      });
      this.sub.on('error', () => {
        // Handled cleanly via connected flag / fallback
      });

      await Promise.all([this.pub.connect(), this.sub.connect()]);
      await this.sub.psubscribe(`${CHANNEL_PREFIX}*`);
      this.sub.on('pmessage', (_pattern, channel, message) => {
        const matchId = channel.slice(CHANNEL_PREFIX.length);
        try {
          const event = JSON.parse(message) as RealtimeEvent;
          this.localEmitter.emit('event', matchId, event);
        } catch {
          // Ignore malformed pub/sub message
        }
      });

      this.connected = true;
    } catch (err) {
      if (this.pub) {
        this.pub.disconnect();
        this.pub = null;
      }
      if (this.sub) {
        this.sub.disconnect();
        this.sub = null;
      }
      this.connected = false;
      if (!this.enableFallback) {
        throw err;
      }
    }
  }

  async close(): Promise<void> {
    this.connected = false;
    if (this.sub) {
      try {
        await this.sub.quit();
      } catch {
        this.sub.disconnect();
      }
      this.sub = null;
    }
    if (this.pub) {
      try {
        await this.pub.quit();
      } catch {
        this.pub.disconnect();
      }
      this.pub = null;
    }
    this.localEmitter.removeAllListeners();
  }

  async publish(matchId: string, event: RealtimeEvent): Promise<void> {
    if (this.connected && this.pub) {
      await this.pub.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(event));
      return;
    }
    // In local single-instance mode, emit synchronously for zero extra hop latency
    this.localEmitter.emit('event', matchId, event);
  }

  subscribe(handler: (matchId: string, event: RealtimeEvent) => void): () => void {
    this.localEmitter.on('event', handler);
    return () => {
      this.localEmitter.off('event', handler);
    };
  }

  async checkRateLimit(key: string, maxRequests: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const windowStart = now - windowMs;

    if (this.connected && this.pub) {
      const redisKey = `krikbuzz:rl:${key}`;
      const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
      const tx = this.pub.multi();
      tx.zremrangebyscore(redisKey, '-inf', windowStart);
      tx.zadd(redisKey, now, member);
      tx.zcard(redisKey);
      tx.pexpire(redisKey, windowMs + 1000);
      const res = await tx.exec();
      const count = Number(res?.[2]?.[1] ?? 0);

      if (count > maxRequests) {
        await this.pub.zrem(redisKey, member);
        const oldest = await this.pub.zrange(redisKey, 0, 0, 'WITHSCORES');
        const oldestTs = oldest.length >= 2 ? Number(oldest[1]) : now;
        const retryAfterSec = Math.max(1, Math.ceil((oldestTs + windowMs - now) / 1000));
        return { allowed: false, remaining: 0, retryAfterSec };
      }

      return { allowed: true, remaining: Math.max(0, maxRequests - count), retryAfterSec: 0 };
    }

    const timestamps = (this.localHits.get(key) ?? []).filter((t) => t > windowStart);
    if (timestamps.length >= maxRequests) {
      this.localHits.set(key, timestamps);
      const retryAfterSec = Math.max(1, Math.ceil((timestamps[0] + windowMs - now) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    timestamps.push(now);
    this.localHits.set(key, timestamps);
    return { allowed: true, remaining: Math.max(0, maxRequests - timestamps.length), retryAfterSec: 0 };
  }

  async acquireLock(lockKey: string, ownerId: string, ttlMs: number): Promise<boolean> {
    if (this.connected && this.pub) {
      const fullKey = `krikbuzz:lock:${lockKey}`;
      const result = await this.pub.set(fullKey, ownerId, 'PX', ttlMs, 'NX');
      if (result === 'OK') return true;
      const current = await this.pub.get(fullKey);
      if (current === ownerId) {
        await this.pub.pexpire(fullKey, ttlMs);
        return true;
      }
      return false;
    }

    const now = Date.now();
    const existing = this.localLocks.get(lockKey);
    if (!existing || existing.expiresAt <= now || existing.owner === ownerId) {
      this.localLocks.set(lockKey, { owner: ownerId, expiresAt: now + ttlMs });
      return true;
    }
    return false;
  }

  async releaseLock(lockKey: string, ownerId: string): Promise<void> {
    if (this.connected && this.pub) {
      const fullKey = `krikbuzz:lock:${lockKey}`;
      const lua = `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("del", KEYS[1])
        else
          return 0
        end
      `;
      await this.pub.eval(lua, 1, fullKey, ownerId);
      return;
    }

    const existing = this.localLocks.get(lockKey);
    if (existing && existing.owner === ownerId) {
      this.localLocks.delete(lockKey);
    }
  }
}
