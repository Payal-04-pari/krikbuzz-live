import type { ConnectionState } from '../hooks/useMatchSocket';
import type { LiveScoreSnapshot, MatchInfo } from '../types';

interface ScoreboardProps {
  match: MatchInfo;
  live: LiveScoreSnapshot;
  wsStatus: ConnectionState;
  lastSeq: number;
  notificationsEnabled: boolean;
  onToggleNotifications: () => void;
}

function ballChipClass(label: string): string {
  if (label.startsWith('W') && label !== 'Wd') return 'ball-chip wicket';
  if (label === '6') return 'ball-chip six';
  if (label === '4') return 'ball-chip four';
  if (label.includes('wd') || label.includes('Wd') || label.includes('nb') || label.includes('Nb') || label.includes('b')) {
    return 'ball-chip extra';
  }
  return 'ball-chip';
}

export function Scoreboard({
  match,
  live,
  wsStatus,
  lastSeq,
  notificationsEnabled,
  onToggleNotifications,
}: ScoreboardProps) {
  const statusLabel =
    wsStatus === 'live'
      ? 'LIVE'
      : wsStatus === 'reconnecting'
        ? 'RECONNECTING'
        : wsStatus === 'offline'
          ? 'OFFLINE'
          : 'CONNECTING';

  return (
    <section className="scoreboard" aria-live="polite" aria-label="Live scoreboard">
      <div className="sb-top">
        <div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {match.series} · {match.venue}
          </div>
          <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '1.15rem', marginTop: 2 }}>
            {match.title}
          </h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className={`badge ${wsStatus === 'live' ? 'badge-live' : 'badge-amber'}`}>
            <span className="dot-pulse" aria-hidden="true" />
            {statusLabel}
          </span>
          <span className="badge badge-blue" title="Latest synced ball sequence number">
            #{lastSeq}
          </span>
          <button
            className="btn btn-secondary btn-sm"
            onClick={onToggleNotifications}
            aria-pressed={notificationsEnabled}
            title="Toggle browser wicket alerts"
          >
            {notificationsEnabled ? 'Alerts On' : 'Wicket Alerts'}
          </button>
        </div>
      </div>

      <div className="sb-score-row">
        <div>
          <div className="sb-team">
            {live.battingTeam} · Inn {live.innings}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', marginTop: 4 }}>
            <span className="sb-runs">
              {live.runs}/{live.wickets}
            </span>
            <span className="sb-overs">({live.overs} ov)</span>
          </div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Current RR</div>
          <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '1.4rem', fontWeight: 700, color: 'var(--green)' }}>
            {live.runRate.toFixed(2)}
          </div>
        </div>
      </div>

      <div className="sb-metrics">
        <span>
          Toss: <strong>{match.tossWinner}</strong> ({match.tossDecision})
        </span>
        {live.target !== null && (
          <>
            <span>
              Target: <strong>{live.target}</strong>
            </span>
            <span>
              Need: <strong>{live.requiredRuns}</strong> off <strong>{live.ballsRemaining}</strong>b
            </span>
            {live.requiredRunRate !== null && (
              <span>
                RRR: <strong>{live.requiredRunRate.toFixed(2)}</strong>
              </span>
            )}
          </>
        )}
        {live.resultText && (
          <span style={{ color: 'var(--green)', fontWeight: 700 }}>{live.resultText}</span>
        )}
      </div>

      <div className="sb-crease">
        <div className="crease-box">
          <div className="crease-label">Striker</div>
          <div className="crease-name">{live.striker?.name || '—'}*</div>
          <div className="crease-stat">
            {live.striker ? `${live.striker.runs} (${live.striker.balls}) · ${live.striker.fours}×4 ${live.striker.sixes}×6` : '—'}
          </div>
        </div>
        <div className="crease-box">
          <div className="crease-label">Non-Striker</div>
          <div className="crease-name">{live.nonStriker?.name || '—'}</div>
          <div className="crease-stat">
            {live.nonStriker ? `${live.nonStriker.runs} (${live.nonStriker.balls}) · ${live.nonStriker.fours}×4 ${live.nonStriker.sixes}×6` : '—'}
          </div>
        </div>
        <div className="crease-box">
          <div className="crease-label">Bowler</div>
          <div className="crease-name">{live.bowler?.name || '—'}</div>
          <div className="crease-stat" style={{ color: 'var(--blue-bright)' }}>
            {live.bowler ? `${live.bowler.wickets}/${live.bowler.runs} (${live.bowler.overs}) · Econ ${live.bowler.economy}` : '—'}
          </div>
        </div>
      </div>

      <div className="this-over" aria-label="Current over deliveries">
        <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600, marginRight: 4 }}>
          Over {live.currentOverNumber}:
        </span>
        {live.currentOverBalls.length === 0 ? (
          <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)' }}>Waiting for first ball…</span>
        ) : (
          live.currentOverBalls.map((ev, idx) => (
            <span key={`${live.currentOverNumber}-${idx}`} className={ballChipClass(ev)}>
              {ev}
            </span>
          ))
        )}
      </div>

      <div style={{ marginTop: 14 }}>
        <div className="winprob-labels">
          <span style={{ color: 'var(--blue-bright)' }}>
            {live.winProbability.teamAShort} {live.winProbability.teamAProb}%
          </span>
          <span style={{ color: 'var(--text-dim)', fontWeight: 500, fontSize: '0.74rem' }}>
            Win Prob · {live.winProbability.basis}
          </span>
          <span style={{ color: 'var(--green)' }}>
            {live.winProbability.teamBProb}% {live.winProbability.teamBShort}
          </span>
        </div>
        <div
          className="winprob-track"
          role="img"
          aria-label={`${live.winProbability.teamA} win probability ${live.winProbability.teamAProb} percent, ${live.winProbability.teamB} ${live.winProbability.teamBProb} percent`}
        >
          <div className="winprob-a" style={{ width: `${live.winProbability.teamAProb}%` }} />
          <div className="winprob-b" style={{ width: `${live.winProbability.teamBProb}%` }} />
        </div>
      </div>
    </section>
  );
}
