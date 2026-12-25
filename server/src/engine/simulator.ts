import type { BallRecord, ExtraType, MatchRecord } from '../types.js';
import { buildEventLabel, deriveCreaseState } from './scoring.js';
import { getPlayerProfile } from './teams.js';

export interface GeneratedBallDraft {
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  batsman: string;
  nonStriker: string;
  bowler: string;
  battingTeam: string;
  bowlingTeam: string;
  runsBat: number;
  runsExtra: number;
  totalRuns: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  dismissed: string | null;
  isBoundary: boolean;
  scoreAfter: number;
  wicketsAfter: number;
  legalBalls: number;
  eventLabel: string;
  completedOver: { innings: number; over: number } | null;
  completedInnings: number | null;
  matchComplete: boolean;
  newTarget: number | null;
  resultText: string | null;
}

interface WeightedOutcome {
  id: 'dot' | 'one' | 'two' | 'three' | 'four' | 'six' | 'wicket' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
  weight: number;
}

function pickWeighted<T extends { weight: number }>(items: T[], rng: () => number): T {
  const total = items.reduce((sum, item) => sum + Math.max(0, item.weight), 0);
  let r = rng() * total;
  for (const item of items) {
    r -= Math.max(0, item.weight);
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

/**
 * Generates a realistic T20 delivery using phase-aware weighted probabilities
 * scaled by batter & bowler ratings.
 */
export function generateNextBall(
  match: MatchRecord,
  existingBalls: BallRecord[],
  rng: () => number = Math.random,
): GeneratedBallDraft | null {
  const crease = deriveCreaseState(match, existingBalls);
  if (crease.matchComplete) return null;

  // If innings 1 just completed on previous ball, start innings 2 automatically
  const isPowerplay = crease.legalBalls < 36;
  const isDeath = crease.legalBalls >= Math.max(0, (match.oversPerInnings - 4) * 6);
  const batProfile = getPlayerProfile(crease.battingTeam, crease.striker);
  const bowlProfile = getPlayerProfile(crease.bowlingTeam, crease.bowler);
  const skillFactor = batProfile.battingRating / bowlProfile.bowlingRating;

  const outcomes: WeightedOutcome[] = [
    { id: 'dot', weight: isDeath ? 22 : isPowerplay ? 30 : 28 },
    { id: 'one', weight: isDeath ? 26 : 33 },
    { id: 'two', weight: isDeath ? 9 : 7 },
    { id: 'three', weight: 1.5 },
    { id: 'four', weight: (isPowerplay ? 14 : isDeath ? 16 : 11) * Math.pow(skillFactor, 0.7) },
    { id: 'six', weight: (isDeath ? 11 : isPowerplay ? 5.5 : 5) * Math.pow(skillFactor, 0.85) },
    { id: 'wicket', weight: (isDeath ? 6.5 : 4.2) / Math.pow(skillFactor, 0.65) },
    { id: 'wide', weight: isDeath ? 3.5 : 2.3 },
    { id: 'no_ball', weight: isDeath ? 1.2 : 0.7 },
    { id: 'bye', weight: 0.7 },
    { id: 'leg_bye', weight: 1.8 },
  ];

  const picked = pickWeighted(outcomes, rng);

  let runsBat = 0;
  let runsExtra = 0;
  let extraType: ExtraType = 'none';
  let isLegal = true;
  let isWicket = false;
  let wicketType: string | null = null;
  let dismissed: string | null = null;

  switch (picked.id) {
    case 'dot':
      runsBat = 0;
      break;
    case 'one':
      runsBat = 1;
      break;
    case 'two':
      runsBat = 2;
      break;
    case 'three':
      runsBat = 3;
      break;
    case 'four':
      runsBat = 4;
      break;
    case 'six':
      runsBat = 6;
      break;
    case 'wicket': {
      isWicket = true;
      const wicketRoll = rng();
      wicketType =
        wicketRoll < 0.56 ? 'caught' : wicketRoll < 0.78 ? 'bowled' : wicketRoll < 0.9 ? 'lbw' : wicketRoll < 0.96 ? 'run out' : 'stumped';
      dismissed = wicketType === 'run out' && rng() < 0.35 ? crease.nonStriker : crease.striker;
      break;
    }
    case 'wide':
      isLegal = false;
      extraType = 'wide';
      runsExtra = rng() < 0.12 ? 2 : rng() < 0.04 ? 5 : 1;
      break;
    case 'no_ball':
      isLegal = false;
      extraType = 'no_ball';
      runsExtra = 1;
      runsBat = rng() < 0.25 ? 4 : rng() < 0.45 ? 1 : rng() < 0.55 ? 6 : 0;
      break;
    case 'bye':
      extraType = 'bye';
      runsExtra = rng() < 0.2 ? 4 : 1;
      break;
    case 'leg_bye':
      extraType = 'leg_bye';
      runsExtra = rng() < 0.18 ? 4 : rng() < 0.3 ? 2 : 1;
      break;
  }

  const totalRuns = runsBat + runsExtra;
  const over = Math.floor(crease.legalBalls / 6);
  const ballInOver = (crease.legalBalls % 6) + 1;
  const legalBallsAfter = crease.legalBalls + (isLegal ? 1 : 0);
  const scoreAfter = crease.runs + totalRuns;
  const wicketsAfter = crease.wickets + (isWicket ? 1 : 0);
  const lastSeq = existingBalls.reduce((max, b) => (b.seq > max ? b.seq : max), 0);
  const eventLabel = buildEventLabel(runsBat, runsExtra, extraType, isWicket);

  const maxLegalBalls = match.oversPerInnings * 6;
  const chaseWon = crease.innings === 2 && crease.target !== null && scoreAfter >= crease.target;
  const inningsEnded = wicketsAfter >= 10 || legalBallsAfter >= maxLegalBalls || chaseWon;
  const overFinished = (isLegal && legalBallsAfter % 6 === 0) || inningsEnded;

  let matchComplete = false;
  let resultText: string | null = null;
  let newTarget: number | null = crease.target;

  if (crease.innings === 1 && inningsEnded) {
    newTarget = scoreAfter + 1;
  } else if (crease.innings === 2 && inningsEnded && crease.target !== null) {
    matchComplete = true;
    if (scoreAfter >= crease.target) {
      const wicketsLeft = Math.max(1, 10 - wicketsAfter);
      const ballsLeft = maxLegalBalls - legalBallsAfter;
      resultText = `${crease.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'} (${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} left)`;
    } else if (scoreAfter === crease.target - 1) {
      resultText = 'Match tied!';
    } else {
      const margin = crease.target - 1 - scoreAfter;
      resultText = `${crease.bowlingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  return {
    seq: lastSeq + 1,
    innings: crease.innings,
    over,
    ballInOver,
    isLegal,
    batsman: crease.striker,
    nonStriker: crease.nonStriker,
    bowler: crease.bowler,
    battingTeam: crease.battingTeam,
    bowlingTeam: crease.bowlingTeam,
    runsBat,
    runsExtra,
    totalRuns,
    extraType,
    isWicket,
    wicketType,
    dismissed,
    isBoundary: runsBat === 4 || runsBat === 6,
    scoreAfter,
    wicketsAfter,
    legalBalls: legalBallsAfter,
    eventLabel,
    completedOver: overFinished ? { innings: crease.innings, over: over + 1 } : null,
    completedInnings: inningsEnded ? crease.innings : null,
    matchComplete,
    newTarget,
    resultText,
  };
}
