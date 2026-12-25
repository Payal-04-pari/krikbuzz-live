import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../context/AuthContext';
import type { ChatMessage } from '../types';

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  onGoLogin: () => void;
}

export function ChatPanel({ matchId, messages, onGoLogin }: ChatPanelProps) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setError(null);
    setSending(true);
    try {
      await api.sendChat(matchId, trimmed);
      setText('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card" aria-label="Live fan chat">
      <div className="card-title">
        <span>Fan Chat</span>
        <span className="badge badge-blue">5 / 10s · AI Mod</span>
      </div>

      <div className="chat-list" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="empty-state">Start the match banter — keep it respectful!</div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="chat-msg">
              <div className="chat-head">
                <strong style={{ color: m.userRole === 'admin' ? 'var(--amber)' : 'var(--blue-bright)' }}>
                  {m.userName}
                  {m.userRole === 'admin' ? ' (Admin)' : ''}
                </strong>
                <span style={{ color: 'var(--text-dim)' }}>
                  {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <div>{m.text}</div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {user ? (
        <form onSubmit={handleSubmit} className="chat-form">
          <label htmlFor="fan-chat-input" className="sr-only">
            Chat message
          </label>
          <input
            id="fan-chat-input"
            className="input"
            placeholder="Share your reaction…"
            maxLength={280}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={sending}
          />
          <button type="submit" className="btn btn-primary" disabled={sending || !text.trim()}>
            {sending ? '…' : 'Send'}
          </button>
        </form>
      ) : (
        <button className="btn btn-secondary" style={{ width: '100%' }} onClick={onGoLogin}>
          Log in to join fan chat
        </button>
      )}

      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
    </section>
  );
}
