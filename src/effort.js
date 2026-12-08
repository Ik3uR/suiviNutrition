import { fmtNum } from './util.js';

export const TYPES = {
  lutte: { label: 'Lutte' },
  renfo: { label: 'Renfo' },
  course: { label: 'Course' },
  natation: { label: 'Natation' },
};

// Lutte : type de séance (déroulé) et intensité.
export const LUTTE_FOCUS = [
  { id: 'standard', label: 'Standard' },
  { id: 'combats', label: 'Combats' },
  { id: 'combats-renfo', label: 'Combats + renfo' },
  { id: 'renfo', label: 'Renfo' },
  { id: 'technique', label: 'Technique' },
];
export const LUTTE_INTENSITY = [
  { id: 1, label: 'Légère', met: 4.5 },
  { id: 2, label: 'Modérée', met: 6 },
  { id: 3, label: 'Intense', met: 7.5 },
  { id: 4, label: 'Très intense', met: 9 },
];

/**
 * Dépense estimée, À TITRE INDICATIF (la cible calorique ne change pas).
 * Méthode MET (Compendium of Physical Activities) : kcal ≈ MET × poids (kg) × durée (h).
 * Course : ≈ 1 kcal par kg et par km quand la distance est connue.
 * Renvoie null si la durée (ou la distance pour la course) est inconnue.
 */
export function estimateKcal(s, weightKg) {
  const kg = weightKg || 70;
  const h = s.duration != null ? s.duration / 60 : null;
  if (s.type === 'course') {
    if (s.distance) return kg * s.distance;
    return h != null ? 9 * kg * h : null;
  }
  if (h == null) return null;
  if (s.type === 'natation') {
    const met = s.rpe != null && s.rpe <= 2 ? 5.8 : s.rpe >= 4 ? 9.8 : 7;
    return met * kg * h;
  }
  if (s.type === 'lutte') {
    const met = LUTTE_INTENSITY.find((x) => x.id === s.intensity)?.met ?? 7.5;
    return met * kg * h;
  }
  const met = s.rpe >= 4 ? 5 : 3.5; // renforcement musculaire
  return met * kg * h;
}

const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

export function sessionSummary(s) {
  const dur = s.duration != null && `${s.duration} min`;
  if (s.type === 'course') {
    const pace = s.distance && s.duration ? s.duration / s.distance : null;
    return [
      dur,
      s.distance != null && `${fmtNum(s.distance, 2)} km`,
      pace && `${Math.floor(pace)}'${String(Math.round((pace % 1) * 60)).padStart(2, '0')}"/km`,
    ].filter(Boolean).join(' · ');
  }
  if (s.type === 'natation') {
    return [dur, s.distance != null && `${fmtNum(s.distance)} m`, s.stroke].filter(Boolean).join(' · ');
  }
  if (s.type === 'lutte') {
    return [
      dur,
      LUTTE_FOCUS.find((x) => x.id === s.focus)?.label,
      LUTTE_INTENSITY.find((x) => x.id === s.intensity)?.label.toLowerCase(),
    ].filter(Boolean).join(' · ');
  }
  const ex = s.exercises || [];
  const sets = ex.reduce((a, e) => a + e.sets.length, 0);
  return [dur, ex.length && plural(ex.length, 'exercice'), sets && plural(sets, 'série')].filter(Boolean).join(' · ');
}
