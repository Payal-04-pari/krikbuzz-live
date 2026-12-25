import {
  PREDICTION_BUCKETS,
  type BallRecord,
  type LeaderboardEntry,
  type MatchRecord,
  type PredictionBucket,
  type PredictionRecord,
} from '../types.js';
import { bucketForRuns, getCompletedOverRuns, isPredictionOverLocked } from '../engine/scoring.js';
import type { AppStore } from '../store/interface.js';

export function scorePredictionBucket(predicted: PredictionBucket, actual: PredictionBucket): number {
  const predIdx = PREDICTION_BUCKETS.indexOf(predicted);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actual);
  if (predIdx === -1 || actualIdx === -1) return 0;
  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export class PredictionError extends Error {
  constructor(message: string, public readonly statusCode: number = 400) {
    super(message);
    this.name = 'PredictionError';
  }
}

export class PredictionService {
  constructor(private readonly store: AppStore) {}

  async submitPrediction(
    match: MatchRecord,
    userId: string,
    innings: number,
    over: number,
    bucket: PredictionBucket,
  ): Promise<PredictionRecord> {
    if (!PREDICTION_BUCKETS.includes(bucket)) {
      throw new PredictionError('Invalid bucket. Allowed values: 0-5, 6-10, 11+.', 400);
    }
    if (innings !== 1 && innings !== 2) {
      throw new PredictionError('Innings must be 1 or 2.', 400);
    }
    if (!Number.isInteger(over) || over < 1 || over > match.oversPerInnings) {
      throw new PredictionError(`Over must be an integer between 1 and ${match.oversPerInnings}.`, 400);
    }

    const balls = await this.store.getBalls(match.id, 0);
    if (isPredictionOverLocked(balls, match, innings, over)) {
      throw new PredictionError(
        `Predictions for Innings ${innings}, Over ${over} are locked because the over has already started.`,
        409,
      );
    }

    return this.store.createPrediction({
      matchId: match.id,
      userId,
      innings,
      over,
      bucket,
    });
  }

  async settleCompletedOver(
    match: MatchRecord,
    allBalls: BallRecord[],
    innings: number,
    over: number,
  ): Promise<{ settledCount: number; actualRuns: number; actualBucket: PredictionBucket } | null> {
    const actualRuns = getCompletedOverRuns(allBalls, match, innings, over);
    if (actualRuns === null) return null;

    const actualBucket = bucketForRuns(actualRuns);
    const predictions = await this.store.getPredictionsForMatch(match.id);
    const pending = predictions.filter((p) => !p.settled && p.innings === innings && p.over === over);

    for (const pred of pending) {
      const points = scorePredictionBucket(pred.bucket, actualBucket);
      await this.store.settlePrediction(pred.id, actualRuns, actualBucket, points);
    }

    return { settledCount: pending.length, actualRuns, actualBucket };
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const predictions = await this.store.getPredictionsForMatch(matchId);
    const agg = new Map<string, Omit<LeaderboardEntry, 'rank'>>();

    for (const p of predictions) {
      const entry = agg.get(p.userId) ?? {
        userId: p.userId,
        name: p.userName || 'Fan',
        points: 0,
        exact: 0,
        adjacent: 0,
        settledCount: 0,
        totalPredictions: 0,
      };
      entry.totalPredictions += 1;
      if (p.settled) {
        entry.settledCount += 1;
        const pts = p.points ?? 0;
        entry.points += pts;
        if (pts === 10) entry.exact += 1;
        else if (pts === 3) entry.adjacent += 1;
      }
      agg.set(p.userId, entry);
    }

    const sorted = [...agg.values()].sort(
      (a, b) =>
        b.points - a.points ||
        b.exact - a.exact ||
        b.adjacent - a.adjacent ||
        b.totalPredictions - a.totalPredictions ||
        a.name.localeCompare(b.name),
    );

    return sorted.map((entry, idx) => ({
      rank: idx + 1,
      ...entry,
    }));
  }
}
