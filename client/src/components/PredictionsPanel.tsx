import { useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../context/AuthContext';
import type { LiveScoreSnapshot, PredictionBucket, PredictionRecord } from '../types';

const BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

interface PredictionsPanelProps {
  matchId: string;
  oversPerInnings: number;
  live: LiveScoreSnapshot;
  myPredictions: PredictionRecord[];
  onPredictionCreated: (pred: PredictionRecord) => void;
  onGoLogin: () => void;
}

export function PredictionsPanel({
  matchId,
  oversPerInnings,
  live,
  myPredictions,
  onPredictionCreated,
  onGoLogin,
}: PredictionsPanelProps) {
  const { user } = useAuth();
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const targetOver = live.nextPredictableOver;
  const openForPrediction = !live.matchComplete && targetOver <= oversPerInnings;
  const existingForTarget = myPredictions.find(
    (p) => p.innings === live.innings && p.over === targetOver,
  );

  const submit = async () => {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await api.submitPrediction(matchId, {
        innings: live.innings,
        over: targetOver,
        bucket: selectedBucket,
      });
      onPredictionCreated(res.prediction);
      setFeedback({ type: 'success', text: `Locked in ${selectedBucket} runs for Over ${targetOver}!` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Could not submit prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card" aria-label="Over predictions">
      <div className="card-title">
        <span>Predict Next Over</span>
        <span className="badge badge-green">10 / 3 / 0 pts</span>
      </div>

      {!user ? (
        <div className="empty-state">
          <p style={{ marginBottom: 10 }}>Log in to predict runs in upcoming overs and climb the leaderboard.</p>
          <button className="btn btn-primary btn-sm" onClick={onGoLogin}>
            Log in to Predict
          </button>
        </div>
      ) : !openForPrediction ? (
        <div className="empty-state">No more overs open for prediction in this innings.</div>
      ) : (
        <>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            How many runs in <strong style={{ color: 'var(--text)' }}>Innings {live.innings}, Over {targetOver}</strong>?
            Locks the moment the over begins.
          </p>

          {existingForTarget ? (
            <div className="notice notice-info">
              Your pick for Over {targetOver}: <strong>{existingForTarget.bucket} runs</strong>. Waiting for over to finish.
            </div>
          ) : (
            <>
              <div className="bucket-grid" role="radiogroup" aria-label="Runs bucket">
                {BUCKETS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    role="radio"
                    aria-checked={selectedBucket === b}
                    className={`bucket-btn ${selectedBucket === b ? 'selected' : ''}`}
                    onClick={() => setSelectedBucket(b)}
                  >
                    {b} runs
                  </button>
                ))}
              </div>
              <button
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={submitting}
                onClick={submit}
              >
                {submitting ? 'Submitting…' : `Lock Prediction (${selectedBucket})`}
              </button>
            </>
          )}
        </>
      )}

      {feedback && (
        <div className={`notice ${feedback.type === 'error' ? 'notice-error' : 'notice-success'}`} role="alert">
          {feedback.text}
        </div>
      )}

      {myPredictions.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-dim)', textTransform: 'uppercase', marginBottom: 6 }}>
            Your Picks
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {myPredictions.slice(0, 5).map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.8rem',
                  padding: '6px 9px',
                  borderRadius: 8,
                  background: 'var(--surface)',
                }}
              >
                <span>
                  Inn {p.innings} · Ov {p.over} — <strong>{p.bucket}</strong>
                </span>
                {p.settled ? (
                  <span className={`badge ${(p.points ?? 0) === 10 ? 'badge-green' : (p.points ?? 0) === 3 ? 'badge-amber' : 'badge-blue'}`}>
                    {p.actualRuns}r → +{p.points}
                  </span>
                ) : (
                  <span style={{ color: 'var(--text-dim)' }}>Pending</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
