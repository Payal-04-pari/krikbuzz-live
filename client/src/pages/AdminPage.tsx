import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../context/AuthContext';
import type { MatchInfo } from '../types';

export function AdminPage() {
  const { user } = useAuth();
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [health, setHealth] = useState<{ status: string; pubsub?: string; store?: string; geminiConfigured?: boolean; wsClients?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const load = async () => {
    try {
      const [mRes, hRes] = await Promise.all([api.getMatch('demo'), api.health()]);
      setMatch(mRes.match);
      setHealth(hRes);
    } catch {
      setMsg({ type: 'error', text: 'Failed to load admin telemetry.' });
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (!user || user.role !== 'admin') {
    return (
      <div className="container">
        <div className="card notice notice-error" style={{ marginTop: 20 }}>
          Forbidden: Admin role required to access match controls.
        </div>
      </div>
    );
  }

  const runAction = async (action: 'step' | 'start' | 'stop' | 'reset', count = 1) => {
    setBusy(true);
    setMsg(null);
    try {
      await api.simulate('demo', action, count);
      setMsg({ type: 'success', text: `Action "${action}" executed successfully.` });
      await load();
    } catch (err) {
      setMsg({ type: 'error', text: err instanceof ApiError ? err.message : 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container">
      <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '1.5rem', marginBottom: 14 }}>
        Admin Control Dashboard
      </h1>

      <div className="admin-grid">
        <div className="card">
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Persistence Store</div>
          <div className="stat-value" style={{ textTransform: 'uppercase' }}>{health?.store || '—'}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Pub/Sub Hub</div>
          <div className="stat-value" style={{ textTransform: 'uppercase', color: 'var(--green)' }}>
            {health?.pubsub || '—'}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Connected WS Clients</div>
          <div className="stat-value">{health?.wsClients ?? 0}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Gemini AI Key</div>
          <div className="stat-value" style={{ color: health?.geminiConfigured ? 'var(--green)' : 'var(--amber)' }}>
            {health?.geminiConfigured ? 'ACTIVE' : 'FALLBACK'}
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-title">
          <span>Demo Match Simulator ({match?.id || 'demo'})</span>
          <span className={`badge ${match?.simulatorRunning ? 'badge-green' : 'badge-amber'}`}>
            {match?.simulatorRunning ? 'AUTO-RUNNING' : 'PAUSED'}
          </span>
        </div>

        <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginBottom: 14 }}>
          Last seq: <strong>#{match?.lastSeq ?? 0}</strong> · Loop: <strong>#{match?.loopCount ?? 1}</strong> · Status:{' '}
          <strong>{match?.status || '—'}</strong>
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button className="btn btn-primary" disabled={busy} onClick={() => runAction('step', 1)}>
            Simulate 1 Ball
          </button>
          <button className="btn btn-secondary" disabled={busy} onClick={() => runAction('step', 6)}>
            Simulate 1 Over (6 balls)
          </button>
          <button className="btn btn-secondary" disabled={busy} onClick={() => runAction('start')}>
            Start Auto-Simulator
          </button>
          <button className="btn btn-secondary" disabled={busy} onClick={() => runAction('stop')}>
            Pause Auto-Simulator
          </button>
          <button className="btn btn-danger" disabled={busy} onClick={() => runAction('reset')}>
            Reset Demo Match
          </button>
        </div>

        {msg && (
          <div className={`notice ${msg.type === 'error' ? 'notice-error' : 'notice-success'}`} role="status">
            {msg.text}
          </div>
        )}
      </section>
    </div>
  );
}
