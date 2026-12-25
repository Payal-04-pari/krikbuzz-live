import type {
  BallRecord,
  BattingLine,
  BowlingLine,
  ExtraType,
  FallOfWicket,
  FullScorecard,
  InningsScorecard,
  InningsSummaryRecord,
  LiveScoreSnapshot,
  MatchRecord,
  OverSummary,
  PredictionBucket,
} from '../types.js';
import { getRosterForTeam } from './teams.js';
import { computeWinProbability } from './winProb.js';

export function formatOvers(legalBalls: number): string {
  const completed = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${completed}.${balls}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function getInningsTeams(match: MatchRecord, innings: number): { battingTeam: string; bowlingTeam: string } {
  const tossBatFirst = match.tossDecision.toLowerCase().startsWith('bat');
  const firstBatting = tossBatFirst
    ? match.tossWinner
    : match.tossWinner === match.teamA
      ? match.teamB
      : match.teamA;
  const firstBowling = firstBatting === match.teamA ? match.teamB : match.teamA;
  return innings === 1
    ? { battingTeam: firstBatting, bowlingTeam: firstBowling }
    : { battingTeam: firstBowling, bowlingTeam: firstBatting };
}

export interface CreaseState {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  striker: string;
  nonStriker: string;
  bowler: string;
  previousBowler: string | null;
  nextBatterIndex: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overRuns: number;
  currentOverEvents: string[];
  inningsComplete: boolean;
  matchComplete: boolean;
  target: number | null;
  resultText: string | null;
}

export function selectNextBowler(bowlingTeam: string, overNumberZeroIndexed: number, previousBowler: string | null): string {
  const { bowlers } = getRosterForTeam(bowlingTeam);
  let candidate = bowlers[overNumberZeroIndexed % bowlers.length];
  if (candidate === previousBowler && bowlers.length > 1) {
    candidate = bowlers[(overNumberZeroIndexed + 1) % bowlers.length];
  }
  return candidate;
}

export function deriveCreaseState(match: MatchRecord, allBalls: BallRecord[]): CreaseState {
  const sorted = [...allBalls].sort((a, b) => a.seq - b.seq);
  const inn1Balls = sorted.filter((b) => b.innings === 1);
  const inn2Balls = sorted.filter((b) => b.innings === 2);

  const inn1State = replayInningsState(match, 1, inn1Balls, null);
  const inn1Target = inn1State.inningsComplete ? inn1State.runs + 1 : null;

  if (!inn1State.inningsComplete && inn2Balls.length === 0) {
    return { ...inn1State, target: null, matchComplete: false, resultText: null };
  }

  const target = inn1Target ?? match.target ?? inn1State.runs + 1;
  const inn2State = replayInningsState(match, 2, inn2Balls, target);

  let matchComplete = false;
  let resultText: string | null = null;
  if (inn2State.inningsComplete) {
    matchComplete = true;
    if (inn2State.runs >= target) {
      const wicketsLeft = Math.max(1, 10 - inn2State.wickets);
      const ballsLeft = match.oversPerInnings * 6 - inn2State.legalBalls;
      resultText = `${inn2State.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'} (${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} left)`;
    } else if (inn2State.runs === target - 1) {
      resultText = 'Match tied!';
    } else {
      const margin = target - 1 - inn2State.runs;
      resultText = `${inn1State.battingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  return {
    ...inn2State,
    target,
    matchComplete,
    resultText,
  };
}

function replayInningsState(
  match: MatchRecord,
  innings: number,
  balls: BallRecord[],
  target: number | null,
): Omit<CreaseState, 'matchComplete' | 'resultText' | 'target'> {
  const { battingTeam, bowlingTeam } = getInningsTeams(match, innings);
  const roster = getRosterForTeam(battingTeam);
  const maxLegalBalls = match.oversPerInnings * 6;

  let striker = roster.batters[0];
  let nonStriker = roster.batters[1];
  let nextBatterIndex = 2;
  let previousBowler: string | null = null;
  let bowler = selectNextBowler(bowlingTeam, 0, null);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let overRuns = 0;
  let currentOverEvents: string[] = [];

  for (const ball of balls) {
    // Sync striker/non-striker cleanly with what was actually recorded on the ball
    striker = ball.batsman;
    nonStriker = ball.nonStriker;
    bowler = ball.bowler;

    runs += ball.totalRuns;
    overRuns += ball.totalRuns;
    if (ball.isLegal) {
      legalBalls += 1;
    }

    currentOverEvents.push(ball.eventLabel);

    if (ball.isWicket) {
      wickets += 1;
      const outName = ball.dismissed || striker;
      const nextBatter = roster.batters[nextBatterIndex] ?? `${battingTeam} Batter ${nextBatterIndex + 1}`;
      nextBatterIndex += 1;
      if (outName === striker) {
        striker = nextBatter;
      } else {
        nonStriker = nextBatter;
      }
    }

    // Rotate strike on odd running runs
    const runningRuns = ball.extraType === 'wide' ? Math.max(0, ball.runsExtra - 1) : ball.extraType === 'bye' || ball.extraType === 'leg_bye' ? ball.runsExtra : ball.runsBat;
    if (!ball.isWicket && runningRuns % 2 === 1) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }

    // End of over rotation & bowler change
    if (ball.isLegal && legalBalls % 6 === 0) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
      previousBowler = bowler;
      overRuns = 0;
      currentOverEvents = [];
      const nextOverIdx = Math.floor(legalBalls / 6);
      if (nextOverIdx < match.oversPerInnings) {
        bowler = selectNextBowler(bowlingTeam, nextOverIdx, previousBowler);
      }
    }
  }

  const inningsComplete =
    wickets >= 10 ||
    legalBalls >= maxLegalBalls ||
    (target !== null && runs >= target);

  return {
    innings,
    battingTeam,
    bowlingTeam,
    striker,
    nonStriker,
    bowler,
    previousBowler,
    nextBatterIndex,
    runs,
    wickets,
    legalBalls,
    overRuns,
    currentOverEvents,
    inningsComplete,
  };
}

export function buildInningsScorecard(match: MatchRecord, innings: number, balls: BallRecord[]): InningsScorecard {
  const { battingTeam, bowlingTeam } = getInningsTeams(match, innings);
  const innBalls = [...balls].filter((b) => b.innings === innings).sort((a, b) => a.seq - b.seq);

  const battingMap = new Map<string, BattingLine>();
  const bowlingMap = new Map<string, BowlingLine>();
  const overRunsMap = new Map<number, { runs: number; wickets: number; legalBalls: number; events: string[]; bowler: string; runsConceded: number }>();
  const fallOfWickets: FallOfWicket[] = [];
  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  const ensureBatter = (name: string): BattingLine => {
    let row = battingMap.get(name);
    if (!row) {
      row = {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: 'not out',
        isOnStrike: false,
        isBatting: false,
      };
      battingMap.set(name, row);
    }
    return row;
  };

  const ensureBowler = (name: string): BowlingLine => {
    let row = bowlingMap.get(name);
    if (!row) {
      row = {
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
      };
      bowlingMap.set(name, row);
    }
    return row;
  };

  for (const ball of innBalls) {
    const bat = ensureBatter(ball.batsman);
    ensureBatter(ball.nonStriker);
    const bowl = ensureBowler(ball.bowler);

    runs += ball.totalRuns;
    extras.total += ball.runsExtra;

    if (ball.extraType === 'wide') {
      extras.wides += ball.runsExtra;
      bowl.wides += 1;
    } else if (ball.extraType === 'no_ball') {
      extras.noBalls += ball.runsExtra;
      bowl.noBalls += 1;
    } else if (ball.extraType === 'bye') {
      extras.byes += ball.runsExtra;
    } else if (ball.extraType === 'leg_bye') {
      extras.legByes += ball.runsExtra;
    }

    // Batsman faces ball on every delivery except wides
    if (ball.extraType !== 'wide') {
      bat.balls += 1;
    }
    bat.runs += ball.runsBat;
    if (ball.runsBat === 4) bat.fours += 1;
    if (ball.runsBat === 6) bat.sixes += 1;

    // Bowler charged runs for bat + wides + no-balls (not byes/leg-byes)
    const bowlerRuns = ball.extraType === 'bye' || ball.extraType === 'leg_bye' ? 0 : ball.totalRuns;
    bowl.runs += bowlerRuns;

    if (ball.isLegal) {
      legalBalls += 1;
      bowl.legalBalls += 1;
    }

    const overIdx = ball.over;
    const overRec = overRunsMap.get(overIdx) || {
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      events: [],
      bowler: ball.bowler,
      runsConceded: 0,
    };
    overRec.runs += ball.totalRuns;
    overRec.runsConceded += bowlerRuns;
    if (ball.isLegal) overRec.legalBalls += 1;
    overRec.events.push(ball.eventLabel);
    overRunsMap.set(overIdx, overRec);

    if (ball.isWicket) {
      wickets += 1;
      overRec.wickets += 1;
      const outName = ball.dismissed || ball.batsman;
      const outBat = ensureBatter(outName);
      outBat.isOut = true;
      const wt = ball.wicketType || 'caught';
      outBat.dismissal =
        wt === 'run out'
          ? `run out`
          : wt === 'bowled'
            ? `b ${ball.bowler}`
            : wt === 'lbw'
              ? `lbw b ${ball.bowler}`
              : wt === 'stumped'
                ? `st b ${ball.bowler}`
                : `c & b ${ball.bowler}`;
      if (wt !== 'run out') {
        bowl.wickets += 1;
      }
      fallOfWickets.push({
        wicketNumber: wickets,
        score: runs,
        overs: formatOvers(legalBalls),
        batsman: outName,
        dismissal: outBat.dismissal,
      });
    }
  }

  // Maiden overs calculation
  for (const ov of overRunsMap.values()) {
    if (ov.legalBalls === 6 && ov.runsConceded === 0) {
      const bowl = bowlingMap.get(ov.bowler);
      if (bowl) bowl.maidens += 1;
    }
  }

  const crease = replayInningsState(match, innings, innBalls, innings === 2 ? match.target : null);

  for (const bat of battingMap.values()) {
    bat.strikeRate = bat.balls > 0 ? Number(((bat.runs * 100) / bat.balls).toFixed(1)) : 0;
    bat.isBatting = !bat.isOut && (bat.name === crease.striker || bat.name === crease.nonStriker);
    bat.isOnStrike = !bat.isOut && bat.name === crease.striker;
  }

  // Ensure current crease batters appear even before facing a ball
  if (!crease.inningsComplete && innBalls.length > 0) {
    for (const activeName of [crease.striker, crease.nonStriker]) {
      const existing = ensureBatter(activeName);
      existing.isBatting = !existing.isOut;
      existing.isOnStrike = !existing.isOut && activeName === crease.striker;
    }
  }

  for (const bowl of bowlingMap.values()) {
    bowl.overs = formatOvers(bowl.legalBalls);
    bowl.economy = bowl.legalBalls > 0 ? Number(((bowl.runs * 6) / bowl.legalBalls).toFixed(2)) : 0;
  }

  const oversBreakdown: OverSummary[] = [...overRunsMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([overIdx, ov]) => ({
      innings,
      over: overIdx + 1,
      runs: ov.runs,
      wickets: ov.wickets,
      legalBalls: ov.legalBalls,
      events: ov.events,
      bowler: ov.bowler,
    }));

  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    extras,
    batting: [...battingMap.values()],
    bowling: [...bowlingMap.values()],
    fallOfWickets,
    oversBreakdown,
  };
}

export function buildLiveScoreSnapshot(match: MatchRecord, allBalls: BallRecord[]): LiveScoreSnapshot {
  const crease = deriveCreaseState(match, allBalls);
  const currentCard = buildInningsScorecard(match, crease.innings, allBalls);

  const totalBalls = match.oversPerInnings * 6;
  const ballsRemaining = Math.max(0, totalBalls - crease.legalBalls);
  const requiredRuns = crease.target !== null ? Math.max(0, crease.target - crease.runs) : null;
  const requiredRunRate =
    requiredRuns !== null && ballsRemaining > 0
      ? Number(((requiredRuns * 6) / ballsRemaining).toFixed(2))
      : requiredRuns === 0
        ? 0
        : null;

  const strikerLine = currentCard.batting.find((b) => b.name === crease.striker) || null;
  const nonStrikerLine = currentCard.batting.find((b) => b.name === crease.nonStriker) || null;
  const bowlerLine = currentCard.bowling.find((b) => b.name === crease.bowler) || null;

  // 1-indexed over numbers:
  // If legalBalls === 0 -> over 1 has NOT started yet, so over 1 is open for prediction.
  // If legalBalls === 1..6 -> over 1 has started; next predictable over is 2.
  const currentOverNumber = Math.min(match.oversPerInnings, Math.floor(crease.legalBalls / 6) + 1);
  const nextPredictableOver = crease.legalBalls === 0
    ? 1
    : Math.floor(crease.legalBalls / 6) + 2;

  const winProbability = computeWinProbability({
    match,
    innings: crease.innings,
    battingTeam: crease.battingTeam,
    runs: crease.runs,
    wickets: crease.wickets,
    legalBalls: crease.legalBalls,
    target: crease.target,
    matchComplete: crease.matchComplete,
    resultText: crease.resultText,
  });

  const lastSeq = allBalls.reduce((max, b) => (b.seq > max ? b.seq : max), 0);

  return {
    innings: crease.innings,
    battingTeam: crease.battingTeam,
    bowlingTeam: crease.bowlingTeam,
    runs: crease.runs,
    wickets: crease.wickets,
    legalBalls: crease.legalBalls,
    overs: formatOvers(crease.legalBalls),
    runRate: calculateRunRate(crease.runs, crease.legalBalls),
    target: crease.target,
    requiredRuns,
    requiredRunRate,
    ballsRemaining,
    striker: strikerLine
      ? {
          name: strikerLine.name,
          runs: strikerLine.runs,
          balls: strikerLine.balls,
          fours: strikerLine.fours,
          sixes: strikerLine.sixes,
        }
      : { name: crease.striker, runs: 0, balls: 0, fours: 0, sixes: 0 },
    nonStriker: nonStrikerLine
      ? {
          name: nonStrikerLine.name,
          runs: nonStrikerLine.runs,
          balls: nonStrikerLine.balls,
          fours: nonStrikerLine.fours,
          sixes: nonStrikerLine.sixes,
        }
      : { name: crease.nonStriker, runs: 0, balls: 0, fours: 0, sixes: 0 },
    bowler: bowlerLine
      ? {
          name: bowlerLine.name,
          overs: bowlerLine.overs,
          runs: bowlerLine.runs,
          wickets: bowlerLine.wickets,
          economy: bowlerLine.economy,
        }
      : { name: crease.bowler, overs: '0.0', runs: 0, wickets: 0, economy: 0 },
    currentOverBalls: crease.currentOverEvents,
    currentOverNumber,
    nextPredictableOver,
    inningsComplete: crease.inningsComplete,
    matchComplete: crease.matchComplete,
    resultText: crease.resultText,
    winProbability,
    lastSeq,
  };
}

export function buildFullScorecard(
  match: MatchRecord,
  allBalls: BallRecord[],
  inningsSummaries: InningsSummaryRecord[] = [],
): FullScorecard {
  const inn1 = buildInningsScorecard(match, 1, allBalls);
  const hasInn2 = allBalls.some((b) => b.innings === 2) || match.currentInnings === 2;
  const innings = [inn1];
  if (hasInn2) {
    innings.push(buildInningsScorecard(match, 2, allBalls));
  }
  const live = buildLiveScoreSnapshot(match, allBalls);
  return {
    matchId: match.id,
    title: match.title,
    status: match.status,
    venue: match.venue,
    oversPerInnings: match.oversPerInnings,
    currentInnings: live.innings,
    target: live.target,
    resultText: live.resultText ?? match.resultText,
    lastSeq: live.lastSeq,
    live,
    innings,
    inningsSummaries,
  };
}

export function buildEventLabel(
  runsBat: number,
  runsExtra: number,
  extraType: ExtraType,
  isWicket: boolean,
): string {
  if (isWicket) return runsBat > 0 ? `W+${runsBat}` : 'W';
  if (extraType === 'wide') return runsExtra > 1 ? `${runsExtra}wd` : 'Wd';
  if (extraType === 'no_ball') return runsBat > 0 ? `${runsBat + 1}nb` : 'Nb';
  if (extraType === 'bye') return `${runsExtra}b`;
  if (extraType === 'leg_bye') return `${runsExtra}lb`;
  return String(runsBat);
}

/**
 * Checks if a given (innings, over [1-indexed]) has already started and is locked for predictions.
 */
export function isPredictionOverLocked(allBalls: BallRecord[], match: MatchRecord, innings: number, overOneIndexed: number): boolean {
  if (overOneIndexed < 1 || overOneIndexed > match.oversPerInnings) return true;
  const innBalls = allBalls.filter((b) => b.innings === innings);
  const currentMaxInnings = allBalls.reduce((max, b) => Math.max(max, b.innings), 1);

  if (innings < currentMaxInnings) return true;
  const legalBallsInInnings = innBalls.filter((b) => b.isLegal).length;

  // If over N has already started (any ball recorded in over index N-1, or legalBalls >= (N-1)*6 + 1)
  const overZeroIdx = overOneIndexed - 1;
  const hasBallInOver = innBalls.some((b) => b.over >= overZeroIdx);
  if (hasBallInOver) return true;
  if (legalBallsInInnings > overZeroIdx * 6) return true;
  if (legalBallsInInnings >= match.oversPerInnings * 6) return true;

  return false;
}

/**
 * Calculates total runs scored in a completed 1-indexed over. Returns null if over is not yet finished.
 */
export function getCompletedOverRuns(
  allBalls: BallRecord[],
  match: MatchRecord,
  innings: number,
  overOneIndexed: number,
): number | null {
  const overZeroIdx = overOneIndexed - 1;
  const innBalls = allBalls.filter((b) => b.innings === innings);
  const overBalls = innBalls.filter((b) => b.over === overZeroIdx);
  if (overBalls.length === 0) return null;

  const legalInOver = overBalls.filter((b) => b.isLegal).length;
  const innWickets = innBalls.filter((b) => b.isWicket).length;
  const innTotalRuns = innBalls.reduce((sum, b) => sum + b.totalRuns, 0);
  const chaseFinished = innings === 2 && match.target !== null && innTotalRuns >= match.target;
  const allOut = innWickets >= 10;

  if (legalInOver >= 6 || allOut || chaseFinished) {
    return overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
  }
  return null;
}
