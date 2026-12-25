import { PrismaClient, Prisma, PredictionBucket as PrismaBucket } from '@prisma/client';
import type {
  BallRecord,
  ChatMessageRecord,
  ExtraType,
  InningsSummaryRecord,
  MatchRecord,
  MatchStatus,
  PredictionBucket,
  PredictionRecord,
  UserRecord,
  UserRole,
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

function toPrismaBucket(bucket: PredictionBucket): PrismaBucket {
  if (bucket === '0-5') return 'B_0_5';
  if (bucket === '6-10') return 'B_6_10';
  return 'B_11_P';
}

function fromPrismaBucket(bucket: PrismaBucket): PredictionBucket {
  if (bucket === 'B_0_5') return '0-5';
  if (bucket === 'B_6_10') return '6-10';
  return '11+';
}

export class PrismaStore implements AppStore {
  private prisma: PrismaClient;

  constructor() {
    this.prisma = new PrismaClient();
  }

  async init(): Promise<void> {
    await this.prisma.$connect();
  }

  async close(): Promise<void> {
    await this.prisma.$disconnect();
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const u = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    return u ? { ...u, role: u.role as UserRole } : null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const u = await this.prisma.user.findUnique({ where: { id } });
    return u ? { ...u, role: u.role as UserRole } : null;
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    try {
      const u = await this.prisma.user.create({
        data: {
          email: input.email.toLowerCase(),
          name: input.name,
          passwordHash: input.passwordHash,
          role: input.role,
        },
      });
      return { ...u, role: u.role as UserRole };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new DuplicateError('An account with this email already exists.');
      }
      throw err;
    }
  }

  async listMatches(): Promise<MatchRecord[]> {
    const rows = await this.prisma.match.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((m) => ({ ...m, status: m.status as MatchStatus }));
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    const m = await this.prisma.match.findUnique({ where: { id } });
    return m ? { ...m, status: m.status as MatchStatus } : null;
  }

  async ensureMatch(match: Omit<MatchRecord, 'createdAt' | 'updatedAt'>): Promise<MatchRecord> {
    const m = await this.prisma.match.upsert({
      where: { id: match.id },
      update: {},
      create: {
        ...match,
      },
    });
    return { ...m, status: m.status as MatchStatus };
  }

  async updateMatch(
    id: string,
    patch: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'lastSeq' | 'loopCount' | 'target' | 'resultText' | 'simulatorRunning'>>,
  ): Promise<MatchRecord> {
    const m = await this.prisma.match.update({ where: { id }, data: patch });
    return { ...m, status: m.status as MatchStatus };
  }

  async resetMatchForNewLoop(id: string): Promise<MatchRecord> {
    const m = await this.prisma.$transaction(async (tx) => {
      const current = await tx.match.findUniqueOrThrow({ where: { id } });
      await tx.ball.deleteMany({ where: { matchId: id } });
      await tx.prediction.deleteMany({ where: { matchId: id } });
      await tx.inningsSummary.deleteMany({ where: { matchId: id } });
      return tx.match.update({
        where: { id },
        data: {
          status: 'live',
          currentInnings: 1,
          lastSeq: 0,
          target: null,
          resultText: null,
          loopCount: current.loopCount + 1,
        },
      });
    });
    return { ...m, status: m.status as MatchStatus };
  }

  async getBalls(matchId: string, sinceSeq = 0): Promise<BallRecord[]> {
    const rows = await this.prisma.ball.findMany({
      where: { matchId, seq: { gt: sinceSeq } },
      orderBy: { seq: 'asc' },
    });
    return rows.map((b) => ({ ...b, extraType: b.extraType as ExtraType }));
  }

  async getBallsForInnings(matchId: string, innings: number): Promise<BallRecord[]> {
    const rows = await this.prisma.ball.findMany({
      where: { matchId, innings },
      orderBy: { seq: 'asc' },
    });
    return rows.map((b) => ({ ...b, extraType: b.extraType as ExtraType }));
  }

  async appendBall(
    input: CreateBallInput,
    matchPatch?: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'target' | 'resultText'>>,
  ): Promise<BallRecord> {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.ball.create({
          data: {
            matchId: input.matchId,
            seq: input.seq,
            innings: input.innings,
            over: input.over,
            ballInOver: input.ballInOver,
            isLegal: input.isLegal,
            batsman: input.batsman,
            nonStriker: input.nonStriker,
            bowler: input.bowler,
            battingTeam: input.battingTeam,
            bowlingTeam: input.bowlingTeam,
            runsBat: input.runsBat,
            runsExtra: input.runsExtra,
            totalRuns: input.totalRuns,
            extraType: input.extraType,
            isWicket: input.isWicket,
            wicketType: input.wicketType,
            dismissed: input.dismissed,
            isBoundary: input.isBoundary,
            scoreAfter: input.scoreAfter,
            wicketsAfter: input.wicketsAfter,
            legalBalls: input.legalBalls,
            eventLabel: input.eventLabel,
            commentary: input.commentary ?? null,
            commentaryBy: input.commentaryBy ?? null,
          },
        });
        await tx.match.update({
          where: { id: input.matchId },
          data: {
            lastSeq: input.seq,
            ...(matchPatch ?? {}),
          },
        });
        return created;
      });
      return { ...row, extraType: row.extraType as ExtraType };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new DuplicateError(`Ball sequence ${input.seq} already exists for match ${input.matchId}.`);
      }
      throw err;
    }
  }

  async updateBallCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    commentaryBy: string,
  ): Promise<BallRecord | null> {
    try {
      const row = await this.prisma.ball.update({
        where: { matchId_seq: { matchId, seq } },
        data: { commentary, commentaryBy },
      });
      return { ...row, extraType: row.extraType as ExtraType };
    } catch {
      return null;
    }
  }

  async createPrediction(input: CreatePredictionInput): Promise<PredictionRecord> {
    try {
      const p = await this.prisma.prediction.create({
        data: {
          matchId: input.matchId,
          userId: input.userId,
          innings: input.innings,
          over: input.over,
          bucket: toPrismaBucket(input.bucket),
        },
        include: { user: { select: { name: true } } },
      });
      return {
        ...p,
        userName: p.user.name,
        bucket: fromPrismaBucket(p.bucket),
        actualBucket: p.actualBucket ? fromPrismaBucket(p.actualBucket) : null,
      };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new DuplicateError('You have already submitted a prediction for this over.');
      }
      throw err;
    }
  }

  async getPredictionsForMatch(matchId: string): Promise<PredictionRecord[]> {
    const rows = await this.prisma.prediction.findMany({
      where: { matchId },
      include: { user: { select: { name: true } } },
      orderBy: [{ innings: 'asc' }, { over: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((p) => ({
      ...p,
      userName: p.user.name,
      bucket: fromPrismaBucket(p.bucket),
      actualBucket: p.actualBucket ? fromPrismaBucket(p.actualBucket) : null,
    }));
  }

  async getPredictionsForUser(matchId: string, userId: string): Promise<PredictionRecord[]> {
    const rows = await this.prisma.prediction.findMany({
      where: { matchId, userId },
      include: { user: { select: { name: true } } },
      orderBy: [{ innings: 'desc' }, { over: 'desc' }],
    });
    return rows.map((p) => ({
      ...p,
      userName: p.user.name,
      bucket: fromPrismaBucket(p.bucket),
      actualBucket: p.actualBucket ? fromPrismaBucket(p.actualBucket) : null,
    }));
  }

  async settlePrediction(
    id: string,
    actualRuns: number,
    actualBucket: PredictionBucket,
    points: number,
  ): Promise<PredictionRecord> {
    const p = await this.prisma.prediction.update({
      where: { id },
      data: {
        actualRuns,
        actualBucket: toPrismaBucket(actualBucket),
        points,
        settled: true,
      },
      include: { user: { select: { name: true } } },
    });
    return {
      ...p,
      userName: p.user.name,
      bucket: fromPrismaBucket(p.bucket),
      actualBucket: p.actualBucket ? fromPrismaBucket(p.actualBucket) : null,
    };
  }

  async createChatMessage(input: CreateChatInput): Promise<ChatMessageRecord> {
    const row = await this.prisma.chatMessage.create({ data: input });
    return { ...row, userRole: row.userRole as UserRole };
  }

  async getChatMessages(matchId: string, limit = 100): Promise<ChatMessageRecord[]> {
    const rows = await this.prisma.chatMessage.findMany({
      where: { matchId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.reverse().map((m) => ({ ...m, userRole: m.userRole as UserRole }));
  }

  async upsertInningsSummary(input: UpsertSummaryInput): Promise<InningsSummaryRecord> {
    const row = await this.prisma.inningsSummary.upsert({
      where: { matchId_innings: { matchId: input.matchId, innings: input.innings } },
      update: {
        summary: input.summary,
        highlights: input.highlights,
        provider: input.provider,
      },
      create: {
        matchId: input.matchId,
        innings: input.innings,
        summary: input.summary,
        highlights: input.highlights,
        provider: input.provider,
      },
    });
    return {
      ...row,
      highlights: Array.isArray(row.highlights) ? (row.highlights as string[]) : [],
    };
  }

  async getInningsSummaries(matchId: string): Promise<InningsSummaryRecord[]> {
    const rows = await this.prisma.inningsSummary.findMany({
      where: { matchId },
      orderBy: { innings: 'asc' },
    });
    return rows.map((row) => ({
      ...row,
      highlights: Array.isArray(row.highlights) ? (row.highlights as string[]) : [],
    }));
  }
}
