import { useEffect, useState } from 'react';
import { api } from '../api';
import type { MatchInfo } from '../types';

export function HomePage({ onOpenMatch }: { onOpenMatch: (id: string) => void }) {
  const [matches, setMatches] = useState<MatchInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getMatches()
      .then((res) => setMatches(res.matches))
      .catch(() => setError('Could not reach the Krikbuzz Live API. Make sure the backend server is running.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="container">
      <section className="hero">
        <span className="badge badge-live" style={{ width: 'fit-content' }}>
          <span className="dot-pulse" aria-hidden="true" />
          Always-Live Real-Time Cricket Engine
        </span>
        <h1>
          Every ball in <span className="hero-accent">under a second.</span>
          <br />
          Never miss a delivery.
        </h1>
        <p className="hero-sub">
          Sub-second WebSocket fan-out with sequence-number replay, Redis Pub/Sub scaling,
          grounded AI commentary &amp; Q&amp;A, over-by-over predictions, and AI-moderated fan chat.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button className="btn btn-primary" onClick={() => onOpenMatch('demo')}>
            Open Live Match Centre
          </button>
        </div>
      </section>

      <section aria-label="Live matches" style={{ marginTop: 10 }}>
        <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '1.15rem', marginBottom: 12 }}>
          Live &amp; Featured Matches
        </h2>

        {loading && <div className="card empty-state">Loading live matches…</div>}
        {error && <div className="card notice notice-error">{error}</div>}

        {!loading && !error && matches.length === 0 && (
          <div className="card empty-state">No matches available yet.</div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14 }}>
          {matches.map((m) => (
            <article key={m.id} className="card" style={{ borderColor: 'rgba(56, 189, 248, 0.28)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span className="badge badge-live">
                  <span className="dot-pulse" aria-hidden="true" />
                  {m.status.toUpperCase()}
                </span>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {m.activeViewers ?? 0} watching
                </span>
              </div>
              <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '1.1rem' }}>{m.title}</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>{m.venue}</p>

              {m.live && (
                <div style={{ margin: '14px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <div>
                    <span style={{ color: 'var(--blue-bright)', fontWeight: 700 }}>{m.live.battingTeam}: </span>
                    <strong style={{ fontSize: '1.35rem', fontFamily: "'Space Grotesk', sans-serif" }}>
                      {m.live.runs}/{m.live.wickets}
                    </strong>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginLeft: 6 }}>
                      ({m.live.overs} ov)
                    </span>
                  </div>
                  <span style={{ color: 'var(--green)', fontWeight: 700, fontSize: '0.84rem' }}>
                    CRR {m.live.runRate.toFixed(2)}
                  </span>
                </div>
              )}

              <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => onOpenMatch(m.id)}>
                Enter Match Centre
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="feature-grid" aria-label="Platform capabilities">
        <div className="card">
          <div className="card-title">Replay-Safe Realtime</div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Every ball carries a monotonic sequence ID. Reconnect after losing signal and catch up in strict order.
          </p>
        </div>
        <div className="card">
          <div className="card-title">Zero-Hallucination AI</div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Gemini commentary runs asynchronously; Ask the Match answers exclusively from verified database stats.
          </p>
        </div>
        <div className="card">
          <div className="card-title">Predictions &amp; Board</div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Predict 0–5, 6–10, or 11+ before each over locks. Earn 10 for exact hits, 3 for adjacent buckets.
          </p>
        </div>
        <div className="card">
          <div className="card-title">Safe Live Chat</div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Redis sliding-window rate limit (5 msgs / 10s) and AI moderation blocking abuse before broadcast.
          </p>
        </div>
      </section>
    </div>
  );
}
