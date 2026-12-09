import { useEffect, useState } from 'preact/hooks';
import { loadFoods } from './foods.js';
import { Icon, Toaster } from './ui.jsx';
import { Dashboard } from './pages/Dashboard.jsx';

const TABS = [
  { id: 'jour', label: 'Jour', icon: 'today' },
  { id: 'semaine', label: 'Semaine', icon: 'week' },
  { id: 'courbes', label: 'Courbes', icon: 'chart' },
];

export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('jour');

  useEffect(() => {
    // La copie de Ciqual sert à recalculer les aliments importés.
    loadFoods().then(() => setReady(true), (e) => setError(e.message));
  }, []);

  const go = (id) => {
    setTab(id);
    window.scrollTo(0, 0);
  };

  return (
    <>
      <main>
        {error && <p class="empty">Impossible de charger la base Ciqual : {error}</p>}
        {ready && <Dashboard tab={tab} setTab={go} />}
      </main>
      <nav class="tabbar">
        {TABS.map((t) => (
          <button key={t.id} class={tab === t.id ? 'on' : ''} onClick={() => go(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <Icon name={t.icon} size={22} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <Toaster />
    </>
  );
}
