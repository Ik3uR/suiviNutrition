// ---------- Chargement de la base d'aliments ----------
let ciqual = [];
const byCode = new Map();
let groups = {};
let loading = null;

export function loadFoods() {
  if (!loading) {
    loading = (async () => {
      const res = await fetch(import.meta.env.BASE_URL + 'ciqual.json');
      const d = await res.json();
      groups = d.groups;
      ciqual = d.foods.map(([code, name, grp, kcal, p, g, l, fib, suc, sel]) =>
        index({ id: 'c' + code, code, name, grp, kcal, p, g, l, fib, suc, sel, source: 'ciqual' }),
      );
      for (const f of ciqual) byCode.set(f.code, f);
    })();
  }
  return loading;
}

/** Aliment Ciqual par son code (ex. 9104 = riz blanc cuit). */
export const getCiqual = (code) => byCode.get(Number(code));
export const groupName = (grp) => groups[grp] ?? '';

// ---------- Recherche tolérante (accents, fautes, pluriels) ----------
export function norm(s) {
  return s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'au', 'aux', 'a', 'en', 'et', 'un', 'une', 'avec']);
const stem = (t) => (t.length > 3 ? t.replace(/(s|x)$/, '') : t);
const tokens = (s) => norm(s).split(' ').filter(Boolean);

// Mots qui n'aident pas à distinguer les aliments : ne pénalisent pas les noms longs.
const NOISE = new Set(['sans', 'sel', 'ajoute', 'chair', 'peau', 'aliment', 'moyen', 'precision', 'sur', 'teneur', 'eau', 'standard', 'ou', 'ex']);
const BASIC = /^0[2-5]|^09/; // légumes, féculents, viandes, poissons, laitiers, matières grasses

function index(f) {
  f.tok = tokens(f.name).map(stem);
  let w = 0;
  for (const t of f.tok) if (!NOISE.has(t) && !STOP.has(t)) w++;
  // bonus/malus de « simplicité » calculé une seule fois
  f.base = -w * 0.12;
  if (f.source === 'ciqual') {
    if (BASIC.test(f.grp)) f.base += 0.4;
    if (/^01|^11/.test(f.grp)) f.base -= 0.5; // plats composés, alimentation infantile
    if (f.tok.some((t) => t.startsWith('preemball'))) f.base -= 0.5;
    // variante générique préférée à score égal (riz blanc plutôt que basmati, aliment moyen…)
    if (f.tok.some((t) => ['blanc', 'nature', 'standard', 'moyen'].includes(t))) f.base += 0.15;
  } else f.base += 0.5;
  return f;
}

// Synonymes courants → nom utilisé par Ciqual
const ALIASES = [
  [/\bcreme fraiche\b/, 'creme mg epaisse'],
  [/^pates?\b(?! (a|brisee|sablee|feuilletee|pizza|tartiner|amande|fruit))/, 'pates seches'],
  [/\bpatates?\b|\bpdt\b/, 'pomme de terre'],
  [/^steak\b(?! de)/, 'boeuf steak'],
  [/\bblanc de poulet\b/, 'poulet filet'],
  [/\bblanc de dinde\b/, 'dinde escalope'],
];

function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      // lettres inversées (ex. « pouelt » → « poulet ») = 1 seule faute
      if (prev2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

function tokScore(q, t) {
  if (t === q) return 3;
  if (t.startsWith(q)) return 2 + (q.length / t.length) * 0.5;
  if (q.length >= 4) {
    const max = q.length >= 7 ? 2 : 1;
    if (lev(q, t, max) <= max) return 1.6;
    if (t.length > q.length && lev(q, t.slice(0, q.length), max) <= max) return 1.2;
  }
  if (q.length >= 3 && t.includes(q)) return 1;
  return 0;
}

function scoreFood(f, qt, meta) {
  let s = 0;
  for (const q of qt) {
    let best = 0;
    for (let i = 0; i < f.tok.length; i++) {
      let v = tokScore(q, f.tok[i]);
      if (v && i === 0) v += 1; // le nom commence par le mot cherché
      if (v > best) best = v;
    }
    if (!best) return 0;
    s += best;
  }
  s += f.base; // aliments simples d'abord
  if (meta) {
    if (meta.fav) s += 4;
    if (meta.uses) s += Math.min(3, Math.log2(1 + meta.uses));
  }
  return s;
}

function queryTokens(q) {
  let qt = tokens(q).map(stem);
  const useful = qt.filter((t) => !STOP.has(t));
  return useful.length ? useful : qt;
}

export function search(query, limit = 40) {
  const nq = norm(query);
  const variants = [[queryTokens(nq), 0]];
  for (const [re, rep] of ALIASES) if (re.test(nq)) variants.push([queryTokens(nq.replace(re, rep)), 0.5]);
  if (!variants[0][0].length) return [];
  const best = new Map();
  for (const list of [ciqual]) {
    for (const f of list) {
      const meta = null;
      for (const [qt, bonus] of variants) {
        const s = scoreFood(f, qt, meta);
        if (s > 0 && s + bonus > (best.get(f) ?? 0)) best.set(f, s + bonus);
      }
    }
  }
  const ranked = [...best].sort((a, b) => b[1] - a[1]).slice(0, limit).map((x) => x[0]);
  return pairCrudeCooked(ranked);
}

// Range la version cuite juste après la version crue (et inversement) : « Riz blanc, cru » puis « Riz blanc, cuit ».
const COOK_WORDS = /\b(cru|crue|crus|crues|cuit|cuite|cuits|cuites|sec|seche|secs|seches|sans sel ajoute|bouilli|bouillie|bouillis|a l eau)\b/g;
function pairCrudeCooked(list) {
  const key = (f) => norm(f.name).replace(COOK_WORDS, ' ').replace(/\s+/g, ' ').trim();
  const groups = new Map();
  for (const f of list) {
    const k = key(f);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(f);
  }
  return [...groups.values()].flat();
}

// ---------- Open Food Facts (produits emballés, par code-barres) ----------
const OFF_FIELDS = 'code,product_name,product_name_fr,brands,quantity,nutriments,serving_quantity';

function offToFood(p) {
  const n = p.nutriments || {};
  const kcal = n['energy-kcal_100g'] ?? (n['energy_100g'] != null ? n['energy_100g'] / 4.184 : null);
  if (kcal == null) return null;
  const name = [p.product_name_fr || p.product_name, p.brands?.split(',')[0]].filter(Boolean).join(' · ');
  return {
    id: 'o' + p.code,
    barcode: p.code,
    name: name || `Produit ${p.code}`,
    source: 'off',
    kcal: Math.round(kcal),
    p: n.proteins_100g ?? null,
    g: n.carbohydrates_100g ?? null,
    l: n.fat_100g ?? null,
    fib: n.fiber_100g ?? null,
    suc: n.sugars_100g ?? null,
    sel: n.salt_100g ?? null,
    portion: p.serving_quantity ? Math.round(+p.serving_quantity) || null : null,
  };
}

export async function offByBarcode(code) {
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
  if (!res.ok) return null;
  const d = await res.json();
  if (d.status !== 1 || !d.product) return null;
  return offToFood({ ...d.product, code: d.product.code || code });
}
