import { useState } from 'react';
import { AuthProvider } from './context/AuthContext';
import { Navbar, type PageRoute } from './components/Navbar';
import { HomePage } from './pages/HomePage';
import { MatchCentrePage } from './pages/MatchCentrePage';
import { AuthPage } from './pages/AuthPage';
import { AdminPage } from './pages/AdminPage';

function Shell() {
  const [route, setRoute] = useState<PageRoute>('match');
  const [matchId, setMatchId] = useState('demo');

  return (
    <div className="app-shell">
      <Navbar route={route} onNavigate={setRoute} />
      <main className="main-content">
        {route === 'home' && (
          <HomePage
            onOpenMatch={(id) => {
              setMatchId(id);
              setRoute('match');
            }}
          />
        )}
        {route === 'match' && (
          <MatchCentrePage
            matchId={matchId}
            onGoLogin={() => setRoute('auth')}
          />
        )}
        {route === 'auth' && <AuthPage onSuccess={() => setRoute('match')} />}
        {route === 'admin' && <AdminPage />}
      </main>
      <footer className="footer">
        Krikbuzz Live · Real-Time Cricket Match Centre · WebSocket Replay + Redis Pub/Sub + Grounded Gemini AI
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
