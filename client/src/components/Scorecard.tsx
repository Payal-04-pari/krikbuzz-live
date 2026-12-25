import type { FullScorecard } from '../types';

export function Scorecard({ scorecard }: { scorecard: FullScorecard | null }) {
  if (!scorecard || scorecard.innings.length === 0) {
    return (
      <div className="card">
        <div className="empty-state">Scorecard will populate as deliveries are bowled.</div>
      </div>
    );
  }

  return (
    <div className="stack">
      {scorecard.innings.map((inn) => (
        <section key={inn.innings} className="card" aria-label={`${inn.battingTeam} innings scorecard`}>
          <div className="card-title">
            <span>
              Innings {inn.innings}: {inn.battingTeam}
            </span>
            <span style={{ color: 'var(--green)' }}>
              {inn.runs}/{inn.wickets} ({inn.overs} ov · RR {inn.runRate.toFixed(2)})
            </span>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Batter</th>
                  <th className="num">R</th>
                  <th className="num">B</th>
                  <th className="num">4s</th>
                  <th className="num">6s</th>
                  <th className="num">SR</th>
                </tr>
              </thead>
              <tbody>
                {inn.batting.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ color: 'var(--text-dim)' }}>No batting data yet</td>
                  </tr>
                ) : (
                  inn.batting.map((b) => (
                    <tr key={b.name}>
                      <td>
                        <div style={{ fontWeight: b.isBatting ? 700 : 500 }}>
                          {b.name}
                          {b.isOnStrike ? '*' : ''}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: b.isOut ? 'var(--text-dim)' : 'var(--green)' }}>
                          {b.dismissal}
                        </div>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>{b.runs}</td>
                      <td className="num">{b.balls}</td>
                      <td className="num">{b.fours}</td>
                      <td className="num">{b.sixes}</td>
                      <td className="num">{b.strikeRate.toFixed(1)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div style={{ margin: '10px 0 14px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Extras: <strong style={{ color: 'var(--text)' }}>{inn.extras.total}</strong> (wd {inn.extras.wides}, nb{' '}
            {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Bowler</th>
                  <th className="num">O</th>
                  <th className="num">M</th>
                  <th className="num">R</th>
                  <th className="num">W</th>
                  <th className="num">Econ</th>
                </tr>
              </thead>
              <tbody>
                {inn.bowling.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ color: 'var(--text-dim)' }}>No bowling data yet</td>
                  </tr>
                ) : (
                  inn.bowling.map((bw) => (
                    <tr key={bw.name}>
                      <td style={{ fontWeight: 500 }}>{bw.name}</td>
                      <td className="num">{bw.overs}</td>
                      <td className="num">{bw.maidens}</td>
                      <td className="num">{bw.runs}</td>
                      <td className="num" style={{ fontWeight: 700, color: 'var(--blue-bright)' }}>{bw.wickets}</td>
                      <td className="num">{bw.economy.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {inn.fallOfWickets.length > 0 && (
            <div style={{ marginTop: 12, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              <strong style={{ color: 'var(--text)' }}>Fall of Wickets: </strong>
              {inn.fallOfWickets.map((fow) => `${fow.wicketNumber}-${fow.score} (${fow.batsman}, ${fow.overs})`).join(' · ')}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
