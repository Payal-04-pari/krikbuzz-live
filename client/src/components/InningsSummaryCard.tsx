import type { InningsSummary } from '../types';

export function InningsSummaryCard({ summaries }: { summaries: InningsSummary[] }) {
  if (summaries.length === 0) return null;

  return (
    <div className="stack">
      {summaries.map((s) => (
        <section key={s.innings} className="card" style={{ borderColor: 'rgba(16, 185, 129, 0.35)' }}>
          <div className="card-title">
            <span>Innings {s.innings} Highlights</span>
            <span className="badge badge-green">{s.provider === 'gemini' ? 'Gemini AI' : 'Match Stats'}</span>
          </div>
          <p style={{ fontSize: '0.88rem', marginBottom: 10 }}>{s.summary}</p>
          <ul style={{ paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            {s.highlights.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
