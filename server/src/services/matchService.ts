import { config } from '../config.js';
import type { BallRecord, MatchRecord } from '../types.js';
import { buildInningsScorecard, buildLiveScoreSnapshot } from '../engine/scoring.js';
import { generateNextBall } from '../engine/simulator.js';
import { generateBallCommentary } from '../ai/commentary.js';
import { generateInningsSummary } from '../ai/summary.js';
import type { AppStore } from '../store/interface.js';
import type { PubSubBus } from './redis.js';
import { PredictionService } from './predictions.js';

export class MatchService {
  private simulatorTimer: NodeJS.Timeout | null = null;
  private steppingLocks = new Set<string>();
  private resetScheduled = new Set<string>();
  private running = false;

  constructor(
    public readonly store: AppStore,
    public readonly bus: PubSubBus,
    public readonly predictions: PredictionService,
  ) {}

  async ensureDemoMatch(): Promise<MatchRecord> {
    return this.store.ensureMatch({
      id: config.demoMatchId,
      title: 'India vs Australia — 1st T20I',
      series: 'Bilateral T20I Series',
      venue: 'Wankhede Stadium, Mumbai',
      format: 'T20',
      oversPerInnings: config.demoOversPerInnings,
      status: 'live',
      teamA: 'India',
      teamAShort: 'IND',
      teamB: 'Australia',
      teamBShort: 'AUS',
      tossWinner: 'India',
      tossDecision: 'bat',
      currentInnings: 1,
      lastSeq: 0,
      loopCount: 1,
      target: null,
      resultText: null,
      simulatorRunning: config.simulatorEnabled,
    });
  }

  startDemoSimulator(): void {
    if (this.running || !config.simulatorEnabled) return;
    this.running = true;

    const tick = async () => {
      if (!this.running) return;
      try {
        const match = await this.store.getMatch(config.demoMatchId);
        if (!match || !match.simulatorRunning) return;

        // Distributed leader lock prevents duplicate simulators across 2+ instances
        const lockKey = `simulator:${match.id}`;
        const hasLock = await this.bus.acquireLock(
          lockKey,
          config.instanceId,
          Math.max(config.simulatorIntervalMs * 2.5, 6000),
        );
        if (!hasLock) return;

        if (match.status === 'completed') {
          if (!this.resetScheduled.has(match.id)) {
            this.resetScheduled.add(match.id);
            setTimeout(() => {
              this.resetScheduled.delete(match.id);
              void this.resetMatch(match.id).catch(() => {});
            }, Math.max(4000, config.simulatorIntervalMs * 2));
          }
          return;
        }

        await this.simulateOneBall(match.id);
      } catch (err) {
        console.error('[simulator] tick error:', err);
      }
    };

    // Start immediately with a short warmup so fans opening the app see action quickly
    setTimeout(() => {
      void tick();
    }, 350);

    this.simulatorTimer = setInterval(() => {
      void tick();
    }, config.simulatorIntervalMs);
  }

  stopDemoSimulator(): void {
    this.running = false;
    if (this.simulatorTimer) {
      clearInterval(this.simulatorTimer);
      this.simulatorTimer = null;
    }
    void this.bus.releaseLock(`simulator:${config.demoMatchId}`, config.instanceId).catch(() => {});
  }

  async setSimulatorRunning(matchId: string, running: boolean): Promise<MatchRecord> {
    const match = await this.store.getMatch(matchId);
    if (!match) throw new Error(`Match ${matchId} not found`);
    return this.store.updateMatch(matchId, { simulatorRunning: running });
  }

  async resetMatch(matchId: string): Promise<MatchRecord> {
    const updated = await this.store.resetMatchForNewLoop(matchId);
    await this.bus.publish(matchId, {
      type: 'match_reset',
      matchId,
      loopCount: updated.loopCount,
      match: updated,
    });
    return updated;
  }

