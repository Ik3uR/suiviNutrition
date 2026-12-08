// Import d'une journée au format JSON (voir docs/format-journee.md).
import { db, deleteDay, latestWeight } from './db.js';
import { estimateKcal, LUTTE_FOCUS } from './effort.js';
import { getCiqual, norm, offByBarcode, search } from './foods.js';
import { macrosFor, mealLabel } from './util.js';

// ---------- 1. Lecture du texte ----------

/** Nettoie ce qu'on colle depuis Claude (bloc ```json, guillemets typographiques, espaces insécables). */
function clean(text) {
  let t = String(text || '')
    .replace(/[“”„″]/g, '"')
    .replace(/[   ]/g, ' ')
    .replace(/^﻿/, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  return t;
}

const lineOf = (t, pos) => t.slice(0, pos).split('\n').length;

/** Essaie de dire où est l'erreur, même quand le navigateur ne le précise pas (Safari). */
function explainJsonError(t, err) {
  const msg = err.message || '';
  const hints = [
    [/,\s*[}\]]/, 'virgule en trop juste avant } ou ]'],
    [/[}\]"\d]\s*\n\s*"/, 'virgule manquante en fin de ligne'],
    [/}\s*\n?\s*{/, 'virgule manquante entre deux blocs { }'],
    [/'[^']*'\s*:/, "guillemets simples ' au lieu de doubles \""],
    [/:\s*(NaN|undefined|Infinity)\b/, 'valeur non autorisée (utilise null)'],
  ];
  for (const [re, what] of hints) {
    const hit = re.exec(t);
    if (hit) return `Ligne ${lineOf(t, hit.index + 1)} : ${what}.`;
  }
  if ((t.match(/{/g) || []).length !== (t.match(/}/g) || []).length) return 'Accolades { } non équilibrées : le JSON est sans doute incomplet (copie coupée ?).';
  let m = msg.match(/line (\d+) column (\d+)/i);
  if (m) return `Ligne ${m[1]}, colonne ${m[2]} : syntaxe JSON invalide.`;
  m = msg.match(/position (\d+)/i);
  if (m) return `Ligne ${lineOf(t, +m[1])} : syntaxe JSON invalide.`;
  return `Syntaxe JSON invalide (${msg}).`;
}

// ---------- 2. Contrôle et normalisation ----------

const MOMENTS = {
  pdj: ['petit dejeuner', 'petit dej', 'petitdejeuner', 'pdj', 'matin', 'breakfast'],
  dej: ['dejeuner', 'midi', 'lunch'],
  col: ['collation', 'gouter', 'encas', 'en cas', 'snack', 'apres midi'],
  din: ['diner', 'soir', 'souper', 'dinner'],
};
const TYPE_MAP = { lutte: 'lutte', renfo: 'renfo', force: 'renfo', musculation: 'renfo', renforcement: 'renfo', course: 'course', running: 'course', footing: 'course', natation: 'natation', nage: 'natation' };
const SOURCES_IN = ['ciqual', 'off', 'etiquette', 'approche', 'estime'];

function mapMoment(v) {
  const n = norm(String(v || ''));
  for (const [id, words] of Object.entries(MOMENTS)) if (words.includes(n)) return id;
  return null;
}
function mapFocus(v) {
  if (v == null) return null;
  const n = norm(String(v)).replace(/\b(et|plus)\b/g, ' ').replace(/\s+/g, '-');
  if (/combat.*renfo|renfo.*combat/.test(n)) return 'combats-renfo';
  return LUTTE_FOCUS.find((f) => n.startsWith(norm(f.id)))?.id ?? null;
}

