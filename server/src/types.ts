export type UserRole = 'fan' | 'admin';
export type MatchStatus = 'scheduled' | 'live' | 'completed';
export type PredictionBucket = '0-5' | '6-10' | '11+';
export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';

export const PREDICTION_BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface MatchRecord {
  id: string;
  title: string;
  series: string;
  venue: string;
  format: string;
  oversPerInnings: number;
  status: MatchStatus;
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  tossWinner: string;
  tossDecision: string;
  currentInnings: number;
  lastSeq: number;
  loopCount: number;
  target: number | null;
  resultText: string | null;
  simulatorRunning: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface BallRecord {
  id: string;
  matchId: string;
  seq: number;
  innings: number;
  over: number;          // 0-indexed over number (over 0 = 1st over, balls 0.1..0.6)
  ballInOver: number;    // 1..6 for legal balls; current count+1 or same for extras display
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
  legalBalls: number;    // legal balls bowled in this innings AFTER this delivery
  commentary: string | null;
  commentaryBy: string | null;
  eventLabel: string;
  createdAt: Date;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  userName?: string;
  innings: number;
  over: number;          // 1-indexed over number (over 1 = balls 0.1..0.6) for API ergonomics
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number | null;
  settled: boolean;
  createdAt: Date;
}

export interface ChatMessageRecord {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  moderated: boolean;
  createdAt: Date;
}

export interface InningsSummaryRecord {
  id: string;
  matchId: string;
  innings: number;
  summary: string;
  highlights: string[];
  provider: string;
  createdAt: Date;
}

export interface BattingLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string;
  isOnStrike: boolean;
  isBatting: boolean;
}

export interface BowlingLine {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  batsman: string;
  dismissal: string;
}

export interface OverSummary {
  innings: number;
  over: number; // 1-indexed display over
  runs: number;
  wickets: number;
  legalBalls: number;
  events: string[];
  bowler: string;
}

export interface InningsScorecard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  batting: BattingLine[];
  bowling: BowlingLine[];
  fallOfWickets: FallOfWicket[];
  oversBreakdown: OverSummary[];
}

export interface WinProbability {
  teamA: string;
  teamAShort: string;
  teamAProb: number;
  teamB: string;
  teamBShort: string;
  teamBProb: number;
  basis: string;
}

export interface LiveScoreSnapshot {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRuns: number | null;
  requiredRunRate: number | null;
  ballsRemaining: number;
  striker: { name: string; runs: number; balls: number; fours: number; sixes: number } | null;
  nonStriker: { name: string; runs: number; balls: number; fours: number; sixes: number } | null;
  bowler: { name: string; overs: string; runs: number; wickets: number; economy: number } | null;
  currentOverBalls: string[];
  currentOverNumber: number;      // 1-indexed over currently in progress (or next to start)
  nextPredictableOver: number;    // 1-indexed over that is still open for predictions
  inningsComplete: boolean;
  matchComplete: boolean;
  resultText: string | null;
  winProbability: WinProbability;
  lastSeq: number;
}

export interface FullScorecard {
  matchId: string;
  title: string;
  status: MatchStatus;
  venue: string;
  oversPerInnings: number;
  currentInnings: number;
  target: number | null;
  resultText: string | null;
  lastSeq: number;
  live: LiveScoreSnapshot;
  innings: InningsScorecard[];
  inningsSummaries: InningsSummaryRecord[];
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exact: number;
  adjacent: number;
  settledCount: number;
  totalPredictions: number;
}

export type RealtimeEvent =
  | {
      type: 'ball';
      matchId: string;
      seq: number;
      ball: BallRecord;
      score: LiveScoreSnapshot;
      replay?: boolean;
    }
  | {
      type: 'commentary';
      matchId: string;
      seq: number;
      commentary: string;
      commentaryBy: string;
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessageRecord;
    }
  | {
      type: 'leaderboard';
      matchId: string;
      leaderboard: LeaderboardEntry[];
      settledOver?: { innings: number; over: number; actualRuns: number; actualBucket: PredictionBucket };
    }
  | {
      type: 'innings_summary';
      matchId: string;
      summary: InningsSummaryRecord;
    }
  | {
      type: 'match_reset';
      matchId: string;
      loopCount: number;
      match: MatchRecord;
    };
