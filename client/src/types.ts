export type UserRole = 'fan' | 'admin';
export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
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
  currentOverNumber: number;
  nextPredictableOver: number;
  inningsComplete: boolean;
  matchComplete: boolean;
  resultText: string | null;
  winProbability: WinProbability;
  lastSeq: number;
}

export interface MatchInfo {
  id: string;
  title: string;
  series: string;
  venue: string;
  format: string;
  oversPerInnings: number;
  status: 'scheduled' | 'live' | 'completed';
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
  activeViewers?: number;
  live?: LiveScoreSnapshot;
}

export interface BallRecord {
  id: string;
  matchId: string;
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
  extraType: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
  isWicket: boolean;
  wicketType: string | null;
  dismissed: string | null;
  isBoundary: boolean;
  scoreAfter: number;
  wicketsAfter: number;
  legalBalls: number;
  commentary: string | null;
  commentaryBy: string | null;
  eventLabel: string;
  createdAt: string;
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
  fallOfWickets: Array<{
    wicketNumber: number;
    score: number;
    overs: string;
    batsman: string;
    dismissal: string;
  }>;
  oversBreakdown: Array<{
    innings: number;
    over: number;
    runs: number;
    wickets: number;
    legalBalls: number;
    events: string[];
    bowler: string;
  }>;
}

export interface InningsSummary {
  id: string;
  innings: number;
  summary: string;
  highlights: string[];
  provider: string;
}

export interface FullScorecard {
  matchId: string;
  title: string;
  status: string;
  venue: string;
  oversPerInnings: number;
  currentInnings: number;
  target: number | null;
  resultText: string | null;
  lastSeq: number;
  live: LiveScoreSnapshot;
  innings: InningsScorecard[];
  inningsSummaries: InningsSummary[];
}

export interface PredictionRecord {
  id: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number | null;
  settled: boolean;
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

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface AskResponse {
  answer: string;
  grounded: boolean;
  refused: boolean;
  provider: string;
}