export function parseDay(text) {
  const errors = [];
  const t = clean(text);
  if (!t.trim()) return { errors: ['Le champ est vide : colle le JSON de ta journée.'] };
  let data;
  try {
    data = JSON.parse(t);
  } catch (e) {
    return { errors: [explainJsonError(t, e)] };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { errors: ['Le JSON doit être un objet { … } décrivant une journée.'] };

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  /** Nombre facultatif : null/absent → null ; sinon doit être un nombre dans [min, max]. */
  const optNum = (v, where, min = 0, max = Infinity) => {
    if (v == null) return null;
    if (!isNum(v)) {
      errors.push(`${where} : nombre attendu, reçu ${JSON.stringify(v)} (mets null si inconnu).`);
      return null;
    }
    if (v < min || v > max) errors.push(`${where} : ${v} hors limites (${min} à ${max === Infinity ? '∞' : max}).`);
    return v;
  };
  const arr = (v, where) => {
    if (v == null) return [];
    if (!Array.isArray(v)) {
      errors.push(`${where} : liste [ … ] attendue.`);
      return [];
    }
    return v;
  };

  if (data.version != null && ![1, 2].includes(data.version)) errors.push(`version : ${JSON.stringify(data.version)} non prise en charge (1 ou 2).`);

  const date = data.date;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T12:00:00'))) {
    errors.push(`date : format AAAA-MM-JJ attendu, reçu ${JSON.stringify(date)}.`);
  }

  const day = {
    date,
    poids_kg: optNum(data.poids_kg, 'poids_kg', 30, 250),
    pas: optNum(data.pas, 'pas', 0, 150000),
    sommeil_h: optNum(data.sommeil_h, 'sommeil_h', 0, 24),
    eau_l: optNum(data.eau_l, 'eau_l', 0, 15),
    notes: data.notes == null ? '' : String(data.notes),
    foods: [],
    sessions: [],
  };

  arr(data.repas, 'repas').forEach((r, i) => {
    const meal = mapMoment(r?.moment);
    const rw = `Repas ${i + 1}`;
    if (!meal) errors.push(`${rw} : moment ${JSON.stringify(r?.moment)} inconnu (petit-dejeuner, dejeuner, collation ou diner).`);
    arr(r?.aliments, `${rw}, aliments`).forEach((a, j) => {
      const w = `${rw} (${meal ? mealLabel(meal) : '?'}), aliment ${j + 1}${a?.nom ? ` « ${a.nom} »` : ''}`;
      if (!a || typeof a !== 'object') return errors.push(`${w} : objet { … } attendu.`);
      if (typeof a.nom !== 'string' || !a.nom.trim()) errors.push(`${w} : nom manquant.`);
      if (a.grammes == null) errors.push(`${w} : grammes manquants (obligatoire).`);
      const grams = optNum(a.grammes, `${w}, grammes`, 0.1, 5000);
      const ciqual = a.ciqual == null ? null : Number.isInteger(a.ciqual) ? a.ciqual : (errors.push(`${w}, ciqual : code entier attendu.`), null);
      const ean = a.code_barres == null ? null : String(a.code_barres).replace(/\D/g, '') || null;
      let source = a.source == null ? null : norm(String(a.source));
      if (source && !SOURCES_IN.includes(source)) {
        errors.push(`${w}, source : ${JSON.stringify(a.source)} inconnue (${SOURCES_IN.join(', ')}).`);
        source = null;
      }
      day.foods.push({
        meal,
        nom: (a.nom || '').trim(),
        grams,
        ciqual,
        ean,
        source,
        claimed: {
          kcal: optNum(a.kcal, `${w}, kcal`, 0, 10000),
          p: optNum(a.p, `${w}, p`, 0, 1000),
          g: optNum(a.g, `${w}, g`, 0, 2000),
          l: optNum(a.l, `${w}, l`, 0, 1000),
        },
      });
    });
  });

  arr(data.seances, 'seances').forEach((s, i) => {
    const w = `Séance ${i + 1}`;
    const type = TYPE_MAP[norm(String(s?.type || ''))];
    if (!type) errors.push(`${w} : type ${JSON.stringify(s?.type)} inconnu (lutte, renfo, course, natation).`);
    const focus = mapFocus(s?.focus);
    if (s?.focus != null && !focus) errors.push(`${w}, focus : ${JSON.stringify(s.focus)} inconnu (${LUTTE_FOCUS.map((f) => f.id).join(', ')}).`);
    const intensite = optNum(s?.intensite, `${w}, intensite`, 1, 4);
    day.sessions.push({
      type,
      duree_min: optNum(s?.duree_min, `${w}, duree_min`, 0, 600),
      distance_m: optNum(s?.distance_m, `${w}, distance_m`, 0, 200000),
      focus,
      intensite: intensite == null ? null : Math.round(intensite),
      ressenti: optNum(s?.ressenti, `${w}, ressenti`, 1, 5),
      nage: s?.nage == null ? null : String(s.nage),
      notes: s?.notes == null ? '' : String(s.notes),
      exercices: arr(s?.exercices, `${w}, exercices`).map((e, k) => {
        const we = `${w}, exercice ${k + 1}`;
        if (typeof e?.nom !== 'string' || !e.nom.trim()) errors.push(`${we} : nom manquant.`);
        return {
          nom: (e?.nom || '').trim(),
          series: arr(e?.series, `${we}, series`).map((x, n) => ({
            reps: optNum(x?.reps, `${we}, série ${n + 1}, reps`, 0, 1000),
            kg: optNum(x?.charge_kg, `${we}, série ${n + 1}, charge_kg`, 0, 500),
            sec: optNum(x?.duree_s, `${we}, série ${n + 1}, duree_s`, 0, 36000),
          })),
        };
      }),
    });
  });

  if (!day.foods.length && !day.sessions.length && day.poids_kg == null && day.pas == null && day.sommeil_h == null && day.eau_l == null && !day.notes) {
    errors.push('La journée est vide : aucun repas, séance, pas, poids, sommeil, eau ni note.');
  }
  return errors.length ? { errors } : { day };
}

