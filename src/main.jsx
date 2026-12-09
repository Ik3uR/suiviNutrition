import { render } from 'preact';
import { App } from './app.jsx';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './styles.css';

// Demande à iOS de ne jamais effacer les données de l'app.
navigator.storage?.persist?.().catch(() => {});

// Safari ignore parfois user-scalable=no : on bloque aussi le geste de pincement.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
}

render(<App />, document.getElementById('app'));
