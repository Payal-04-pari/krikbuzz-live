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

export interface CreateUserInput {
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
}

export interface CreateBallInput {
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
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: string | null;
  dismissed: string | null;
  isBoundary: boolean;
  scoreAfter: number;
  wicketsAfter: number;
  legalBalls: number;
  eventLabel: string;
  commentary?: string | null;
  commentaryBy?: string | null;
}

export interface CreatePredictionInput {
  matchId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
}

export interface CreateChatInput {
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  moderated: boolean;
}

export interface UpsertSummaryInput {
  matchId: string;
  innings: number;
  summary: string;
  highlights: string[];
  provider: string;
}

export class DuplicateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuplicateError';
  }
}

export interface AppStore {
  init(): Promise<void>;
  close(): Promise<void>;

  // Users
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(input: CreateUserInput): Promise<UserRecord>;

  // Matches
  listMatches(): Promise<MatchRecord[]>;
  getMatch(id: string): Promise<MatchRecord | null>;
  ensureMatch(match: Omit<MatchRecord, 'createdAt' | 'updatedAt'>): Promise<MatchRecord>;
  updateMatch(id: string, patch: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'lastSeq' | 'loopCount' | 'target' | 'resultText' | 'simulatorRunning'>>): Promise<MatchRecord>;
  resetMatchForNewLoop(id: string): Promise<MatchRecord>;

  // Balls
  getBalls(matchId: string, sinceSeq?: number): Promise<BallRecord[]>;
  getBallsForInnings(matchId: string, innings: number): Promise<BallRecord[]>;
  appendBall(input: CreateBallInput, matchPatch?: Partial<Pick<MatchRecord, 'status' | 'currentInnings' | 'target' | 'resultText'>>): Promise<BallRecord>;
  updateBallCommentary(matchId: string, seq: number, commentary: string, commentaryBy: string): Promise<BallRecord | null>;

  // Predictions
  createPrediction(input: CreatePredictionInput): Promise<PredictionRecord>;
  getPredictionsForMatch(matchId: string): Promise<PredictionRecord[]>;
  getPredictionsForUser(matchId: string, userId: string): Promise<PredictionRecord[]>;
  settlePrediction(id: string, actualRuns: number, actualBucket: PredictionBucket, points: number): Promise<PredictionRecord>;

  // Chat
  createChatMessage(input: CreateChatInput): Promise<ChatMessageRecord>;
  getChatMessages(matchId: string, limit?: number): Promise<ChatMessageRecord[]>;

  // Innings summaries
  upsertInningsSummary(input: UpsertSummaryInput): Promise<InningsSummaryRecord>;
  getInningsSummaries(matchId: string): Promise<InningsSummaryRecord[]>;
}
