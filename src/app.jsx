import { useEffect, useState } from 'preact/hooks';
import { loadFoods } from './foods.js';
import { Toaster } from './ui.jsx';
import { Dashboard } from './pages/Dashboard.jsx';

export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    // La copie de Ciqual sert à recalculer les aliments importés.
    loadFoods().then(() => setReady(true), (e) => setError(e.message));
  }, []);

  return (
    <>
      <main>
        {error && <p class="empty">Impossible de charger la base Ciqual : {error}</p>}
        {!ready && !error && <p class="empty">Chargement…</p>}
        {ready && <Dashboard />}
      </main>
      <Toaster />
    </>
  );
}
