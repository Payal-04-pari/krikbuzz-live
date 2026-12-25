import { describe, expect, it } from 'vitest';
import type { BallRecord, MatchRecord } from '../types.js';
import {
  bucketForRuns,
  buildFullScorecard,
  buildLiveScoreSnapshot,
  calculateRunRate,
  deriveCreaseState,
  formatOvers,
  isPredictionOverLocked,
} from '../engine/scoring.js';
import { generateNextBall } from '../engine/simulator.js';

function makeMatch(oversPerInnings = 2): MatchRecord {
  const now = new Date();
  return {
    id: 'test-match',
    title: 'India vs Australia',
    series: 'Test',
    venue: 'Wankhede',
    format: 'T20',
    oversPerInnings,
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
    simulatorRunning: false,
    createdAt: now,
    updatedAt: now,
  };
}

function makeBall(overrides: Partial<BallRecord>): BallRecord {
  return {
    id: `b-${overrides.seq ?? 1}`,
    matchId: 'test-match',
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    isLegal: true,
    batsman: 'Rohit Sharma',
    nonStriker: 'Yashasvi Jaiswal',
    bowler: 'Mitchell Starc',
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    runsBat: 0,
    runsExtra: 0,
    totalRuns: 0,
    extraType: 'none',
    isWicket: false,
    wicketType: null,
    dismissed: null,
    isBoundary: false,
    scoreAfter: 0,
    wicketsAfter: 0,
    legalBalls: 1,
    commentary: null,
    commentaryBy: null,
    eventLabel: '0',
    createdAt: new Date(),
    ...overrides,
  };
}

describe('Cricket Scoring Engine', () => {
  it('formats overs strictly from legal balls', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(13)).toBe('2.1');
    expect(formatOvers(120)).toBe('20.0');
  });

  it('calculates run rate accurately', () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(10, 6)).toBe(10);
    expect(calculateRunRate(45, 30)).toBe(9);
    expect(calculateRunRate(7, 4)).toBe(10.5);
  });

  it('does not count wides or no-balls as legal balls, rotates strike properly, and credits extras correctly', () => {
    const match = makeMatch(20);
    const balls: BallRecord[] = [
      // Ball 1: legal single -> Rohit rotates to non-striker
      makeBall({ seq: 1, over: 0, ballInOver: 1, isLegal: true, runsBat: 1, totalRuns: 1, scoreAfter: 1, legalBalls: 1, eventLabel: '1' }),
      // Wide: extra run, still legalBalls = 1, Jaiswal stays on strike
      makeBall({
        seq: 2,
        over: 0,
        ballInOver: 2,
        isLegal: false,
        batsman: 'Yashasvi Jaiswal',
        nonStriker: 'Rohit Sharma',
        runsBat: 0,
        runsExtra: 1,
        totalRuns: 1,
        extraType: 'wide',
        scoreAfter: 2,
        legalBalls: 1,
        eventLabel: 'Wd',
      }),
      // No-ball + 4 off bat: extra 1 + bat 4, still legalBalls = 1
      makeBall({
        seq: 3,
        over: 0,
        ballInOver: 2,
        isLegal: false,
        batsman: 'Yashasvi Jaiswal',
        nonStriker: 'Rohit Sharma',
        runsBat: 4,
        runsExtra: 1,
        totalRuns: 5,
        extraType: 'no_ball',
        isBoundary: true,
        scoreAfter: 7,
        legalBalls: 1,
        eventLabel: '5nb',
      }),
      // Legal 2 byes: legalBalls = 2, NOT charged to bowler, NOT credited to batsman
      makeBall({
        seq: 4,
        over: 0,
        ballInOver: 2,
        isLegal: true,
        batsman: 'Yashasvi Jaiswal',
        nonStriker: 'Rohit Sharma',
        runsBat: 0,
        runsExtra: 2,
        totalRuns: 2,
        extraType: 'bye',
        scoreAfter: 9,
        legalBalls: 2,
        eventLabel: '2b',
      }),
    ];

    const scorecard = buildFullScorecard(match, balls);
    const inn1 = scorecard.innings[0];

    expect(inn1.runs).toBe(9);
    expect(inn1.legalBalls).toBe(2);
    expect(inn1.overs).toBe('0.2');
    expect(inn1.extras.total).toBe(4);
    expect(inn1.extras.wides).toBe(1);
    expect(inn1.extras.noBalls).toBe(1);
    expect(inn1.extras.byes).toBe(2);

    const rohit = inn1.batting.find((b) => b.name === 'Rohit Sharma')!;
    const jaiswal = inn1.batting.find((b) => b.name === 'Yashasvi Jaiswal')!;
    expect(rohit.runs).toBe(1);
    expect(rohit.balls).toBe(1);
    expect(jaiswal.runs).toBe(4);
    expect(jaiswal.balls).toBe(2); // faced no-ball + bye, NOT wide

    const starc = inn1.bowling.find((b) => b.name === 'Mitchell Starc')!;
    expect(starc.legalBalls).toBe(2);
    expect(starc.runs).toBe(7); // 9 total minus 2 byes
    expect(starc.wides).toBe(1);
    expect(starc.noBalls).toBe(1);
  });

  it('rotates strike at end of over and transitions innings accurately', () => {
    const match = makeMatch(1);
    const balls: BallRecord[] = [];
    for (let i = 1; i <= 6; i++) {
      const draft = generateNextBall(match, balls, () => 0.1)!; // dot balls
      balls.push(
        makeBall({
          ...draft,
          id: `sim-${draft.seq}`,
        }),
      );
    }

    const crease = deriveCreaseState(match, balls);
    expect(crease.innings).toBe(2);
    expect(crease.target).toBe(1);
    expect(crease.battingTeam).toBe('Australia');
    expect(crease.legalBalls).toBe(0);

    const live = buildLiveScoreSnapshot(match, balls);
    expect(live.innings).toBe(2);
    expect(live.nextPredictableOver).toBe(1);
  });

  it('maps over runs to prediction buckets and locks started overs', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');
    expect(bucketForRuns(24)).toBe('11+');

    const match = makeMatch(20);
    expect(isPredictionOverLocked([], match, 1, 1)).toBe(false);
    const oneBall = [makeBall({ seq: 1, over: 0, ballInOver: 1, legalBalls: 1 })];
    expect(isPredictionOverLocked(oneBall, match, 1, 1)).toBe(true);
    expect(isPredictionOverLocked(oneBall, match, 1, 2)).toBe(false);
  });
});
