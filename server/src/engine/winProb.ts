import type { MatchRecord, WinProbability } from '../types.js';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export interface WinProbInput {
  match: MatchRecord;
  innings: number;
  battingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  target: number | null;
  matchComplete: boolean;
  resultText: string | null;
}

/**
 * Transparent T20 win-probability model based on par score (innings 1)
 * and required run rate vs wickets in hand (innings 2).
 */
export function computeWinProbability(input: WinProbInput): WinProbability {
  const { match, innings, battingTeam, runs, wickets, legalBalls, target, matchComplete, resultText } = input;
  const totalBalls = match.oversPerInnings * 6;
  const wicketsInHand = Math.max(0, 10 - wickets);

  const battingIsA = battingTeam === match.teamA;

  if (matchComplete) {
    let teamAProb = 50;
    if (resultText && resultText.toLowerCase().includes(match.teamA.toLowerCase())) {
      teamAProb = 100;
    } else if (resultText && resultText.toLowerCase().includes(match.teamB.toLowerCase())) {
      teamAProb = 0;
    }
    return {
      teamA: match.teamA,
      teamAShort: match.teamAShort,
      teamAProb,
      teamB: match.teamB,
      teamBShort: match.teamBShort,
      teamBProb: 100 - teamAProb,
      basis: 'Match completed',
    };
  }

  let battingProb = 50;
  let basis = 'Par score projection';

  if (innings === 1) {
    // Expected T20 1st innings par run rate ~ 8.4 RPO (scaled smoothly)
    const parRuns = (legalBalls / 6) * 8.4;
    const wicketsParLost = (legalBalls / totalBalls) * 6.5;
    const runAdvantage = (runs - parRuns) / 22;
    const wicketAdvantage = (wicketsParLost - wickets) / 2.6;
    const progressFactor = clamp(legalBalls / Math.max(totalBalls * 0.5, 1), 0.2, 1.0);
    battingProb = Math.round(sigmoid((runAdvantage + wicketAdvantage * 0.9) * progressFactor) * 100);
    basis = legalBalls === 0 ? 'Pre-match even odds' : `1st innings vs ${Math.round(8.4 * match.oversPerInnings)} par`;
  } else if (target !== null) {
    const runsNeeded = target - runs;
    const ballsLeft = Math.max(0, totalBalls - legalBalls);

    if (runsNeeded <= 0) {
      battingProb = 100;
      basis = 'Target achieved';
    } else if (ballsLeft === 0 || wicketsInHand === 0) {
      battingProb = 0;
      basis = 'No resources remaining';
    } else {
      const rrr = (runsNeeded * 6) / ballsLeft;
      const expectedCapability = 8.8 * (0.42 + 0.58 * (wicketsInHand / 10));
      const margin = expectedCapability - rrr;
      const ballsFactor = clamp(1 - ballsLeft / (totalBalls * 1.4), 0.35, 0.95);
      const latePressure = ballsLeft <= 12 && runsNeeded > ballsLeft * 2 ? -1.4 : 0;
      battingProb = Math.round(sigmoid(margin * 0.55 * (1 + ballsFactor) + latePressure) * 100);
      basis = `Need ${runsNeeded} off ${ballsLeft} (RRR ${rrr.toFixed(2)})`;
    }
  }

  battingProb = clamp(battingProb, 1, 99);
  const teamAProb = battingIsA ? battingProb : 100 - battingProb;
  return {
    teamA: match.teamA,
    teamAShort: match.teamAShort,
    teamAProb,
    teamB: match.teamB,
    teamBShort: match.teamBShort,
    teamBProb: 100 - teamAProb,
    basis,
  };
}
