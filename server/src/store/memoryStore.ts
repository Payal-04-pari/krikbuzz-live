import crypto from 'node:crypto';
import type {
  BallRecord,
  ChatMessageRecord,
  InningsSummaryRecord,
  MatchRecord,
  PredictionBucket,
  PredictionRecord,
  UserRecord,
} from '../types.js';
import {
  DuplicateError,
  type AppStore,
  type CreateBallInput,
  type CreateChatInput,
  type CreatePredictionInput,
  type CreateUserInput,
  type UpsertSummaryInput,
} from './interface.js';

/**
 * Isolated in-memory store used strictly for Vitest unit/contract/load tests
 * (or explicit USE_IN_MEMORY_STORE=true local preview). Enforces the same unique
 * constraints as Prisma/PostgreSQL.
 */
export class MemoryStore implements AppStore {
  private users = new Map<string, UserRecord>();
  private usersByEmail = new Map<string, UserRecord>();
  private matches = new Map<string, MatchRecord>();
  private balls = new Map<string, BallRecord[]>();
  private predictions = new Map<string, PredictionRecord[]>();
  private predictionKeys = new Set<string>();
  private chats = new Map<string, ChatMessageRecord[]>();
  private summaries = new Map<string, InningsSummaryRecord>();

  async init(): Promise<void> {}
  async close(): Promise<void> {}

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    return this.usersByEmail.get(email.toLowerCase()) ?? null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) ?? null;
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    const key = input.email.toLowerCase();
    if (this.usersByEmail.has(key)) {
      throw new DuplicateError('An account with this email already exists.');
    }
    const user: UserRecord = {
      id: crypto.randomUUID(),
      email: key,
      name: input.name,
      passwordHash: input.passwordHash,
      role: input.role,
      createdAt: new Date(),
    };
    this.users.set(user.id, user);
    this.usersByEmail.set(key, user);
    return user;
  }

  async listMatches(): Promise<MatchRecord[]> {
    return [...this.matches.values()].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    return this.matches.get(id) ?? null;
  }

  async ensureMatch(match: Omit<MatchRecord, 'createdAt' | 'updatedAt'>): Promise<MatchRecord> {
    const existing = this.matches.get(match.id);
    if (existing) return existing;
    const now = new Date();
    const record: MatchRecord = { ...match, createdAt: now, updatedAt: now };
    this.matches.set(match.id, record);
    if (!this.balls.has(match.id)) this.balls.set(match.id, []);
    if (!this.predictions.has(match.id)) this.predictions.set(match.id, []);
    if (!this.chats.has(match.id)) this.chats.set(match.id, []);
    return record;
  }

  async updateMatch(
    id: string,
    patch: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'lastSeq' | 'loopCount' | 'target' | 'resultText' | 'simulatorRunning'>>,
  ): Promise<MatchRecord> {
    const existing = this.matches.get(id);
    if (!existing) throw new Error(`Match ${id} not found`);
    const updated: MatchRecord = { ...existing, ...patch, updatedAt: new Date() };
    this.matches.set(id, updated);
    return updated;
  }

  async resetMatchForNewLoop(id: string): Promise<MatchRecord> {
    const existing = this.matches.get(id);
    if (!existing) throw new Error(`Match ${id} not found`);
    this.balls.set(id, []);
    this.predictions.set(id, []);
    for (const k of [...this.predictionKeys]) {
      if (k.startsWith(`${id}:`)) this.predictionKeys.delete(k);
    }
    for (const k of [...this.summaries.keys()]) {
      if (k.startsWith(`${id}:`)) this.summaries.delete(k);
    }
    return this.updateMatch(id, {
      status: 'live',
      currentInnings: 1,
      lastSeq: 0,
      target: null,
      resultText: null,
      loopCount: existing.loopCount + 1,
    });
  }

  async getBalls(matchId: string, sinceSeq = 0): Promise<BallRecord[]> {
    const list = this.balls.get(matchId) ?? [];
    return list.filter((b) => b.seq > sinceSeq).sort((a, b) => a.seq - b.seq);
  }

  async getBallsForInnings(matchId: string, innings: number): Promise<BallRecord[]> {
    const list = this.balls.get(matchId) ?? [];
    return list.filter((b) => b.innings === innings).sort((a, b) => a.seq - b.seq);
  }

  async appendBall(
    input: CreateBallInput,
    matchPatch?: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'target' | 'resultText'>>,
  ): Promise<BallRecord> {
    const list = this.balls.get(input.matchId) ?? [];
    if (list.some((b) => b.seq === input.seq)) {
      throw new DuplicateError(`Ball sequence ${input.seq} already exists for match ${input.matchId}.`);
    }
    const record: BallRecord = {
      id: crypto.randomUUID(),
      ...input,
      commentary: input.commentary ?? null,
      commentaryBy: input.commentaryBy ?? null,
      createdAt: new Date(),
    };
    list.push(record);
    this.balls.set(input.matchId, list);
    await this.updateMatch(input.matchId, { lastSeq: input.seq, ...(matchPatch ?? {}) });
    return record;
  }

  async updateBallCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    commentaryBy: string,
  ): Promise<BallRecord | null> {
    const list = this.balls.get(matchId) ?? [];
    const target = list.find((b) => b.seq === seq);
    if (!target) return null;
    target.commentary = commentary;
    target.commentaryBy = commentaryBy;
    return { ...target };
  }

  async createPrediction(input: CreatePredictionInput): Promise<PredictionRecord> {
    const uniqueKey = `${input.matchId}:${input.userId}:${input.innings}:${input.over}`;
    if (this.predictionKeys.has(uniqueKey)) {
      throw new DuplicateError('You have already submitted a prediction for this over.');
    }
    this.predictionKeys.add(uniqueKey);
    const user = this.users.get(input.userId);
    const record: PredictionRecord = {
      id: crypto.randomUUID(),
      matchId: input.matchId,
      userId: input.userId,
      userName: user?.name ?? 'Fan',
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      actualRuns: null,
      actualBucket: null,
      points: null,
      settled: false,
      createdAt: new Date(),
    };
    const list = this.predictions.get(input.matchId) ?? [];
    list.push(record);
    this.predictions.set(input.matchId, list);
    return { ...record };
  }

  async getPredictionsForMatch(matchId: string): Promise<PredictionRecord[]> {
    return (this.predictions.get(matchId) ?? []).map((p) => ({ ...p }));
  }

  async getPredictionsForUser(matchId: string, userId: string): Promise<PredictionRecord[]> {
    return (this.predictions.get(matchId) ?? [])
      .filter((p) => p.userId === userId)
      .sort((a, b) => b.innings - a.innings || b.over - a.over)
      .map((p) => ({ ...p }));
  }

  async settlePrediction(
    id: string,
    actualRuns: number,
    actualBucket: PredictionBucket,
    points: number,
  ): Promise<PredictionRecord> {
    for (const list of this.predictions.values()) {
      const found = list.find((p) => p.id === id);
      if (found) {
        found.actualRuns = actualRuns;
        found.actualBucket = actualBucket;
        found.points = points;
        found.settled = true;
        return { ...found };
      }
    }
    throw new Error(`Prediction ${id} not found`);
  }

  async createChatMessage(input: CreateChatInput): Promise<ChatMessageRecord> {
    const record: ChatMessageRecord = {
      id: crypto.randomUUID(),
      ...input,
      createdAt: new Date(),
    };
    const list = this.chats.get(input.matchId) ?? [];
    list.push(record);
    this.chats.set(input.matchId, list);
    return { ...record };
  }

  async getChatMessages(matchId: string, limit = 100): Promise<ChatMessageRecord[]> {
    const list = this.chats.get(matchId) ?? [];
    return list.slice(-limit).map((m) => ({ ...m }));
  }

  async upsertInningsSummary(input: UpsertSummaryInput): Promise<InningsSummaryRecord> {
    const key = `${input.matchId}:${input.innings}`;
    const record: InningsSummaryRecord = {
      id: this.summaries.get(key)?.id ?? crypto.randomUUID(),
      ...input,
      createdAt: new Date(),
    };
    this.summaries.set(key, record);
    return { ...record };
  }

  async getInningsSummaries(matchId: string): Promise<InningsSummaryRecord[]> {
    return [...this.summaries.values()]
      .filter((s) => s.matchId === matchId)
      .sort((a, b) => a.innings - b.innings);
  }
}