  /**
   * Simulates and commits exactly one delivery, broadcasts immediately over Redis/WS,
   * and triggers async AI commentary, over prediction settlement, and innings summaries
   * without blocking the live scoreboard fan-out.
   */
  async simulateOneBall(
    matchId: string,
    options: { skipAsyncCommentary?: boolean } = {},
  ): Promise<BallRecord | null> {
    if (this.steppingLocks.has(matchId)) return null;
    this.steppingLocks.add(matchId);

    try {
      const match = await this.store.getMatch(matchId);
      if (!match) throw new Error(`Match ${matchId} not found`);

      const existingBalls = await this.store.getBalls(matchId, 0);
      const draft = generateNextBall(match, existingBalls);
      if (!draft) {
        return null;
      }

      const matchPatch: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'target' | 'resultText'>> = {
        currentInnings: draft.completedInnings === 1 ? 2 : draft.innings,
        status: draft.matchComplete ? 'completed' : 'live',
      };
      if (draft.newTarget !== null) {
        matchPatch.target = draft.newTarget;
      }
      if (draft.resultText !== null) {
        matchPatch.resultText = draft.resultText;
      }

      const committed = await this.store.appendBall(
        {
          matchId,
          seq: draft.seq,
          innings: draft.innings,
          over: draft.over,
          ballInOver: draft.ballInOver,
          isLegal: draft.isLegal,
          batsman: draft.batsman,
          nonStriker: draft.nonStriker,
          bowler: draft.bowler,
          battingTeam: draft.battingTeam,
          bowlingTeam: draft.bowlingTeam,
          runsBat: draft.runsBat,
          runsExtra: draft.runsExtra,
          totalRuns: draft.totalRuns,
          extraType: draft.extraType,
          isWicket: draft.isWicket,
          wicketType: draft.wicketType,
          dismissed: draft.dismissed,
          isBoundary: draft.isBoundary,
          scoreAfter: draft.scoreAfter,
          wicketsAfter: draft.wicketsAfter,
          legalBalls: draft.legalBalls,
          eventLabel: draft.eventLabel,
        },
        matchPatch,
      );

      const allBalls = [...existingBalls, committed];
      const updatedMatch: MatchRecord = { ...match, ...matchPatch, lastSeq: committed.seq };
      const score = buildLiveScoreSnapshot(updatedMatch, allBalls);

      // 1. IMMEDIATE real-time fan-out — never blocked by Gemini!
      await this.bus.publish(matchId, {
        type: 'ball',
        matchId,
        seq: committed.seq,
        ball: committed,
        score,
      });

      // 2. Async prediction settlement on completed over
      if (draft.completedOver) {
        void this.settleAndBroadcast(updatedMatch, allBalls, draft.completedOver.innings, draft.completedOver.over);
      }

      // 3. Async innings summary with 3 highlights on innings end (G2)
      if (draft.completedInnings !== null) {
        void this.generateAndBroadcastSummary(updatedMatch, allBalls, draft.completedInnings);
      }

      // 4. Async AI 1-line commentary (never blocks live scoreboard)
      if (!options.skipAsyncCommentary) {
        void this.generateAndBroadcastCommentary(committed);
      }

      return committed;
    } finally {
      this.steppingLocks.delete(matchId);
    }
  }

  private async generateAndBroadcastCommentary(ball: BallRecord): Promise<void> {
    try {
      const result = await generateBallCommentary(ball);
      await this.store.updateBallCommentary(ball.matchId, ball.seq, result.text, result.by);
      await this.bus.publish(ball.matchId, {
        type: 'commentary',
        matchId: ball.matchId,
        seq: ball.seq,
        commentary: result.text,
        commentaryBy: result.by,
      });
    } catch (err) {
      console.error('[ai-commentary] failed:', err);
    }
  }

  private async settleAndBroadcast(
    match: MatchRecord,
    allBalls: BallRecord[],
    innings: number,
    over: number,
  ): Promise<void> {
    try {
      const outcome = await this.predictions.settleCompletedOver(match, allBalls, innings, over);
      if (outcome && outcome.settledCount >= 0) {
        const leaderboard = await this.predictions.getLeaderboard(match.id);
        await this.bus.publish(match.id, {
          type: 'leaderboard',
          matchId: match.id,
          leaderboard,
          settledOver: {
            innings,
            over,
            actualRuns: outcome.actualRuns,
            actualBucket: outcome.actualBucket,
          },
        });
      }
    } catch (err) {
      console.error('[predictions] settle failed:', err);
    }
  }

  private async generateAndBroadcastSummary(
    match: MatchRecord,
    allBalls: BallRecord[],
    innings: number,
  ): Promise<void> {
    try {
      const card = buildInningsScorecard(match, innings, allBalls);
      const draft = await generateInningsSummary(match, card);
      const saved = await this.store.upsertInningsSummary({
        matchId: match.id,
        innings,
        summary: draft.summary,
        highlights: draft.highlights,
        provider: draft.provider,
      });
      await this.bus.publish(match.id, {
        type: 'innings_summary',
        matchId: match.id,
        summary: saved,
      });
    } catch (err) {
      console.error('[innings-summary] failed:', err);
    }
  }
}
