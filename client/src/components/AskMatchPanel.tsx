import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { AskResponse } from '../types';

const SAMPLE_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who has the most wickets?',
  'How many extras so far?',
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function AskMatchPanel({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [response, setResponse] = useState<AskResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const speechCtor = (
    window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    }
  ).SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setResponse(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to answer right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  const startVoice = () => {
    if (!speechCtor) return;
    const rec = new speechCtor();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript || '';
      setQuestion(transcript);
      if (transcript) void ask(transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  return (
    <section className="card" aria-label="Ask the match AI analyst">
      <div className="card-title">
        <span>Ask the Match</span>
        <span className="badge badge-green">Grounded DB Stats</span>
      </div>

      <form onSubmit={handleSubmit} className="chat-form">
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-match-input"
          className="input"
          placeholder="e.g. Who is the top scorer?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={loading}
        />
        {speechCtor && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={startVoice}
            disabled={listening || loading}
            aria-label="Ask by voice"
            title="Voice Ask the Match"
          >
            {listening ? '…' : 'Mic'}
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={loading || !question.trim()}>
          {loading ? '…' : 'Ask'}
        </button>
      </form>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
        {SAMPLE_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setQuestion(q);
              void ask(q);
            }}
          >
            {q}
          </button>
        ))}
      </div>

      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}

      {response && (
        <div className={`notice ${response.refused ? 'notice-info' : 'notice-success'}`} role="status">
          <div style={{ fontSize: '0.72rem', opacity: 0.85, marginBottom: 3, fontWeight: 700 }}>
            {response.provider === 'gemini' ? 'Gemini AI · Verified Stats' : 'Verified Match Database'}
            {response.refused ? ' · Refused (Out of Scope)' : ''}
          </div>
          <div>{response.answer}</div>
        </div>
      )}
    </section>
  );
}
