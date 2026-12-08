// Cible fixe : elle ne varie jamais selon l'effort.
export const TARGETS = { kcal: 2000, p: 130, g: 225, l: 65 };

export const MEALS = [
  { id: 'pdj', label: 'Petit-déj' },
  { id: 'dej', label: 'Déjeuner' },
  { id: 'col', label: 'Collation' },
  { id: 'din', label: 'Dîner' },
];
export const mealLabel = (id) => MEALS.find((m) => m.id === id)?.label ?? id;


const z = (n) => String(n).padStart(2, '0');
export const dateStr = (d = new Date()) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
export const today = () => dateStr();
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}
/** Lundi de la semaine de la date s. */
export function weekStart(s) {
  const wd = (parseDate(s).getDay() + 6) % 7;
  return addDays(s, -wd);
}
export function fmtDay(s, opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
  if (s === today()) return "Aujourd'hui";
  if (s === addDays(today(), -1)) return 'Hier';
  const t = parseDate(s).toLocaleDateString('fr-FR', opts);
  return t.charAt(0).toUpperCase() + t.slice(1);
}
export const fmtShort = (s) => parseDate(s).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });

const KEYS = ['kcal', 'p', 'g', 'l'];

/** Valeurs pour `grams` grammes à partir des valeurs pour 100 g. Une valeur inconnue (null) reste null. */
export function macrosFor(per100, grams) {
  const out = {};
  for (const k of KEYS) out[k] = per100?.[k] == null || grams == null ? null : (per100[k] * grams) / 100;
  return out;
}

/** Somme en ignorant les valeurs inconnues ; null si aucune valeur connue. */
export function sumMacros(list) {
  const t = { kcal: null, p: null, g: null, l: null };
  for (const e of list) {
    for (const k of KEYS) if (e?.[k] != null) t[k] = (t[k] ?? 0) + e[k];
  }
  return t;
}

/** Moyenne des valeurs connues d'une liste de nombres (null ignorés). */
export function avg(xs) {
  const v = xs.filter((x) => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export const r0 = (n) => (n == null ? null : Math.round(n));
export const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
/** Nombre au format français ; « – » si la valeur est inconnue. */
export const fmtNum = (n, d = 0) =>
  n == null ? '–' : n.toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const round5 = (n) => Math.max(5, Math.round(n / 5) * 5);

/** Lit un nombre saisi au clavier (virgule acceptée). */
export function num(v) {
  if (v === '' || v == null) return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Écart à la cible : 'ok' (±10 %), 'warn' (±20 %), 'bad'. */
export function gapLevel(value, target) {
  if (value == null) return '';
  const r = Math.abs(value / target - 1);
  if (r <= 0.1) return 'ok';
  if (r <= 0.2) return 'warn';
  return 'bad';
}

export const SOURCES = {
  ciqual: { label: 'Ciqual', long: 'Ciqual 2025 (ANSES)', sure: true },
  off: { label: 'OFF', long: 'Open Food Facts', sure: true },
  etiquette: { label: 'Étiquette', long: "Valeurs de l'étiquette", sure: true },
  approche: { label: 'Approché', long: 'Équivalent Ciqual le plus proche', sure: false },
  estime: { label: 'Estimé', long: 'Estimation, à valider', sure: false },
  perso: { label: 'Étiquette', long: "Valeurs de l'étiquette", sure: true }, // saisies v1
};

/** Part (en %) des kcal venant d'une source vérifiée (Ciqual, OFF, étiquette). */
export function reliability(foods) {
  let all = 0;
  let sure = 0;
  for (const f of foods) {
    if (f.kcal == null) continue;
    all += f.kcal;
    if (SOURCES[f.source]?.sure) sure += f.kcal;
  }
  return all > 0 ? Math.round((sure / all) * 100) : null;
}

