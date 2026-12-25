import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useMatchSocket } from '../hooks/useMatchSocket';
import type {
  BallRecord,
  ChatMessage,
  FullScorecard,
  InningsSummary,
  LeaderboardEntry,
  LiveScoreSnapshot,
  MatchInfo,
  PredictionRecord,
} from '../types';
import { Scoreboard } from '../components/Scoreboard';
import { BallFeed } from '../components/BallFeed';
import { Scorecard } from '../components/Scorecard';
import { PredictionsPanel } from '../components/PredictionsPanel';
import { LeaderboardPanel } from '../components/LeaderboardPanel';
import { ChatPanel } from '../components/ChatPanel';
import { AskMatchPanel } from '../components/AskMatchPanel';
import { InningsSummaryCard } from '../components/InningsSummaryCard';

type CenterTab = 'commentary' | 'scorecard' | 'ask';

const SCORECARD_CACHE_PREFIX = 'krikbuzz_scorecard_';

interface MatchCentrePageProps {
  matchId: string;
  onGoLogin: () => void;
}

export function MatchCentrePage({ matchId, onGoLogin }: MatchCentrePageProps) {
  const { user } = useAuth();
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [live, setLive] = useState<LiveScoreSnapshot | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [scorecard, setScorecard] = useState<FullScorecard | null>(null);
  const [summaries, setSummaries] = useState<InningsSummary[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [tab, setTab] = useState<CenterTab>('commentary');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);

  const refreshScorecard = useCallback(async () => {
    try {
      const sc = await api.getScorecard(matchId);
      setScorecard(sc);
      localStorage.setItem(`${SCORECARD_CACHE_PREFIX}${matchId}`, JSON.stringify(sc));
    } catch {
      // Ignore offline refresh errors; cached scorecard stays visible
    }
  }, [matchId]);

  const refreshUserPredictions = useCallback(async () => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.getMyPredictions(matchId);
      setMyPredictions(res.predictions);
    } catch {
      // Ignore
    }
  }, [matchId, user]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      api.getMatch(matchId),
      api.getBalls(matchId, 0),
      api.getScorecard(matchId),
      api.getLeaderboard(matchId),
      api.getChat(matchId),
    ])
      .then(([matchRes, ballsRes, scRes, lbRes, chatRes]) => {
        if (!active) return;
        setMatch(matchRes.match);
        setLive(matchRes.live);
        setSummaries(matchRes.inningsSummaries);
        setBalls(ballsRes.balls);
        setScorecard(scRes);
        setLeaderboard(lbRes.leaderboard);
        setChatMessages(chatRes.messages);
        localStorage.setItem(`${SCORECARD_CACHE_PREFIX}${matchId}`, JSON.stringify(scRes));
      })
      .catch(() => {
        if (!active) return;
        // Offline fallback: show cached scorecard if available
        try {
          const cached = localStorage.getItem(`${SCORECARD_CACHE_PREFIX}${matchId}`);
          if (cached) {
            const parsed = JSON.parse(cached) as FullScorecard;
            setScorecard(parsed);
            setLive(parsed.live);
            setSummaries(parsed.inningsSummaries);
            setError('Showing offline cached scorecard — live updates paused until reconnected.');
            return;
          }
        } catch {
          // Ignore cache error
        }
        setError('Could not load match data. Ensure the backend server is running.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [matchId]);

  useEffect(() => {
    void refreshUserPredictions();
  }, [refreshUserPredictions]);

  const { status: wsStatus, lastSeq, setSeqSafe } = useMatchSocket({
    matchId,
    onBall: (ball, nextLive, replay) => {
      setLive(nextLive);
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [...prev, ball];
      });
      if (!replay && ball.isWicket && notificationsEnabled && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(`WICKET! ${ball.dismissed || ball.batsman}`, {
          body: `${ball.battingTeam} ${ball.scoreAfter}/${ball.wicketsAfter} — bowled by ${ball.bowler}`,
        });
      }
      if (!replay || tab === 'scorecard') {
        void refreshScorecard();
      }
    },
    onCommentary: (seq, commentary, commentaryBy) => {
      setBalls((prev) =>
        prev.map((b) => (b.seq === seq ? { ...b, commentary, commentaryBy } : b)),
      );
    },
    onChat: (msg) => {
      setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    },
    onLeaderboard: (lb) => {
      setLeaderboard(lb);
      void refreshUserPredictions();
    },
    onInningsSummary: (summary) => {
      setSummaries((prev) => [...prev.filter((s) => s.innings !== summary.innings), summary]);
    },
    onMatchReset: (resetMatch) => {
      setMatch(resetMatch);
      setBalls([]);
      setSummaries([]);
      setMyPredictions([]);
      void refreshScorecard();
      void api.getLeaderboard(matchId).then((r) => setLeaderboard(r.leaderboard)).catch(() => {});
    },
  });

  useEffect(() => {
    if (live?.lastSeq) {
      setSeqSafe(live.lastSeq);
    }
  }, [live?.lastSeq, setSeqSafe]);

  const toggleNotifications = async () => {
    if (!('Notification' in window)) return;
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      return;
    }
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    setNotificationsEnabled(perm === 'granted');
  };

  if (loading) {
    return (
      <div className="container">
        <div className="card empty-state" style={{ marginTop: 20 }}>
          Connecting to Krikbuzz Live Match Centre…
        </div>
      </div>
    );
  }

  if (!match || !live) {
    return (
      <div className="container">
        <div className="card notice notice-error" style={{ marginTop: 20 }}>
          {error || 'Match not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      {error && (
        <div className="notice notice-info" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      <div className="match-layout">
        {/* Primary Column: Scoreboard + Tabs + Feed / Scorecard / Ask */}
        <div className="stack">
          <Scoreboard
            match={match}
            live={live}
            wsStatus={wsStatus}
            lastSeq={lastSeq}
            notificationsEnabled={notificationsEnabled}
            onToggleNotifications={toggleNotifications}
          />

          <InningsSummaryCard summaries={summaries} />

          <div className="tabs" role="tablist" aria-label="Match centre views">
            <button
              role="tab"
              aria-selected={tab === 'commentary'}
              className={`tab-btn ${tab === 'commentary' ? 'active' : ''}`}
              onClick={() => setTab('commentary')}
            >
              Ball-by-Ball
            </button>
            <button
              role="tab"
              aria-selected={tab === 'scorecard'}
              className={`tab-btn ${tab === 'scorecard' ? 'active' : ''}`}
              onClick={() => {
                setTab('scorecard');
                void refreshScorecard();
              }}
            >
              Full Scorecard
            </button>
            <button
              role="tab"
              aria-selected={tab === 'ask'}
              className={`tab-btn ${tab === 'ask' ? 'active' : ''}`}
              onClick={() => setTab('ask')}
            >
              Ask the Match
            </button>
          </div>

          {tab === 'commentary' && <BallFeed balls={balls} />}
          {tab === 'scorecard' && <Scorecard scorecard={scorecard} />}
          {tab === 'ask' && <AskMatchPanel matchId={matchId} />}
        </div>

        {/* Engagement Column: Predictions + Leaderboard + Fan Chat */}
        <aside className="stack" aria-label="Match engagement panels">
          <PredictionsPanel
            matchId={matchId}
            oversPerInnings={match.oversPerInnings}
            live={live}
            myPredictions={myPredictions}
            onPredictionCreated={(p) => setMyPredictions((prev) => [p, ...prev])}
            onGoLogin={onGoLogin}
          />
          <LeaderboardPanel entries={leaderboard} />
          <ChatPanel matchId={matchId} messages={chatMessages} onGoLogin={onGoLogin} />
        </aside>
      </div>
    </div>
  );
}
