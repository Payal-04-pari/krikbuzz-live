import type { LeaderboardEntry } from '../types';

export function LeaderboardPanel({ entries }: { entries: LeaderboardEntry[] }) {
  return (
    <section className="card" aria-label="Live leaderboard">
      <div className="card-title">
        <span>Prediction Leaderboard</span>
        <span className="badge badge-blue">Live</span>
      </div>

      {entries.length === 0 ? (
        <div className="empty-state">No predictions settled yet. Be the first on the board!</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Fan</th>
                <th className="num">Exact</th>
                <th className="num">Near</th>
                <th className="num">Pts</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.userId}>
                  <td style={{ fontWeight: 700, color: entry.rank === 1 ? 'var(--amber)' : 'var(--text-muted)' }}>
                    {entry.rank}
                  </td>
                  <td style={{ fontWeight: 600 }}>{entry.name}</td>
                  <td className="num">{entry.exact}</td>
                  <td className="num">{entry.adjacent}</td>
                  <td className="num" style={{ fontWeight: 700, color: 'var(--green)' }}>
                    {entry.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
