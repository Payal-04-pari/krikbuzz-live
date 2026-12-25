import type { BallRecord } from '../types';

function chipClass(ball: BallRecord): string {
  if (ball.isWicket) return 'ball-chip wicket';
  if (ball.runsBat === 6) return 'ball-chip six';
  if (ball.runsBat === 4) return 'ball-chip four';
  if (ball.extraType !== 'none') return 'ball-chip extra';
  return 'ball-chip';
}

export function BallFeed({ balls }: { balls: BallRecord[] }) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <div className="card">
      <div className="card-title">
        <span>Ball-by-Ball Commentary</span>
        <span className="badge badge-blue">{balls.length} deliveries</span>
      </div>

      {ordered.length === 0 ? (
        <div className="empty-state">Waiting for the first delivery…</div>
      ) : (
        <div className="feed-list" role="log" aria-label="Ball by ball feed">
          {ordered.map((ball) => (
            <article key={ball.seq} className="feed-item">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <span className="feed-over">
                  {ball.over}.{ball.isLegal ? ball.ballInOver : Math.max(0, ball.ballInOver - 1)}
                </span>
                <span className={chipClass(ball)}>{ball.eventLabel}</span>
              </div>
              <div>
                <div className="feed-meta">
                  <strong>{ball.bowler}</strong> to <strong>{ball.batsman}</strong>
                  <span style={{ color: 'var(--text-dim)' }}>
                    ({ball.battingTeam} {ball.scoreAfter}/{ball.wicketsAfter})
                  </span>
                  {ball.commentaryBy === 'gemini' && (
                    <span className="badge badge-green">Gemini AI</span>
                  )}
                </div>
                <p className="feed-commentary">
                  {ball.commentary || 'Generating ball commentary…'}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