// ---------- 3. Correspondance avec les bases (Ciqual, Open Food Facts) ----------

const per100Of = (f) => ({ kcal: f.kcal, p: f.p, g: f.g, l: f.l });

/** Applique un aliment Ciqual à une ligne et recalcule. */
export function withCiqual(item, f, source = 'ciqual') {
  const per100 = per100Of(f);
  return finalize({ ...item, foodId: 'c' + f.code, name: f.name, source, per100 });
}

function finalize(item) {
  const m = macrosFor(item.per100, item.grams);
  const out = { ...item, ...m, warn: null };
  const c = item.claimed?.kcal;
  if (c != null && m.kcal != null && ['ciqual', 'approche', 'off'].includes(item.source)) {
    if (Math.abs(m.kcal - c) > 20 && Math.abs(m.kcal - c) / Math.max(m.kcal, 1) > 0.1) {
      out.warn = `Annoncé ${Math.round(c)} kcal, l'app calcule ${Math.round(m.kcal)} kcal.`;
    }
  }
  if (out.kcal == null) out.warn = 'Aucune valeur nutritionnelle : non compté dans les totaux.';
  return out;
}

function fromClaimed(item, source, note) {
  const c = item.claimed;
  const k = 100 / item.grams;
  const per100 = { kcal: c.kcal == null ? null : c.kcal * k, p: c.p == null ? null : c.p * k, g: c.g == null ? null : c.g * k, l: c.l == null ? null : c.l * k };
  return finalize({ ...item, foodId: null, name: item.nom, source, per100, note });
}

async function resolveFood(a, used = new Set()) {
  const item = { ...a, label: a.nom, note: null, cands: null };
  // a) code Ciqual
  if (a.ciqual != null) {
    const f = getCiqual(a.ciqual);
    if (f) return withCiqual(item, f, a.source === 'approche' ? 'approche' : 'ciqual');
    item.note = `Code Ciqual ${a.ciqual} introuvable, relié par le nom.`;
  }
  // b) code-barres → Open Food Facts
  if (!item.note && a.ean) {
    try {
      const f = await Promise.race([offByBarcode(a.ean), new Promise((_, r) => setTimeout(() => r(new Error('délai')), 8000))]);
      if (f) return finalize({ ...item, foodId: 'o' + a.ean, name: f.name, source: 'off', per100: per100Of(f) });
      item.note = `Code-barres ${a.ean} absent d'Open Food Facts.`;
    } catch {
      item.note = 'Open Food Facts injoignable.';
    }
  }
  // c) valeurs de l'étiquette ou estimation fournies dans le JSON
  if (['etiquette', 'estime', 'off'].includes(a.source) && a.claimed.kcal != null) {
    return fromClaimed(item, a.source === 'etiquette' || a.source === 'off' ? 'etiquette' : 'estime', item.note);
  }
  // d) recherche par le nom dans Ciqual
  // à score proche, on préfère un aliment que tu as déjà mangé
  const cands = search(a.nom, 12)
    .map((f, i) => [f, i - (used.has('c' + f.code) ? 4 : 0)])
    .sort((x, y) => x[1] - y[1])
    .slice(0, 6)
    .map((x) => x[0]);
  if (cands.length) {
    return { ...withCiqual(item, cands[0], 'ciqual'), cands, note: item.note || 'Relié par le nom : vérifie la correspondance.' };
  }
  // e) rien trouvé : valeurs du JSON si présentes, sinon vide
  if (a.claimed.kcal != null) return fromClaimed(item, 'estime', 'Aucun aliment Ciqual correspondant : valeurs du JSON (estimées).');
  return finalize({ ...item, foodId: null, name: a.nom, source: 'estime', per100: null, note: 'Aucun aliment correspondant.' });
}

