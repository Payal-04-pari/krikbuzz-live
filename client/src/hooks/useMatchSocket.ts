import { useEffect, useRef, useState } from 'react';
import { getWsUrl } from '../api';
import type {
  BallRecord,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  LiveScoreSnapshot,
  MatchInfo,
} from '../types';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface UseMatchSocketOptions {
  matchId: string;
  onBall: (ball: BallRecord, score: LiveScoreSnapshot, replay: boolean) => void;
  onCommentary: (seq: number, commentary: string, commentaryBy: string) => void;
  onChat: (message: ChatMessage) => void;
  onLeaderboard: (
    leaderboard: LeaderboardEntry[],
    settledOver?: { innings: number; over: number; actualRuns: number; actualBucket: string },
  ) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onMatchReset: (match: MatchInfo) => void;
}

export function useMatchSocket(options: UseMatchSocketOptions) {
  const { matchId } = options;
  const [status, setStatus] = useState<ConnectionState>('connecting');
  const [lastSeq, setLastSeq] = useState(0);
  const lastSeqRef = useRef(0);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const setSeqSafe = (next: number) => {
    if (next > lastSeqRef.current) {
      lastSeqRef.current = next;
      setLastSeq(next);
    }
  };

  const resetSeq = () => {
    lastSeqRef.current = 0;
    setLastSeq(0);
  };

  useEffect(() => {
    let closedByEffect = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByEffect) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      const url = getWsUrl(matchId, lastSeqRef.current);
      ws = new WebSocket(url);

      ws.onopen = () => {
        attempt = 0;
        setStatus('live');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            seq?: number;
            ball?: BallRecord;
            score?: LiveScoreSnapshot;
            replay?: boolean;
            commentary?: string;
            commentaryBy?: string;
            message?: ChatMessage;
            leaderboard?: LeaderboardEntry[];
            settledOver?: { innings: number; over: number; actualRuns: number; actualBucket: string };
            summary?: InningsSummary;
            match?: MatchInfo;
            lastSeq?: number;
          };

          switch (msg.type) {
            case 'ball':
              if (msg.ball && msg.score && typeof msg.seq === 'number') {
                if (msg.seq <= lastSeqRef.current) return; // client-side dedup
                lastSeqRef.current = msg.seq;
                setLastSeq(msg.seq);
                callbacksRef.current.onBall(msg.ball, msg.score, Boolean(msg.replay));
              }
              break;
            case 'commentary':
              if (typeof msg.seq === 'number' && msg.commentary) {
                callbacksRef.current.onCommentary(msg.seq, msg.commentary, msg.commentaryBy || 'facts');
              }
              break;
            case 'chat':
              if (msg.message) {
                callbacksRef.current.onChat(msg.message);
              }
              break;
            case 'leaderboard':
              if (msg.leaderboard) {
                callbacksRef.current.onLeaderboard(msg.leaderboard, msg.settledOver);
              }
              break;
            case 'innings_summary':
              if (msg.summary) {
                callbacksRef.current.onInningsSummary(msg.summary);
              }
              break;
            case 'match_reset':
              lastSeqRef.current = 0;
              setLastSeq(0);
              if (msg.match) {
                callbacksRef.current.onMatchReset(msg.match);
              }
              break;
            case 'sync_complete':
              if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
                lastSeqRef.current = msg.lastSeq;
                setLastSeq(msg.lastSeq);
              }
              setStatus('live');
              break;
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (closedByEffect) return;
        setStatus(navigator.onLine ? 'reconnecting' : 'offline');
        attempt += 1;
        const delay = Math.min(5000, 400 * Math.pow(1.6, attempt));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleOnline = () => {
      if (!closedByEffect && (!ws || ws.readyState === WebSocket.CLOSED)) {
        attempt = 0;
        connect();
      }
    };
    const handleOffline = () => setStatus('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      closedByEffect = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchId]);

  return { status, lastSeq, setSeqSafe, resetSeq };
}
