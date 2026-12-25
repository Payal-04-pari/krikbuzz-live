import { useState, type FormEvent } from 'react';
import { ApiError } from '../api';
import { useAuth } from '../context/AuthContext';

export function AuthPage({ onSuccess }: { onSuccess: () => void }) {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await signup(name, email, password);
      }
      onSuccess();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container">
      <div className="auth-wrap card">
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <button
            className={`btn ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1 }}
            onClick={() => { setMode('login'); setError(null); }}
            type="button"
          >
            Log in
          </button>
          <button
            className={`btn ${mode === 'signup' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1 }}
            onClick={() => { setMode('signup'); setError(null); }}
            type="button"
          >
            Sign up
          </button>
        </div>

        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '1.35rem', marginBottom: 4 }}>
          {mode === 'login' ? 'Welcome back, fan!' : 'Create your fan account'}
        </h1>
        <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 16 }}>
          Predict overs, join live chat, and track your leaderboard rank.
        </p>

        <form onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <div className="form-field">
              <label htmlFor="auth-name">Name</label>
              <input
                id="auth-name"
                className="input"
                placeholder="Your display name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
              />
            </div>
          )}

          <div className="form-field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              className="input"
              placeholder="fan@krikbuzz.live"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              className="input"
              placeholder="Min 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create Account'}
          </button>
        </form>

        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}

        <div className="notice notice-info" style={{ marginTop: 14 }}>
          <strong>Seeded demo accounts</strong> (after <code>db:seed</code> or memory preview):<br />
          Fan: <code>fan@krikbuzz.live</code> / <code>Fan@12345</code><br />
          Admin: <code>admin@krikbuzz.live</code> / <code>Admin@12345</code> (or your <code>SEED_ADMIN_PASSWORD</code>)
        </div>
      </div>
    </div>
  );
}