export async function resolveDay(day) {
  const used = new Set((await db.entries.toArray()).map((e) => e.foodId).filter(Boolean));
  const foods = await Promise.all(day.foods.map((a) => resolveFood(a, used)));

  const exercises = await db.exercises.toArray();
  const byName = new Map(exercises.map((e) => [norm(e.name), e]));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const newExercises = [];
  const findEx = (nom, isTime) => {
    const n = norm(nom);
    let ex = byName.get(n) || byId.get(n.replace(/ /g, '-')) || exercises.find((e) => norm(e.name).startsWith(n) || n.startsWith(norm(e.name)));
    if (!ex) {
      ex = { id: 'x-' + n.replace(/ /g, '-'), name: nom.charAt(0).toUpperCase() + nom.slice(1), kind: isTime ? 'time' : 'reps', cat: 'Perso' };
      byName.set(n, ex);
      newExercises.push(ex);
    }
    return ex;
  };

  const weight = day.poids_kg ?? (await latestWeight(day.date));
  const sessions = day.sessions.map((s) => {
    const out = {
      date: day.date,
      type: s.type,
      duration: s.duree_min,
      distance: s.distance_m == null ? null : s.type === 'course' ? s.distance_m / 1000 : s.distance_m,
      focus: s.type === 'lutte' ? s.focus ?? 'standard' : null,
      intensity: s.type === 'lutte' ? s.intensite ?? 3 : null,
      rpe: s.ressenti,
      stroke: s.nage,
      notes: s.notes,
      exercises: s.exercices.map((e) => ({
        exId: findEx(e.nom, e.series.some((x) => x.sec != null && x.reps == null)).id,
        sets: e.series,
      })),
      origin: 'import',
    };
    out.kcal = estimateKcal(out, weight);
    return out;
  });

  return { ...day, foods, sessions, newExercises, exercises: [...exercises, ...newExercises] };
}

// ---------- 4. Enregistrement (remplace toute la journée) ----------

export async function commitDay(p) {
  const now = Date.now();
  await db.transaction('rw', db.entries, db.sessions, db.weights, db.days, db.exercises, async () => {
    await deleteDay(p.date); // une seule entrée par date : l'ancienne journée est remplacée en entier
    if (p.newExercises.length) await db.exercises.bulkPut(p.newExercises);
    await db.entries.bulkAdd(
      p.foods.map((f, i) => ({
        date: p.date,
        meal: f.meal,
        foodId: f.foodId,
        name: f.name,
        label: f.label,
        source: f.source,
        per100: f.per100,
        grams: f.grams,
        kcal: f.kcal,
        p: f.p,
        g: f.g,
        l: f.l,
        origin: 'import',
        ts: now + i,
      })),
    );
    if (p.sessions.length) await db.sessions.bulkAdd(p.sessions);
    if (p.poids_kg != null) await db.weights.put({ date: p.date, kg: p.poids_kg });
    await db.days.put({ date: p.date, pas: p.pas, sommeil_h: p.sommeil_h, eau_l: p.eau_l, notes: p.notes, importedAt: now });
  });
}
