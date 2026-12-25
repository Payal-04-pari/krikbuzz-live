import type {
  AskResponse,
  BallRecord,
  ChatMessage,
  FullScorecard,
  InningsSummary,
  LeaderboardEntry,
  LiveScoreSnapshot,
  MatchInfo,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from './types';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';
const TOKEN_KEY = 'krikbuzz_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data;
}

export const api = {
  health: () =>
    request<{ status: string; pubsub?: string; store?: string; geminiConfigured?: boolean; wsClients?: number }>(
      '/api/health',
    ),

  signup: (payload: { name: string; email: string; password: string }) =>
    request<{ token: string; user: PublicUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<{ user: PublicUser }>('/api/auth/me'),

  getMatches: () => request<{ matches: MatchInfo[] }>('/api/matches'),

  getMatch: (id: string) =>
    request<{ match: MatchInfo; live: LiveScoreSnapshot; inningsSummaries: InningsSummary[] }>(`/api/matches/${id}`),

  getBalls: (id: string, since = 0) =>
    request<{ balls: BallRecord[]; lastSeq: number }>(`/api/matches/${id}/balls?since=${since}`),

  getScorecard: (id: string) => request<FullScorecard>(`/api/matches/${id}/scorecard`),

  getLeaderboard: (id: string) => request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${id}/leaderboard`),

  getMyPredictions: (id: string) => request<{ predictions: PredictionRecord[] }>(`/api/matches/${id}/predictions/me`),

  submitPrediction: (id: string, payload: { innings: number; over: number; bucket: PredictionBucket }) =>
    request<{ prediction: PredictionRecord }>(`/api/matches/${id}/predictions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getChat: (id: string) => request<{ messages: ChatMessage[] }>(`/api/matches/${id}/chat`),

  sendChat: (id: string, text: string) =>
    request<{ message: ChatMessage; rateLimitRemaining?: number }>(`/api/matches/${id}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  askMatch: (id: string, question: string) =>
    request<AskResponse>(`/api/matches/${id}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  simulate: (id: string, action: 'step' | 'start' | 'stop' | 'reset', count = 1) =>
    request<{ status: string; count?: number; match?: MatchInfo; live?: LiveScoreSnapshot }>(
      `/api/admin/matches/${id}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify({ action, count }),
      },
    ),
};

export function getWsUrl(matchId: string, since: number): string {
  if (API_BASE) {
    const wsBase = API_BASE.replace(/^http/, 'ws');
    return `${wsBase}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}
