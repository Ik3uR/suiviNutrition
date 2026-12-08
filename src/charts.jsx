import { useState } from 'preact/hooks';
import { addDays, fmtNum, fmtShort, parseDate } from './util.js';

// Graphiques SVG légers : une seule couleur de série (--chart), cible en pointillé neutre.
const W = 340;
const H = 150;
const PAD = { l: 34, r: 8, t: 10, b: 22 };
const IW = W - PAD.l - PAD.r;
const IH = H - PAD.t - PAD.b;

const dLabel = (d) => parseDate(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/** Arrondit à une valeur « ronde » (1, 2, 2,5, 5 × 10^n). */
function nice(v) {
  if (v <= 0) return 0;
  const e = 10 ** Math.floor(Math.log10(v));
  const f = v / e;
  return (f < 1.5 ? 1 : f < 2.25 ? 2 : f < 3.5 ? 2.5 : f < 7.5 ? 5 : 10) * e;
}

function niceDomain(values, extra = [], padRatio = 0.08, zero = false) {
  const v = [...values, ...extra].filter((x) => x != null);
  if (!v.length) return [0, 1];
  let lo = zero ? 0 : Math.min(...v);
  let hi = Math.max(...v);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * padRatio;
  return [zero ? 0 : lo - pad, hi + pad];
}

/** Anneau de progression (kcal du jour vs cible). */
export function Ring({ value, target, size = 132 }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = value == null ? 0 : Math.min(1, value / target);
  const over = value != null && value > target * 1.1;
  return (
    <svg width={size} height={size} viewBox="0 0 132 132" role="img" aria-label={`${fmtNum(value)} sur ${fmtNum(target)} kcal`}>
      <circle cx="66" cy="66" r={r} fill="none" stroke="var(--line)" stroke-width="12" />
      <circle
        cx="66" cy="66" r={r} fill="none"
        stroke={over ? 'var(--bad)' : 'var(--chart)'} stroke-width="12" stroke-linecap="round"
        stroke-dasharray={`${c * pct} ${c}`} transform="rotate(-90 66 66)"
      />
      <text x="66" y="64" text-anchor="middle" class="ring-val">{fmtNum(value == null ? null : Math.round(value))}</text>
      <text x="66" y="84" text-anchor="middle" class="ring-sub">/ {fmtNum(target)} kcal</text>
    </svg>
  );
}

function Frame({ title, unit, display, legend, children, empty }) {
  return (
    <div class="card chart-card">
      <div class="chart-head">
        <h3>{title}</h3>
        <span class="chart-val">{display}</span>
      </div>
      {legend}
      {empty ? <p class="muted small chart-empty">Pas encore de données sur la période.</p> : children}
      {unit && <span class="sr-only">{unit}</span>}
    </div>
  );
}

function YAxis({ ticks, y, fmt }) {
  return ticks.map((t) => (
    <g key={t}>
      <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} class="grid" />
      <text x={PAD.l - 6} y={y(t) + 4} text-anchor="end" class="axis">{fmt(t)}</text>
    </g>
  ));
}

function XLabels({ days }) {
  if (!days.length) return null;
  return (
    <>
      <text x={PAD.l} y={H - 6} class="axis">{dLabel(days[0])}</text>
      <text x={W - PAD.r} y={H - 6} text-anchor="end" class="axis">{dLabel(days[days.length - 1])}</text>
    </>
  );
}

/**
 * Barres par jour (ou par semaine), avec ligne de cible facultative.
 * points : [{ key, label, value }]
 */
export function BarChart({ title, points, target, unit = '', digits = 0, xDays }) {
  const [sel, setSel] = useState(null);
  const vals = points.map((p) => p.value);
  const has = vals.some((v) => v != null);
  const [, hi] = niceDomain(vals, target ? [target] : [], 0.1, true);
  const y = (v) => PAD.t + IH - (v / hi) * IH;
  const n = points.length;
  const slot = IW / Math.max(n, 1);
  const gap = Math.min(2, slot * 0.25);
  const bw = Math.max(1.5, slot - gap);
  const s = sel != null ? points[sel] : null;
  const last = [...points].reverse().find((p) => p.value != null);
  const display = s
    ? `${s.label} · ${fmtNum(s.value, digits)} ${unit}`
    : last
      ? `${last.label} · ${fmtNum(last.value, digits)} ${unit}`
      : '';
  const fmtAxis = (t) => (t >= 10000 ? `${Math.round(t / 1000)}k` : fmtNum(Math.round(t)));

  return (
    <Frame title={title} display={display} empty={!has}>
      <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img" aria-label={title} onMouseLeave={() => setSel(null)}>
        <YAxis ticks={target ? [0, target] : [0, nice(hi * 0.6)]} y={y} fmt={fmtAxis} />
        {points.map((p, i) => {
          if (p.value == null) return null;
          const x = PAD.l + i * slot + gap / 2;
          const h = Math.max(1, PAD.t + IH - y(p.value));
          const r = Math.min(4, bw / 2, h);
          const top = PAD.t + IH - h;
          // barre arrondie en haut (4 px), ancrée sur la ligne de base
          const d = `M${x},${PAD.t + IH} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${PAD.t + IH} Z`;
          return <path key={p.key} d={d} class={'bar' + (sel === i ? ' sel' : '') + (sel != null && sel !== i ? ' dim' : '')} />;
        })}
        {target && (
          <line x1={PAD.l} x2={W - PAD.r} y1={y(target)} y2={y(target)} class="target" />
        )}
        <line x1={PAD.l} x2={W - PAD.r} y1={PAD.t + IH} y2={PAD.t + IH} class="base" />
        {xDays ? <XLabels days={xDays} /> : (
          <>
            <text x={PAD.l} y={H - 6} class="axis">{points[0]?.label}</text>
            <text x={W - PAD.r} y={H - 6} text-anchor="end" class="axis">{points[n - 1]?.label}</text>
          </>
        )}
        {/* zones de toucher plus larges que les barres */}
        {points.map((p, i) => (
          <rect key={'h' + p.key} x={PAD.l + i * slot} y={PAD.t} width={slot} height={IH} fill="transparent"
            onClick={() => setSel(sel === i ? null : i)} onMouseEnter={() => setSel(i)} />
        ))}
      </svg>
    </Frame>
  );
}

/** Poids : pesées (points) + moyenne glissante 7 jours (ligne). */
export function WeightChart({ days, weights }) {
  const [sel, setSel] = useState(null);
  const map = new Map(weights.map((w) => [w.date, w.kg]));
  // moyenne glissante sur 7 jours de calendrier (inclut les pesées d'avant la période)
  const pts = days.map((d) => {
    const win = [];
    for (let k = 6; k >= 0; k--) {
      const dd = addDays(d, -k);
      if (map.has(dd)) win.push(map.get(dd));
    }
    return { d, kg: map.get(d) ?? null, avg: win.length ? win.reduce((a, b) => a + b, 0) / win.length : null };
  });
  const has = pts.some((p) => p.kg != null);
  const [lo, hi] = niceDomain(pts.map((p) => p.kg), pts.map((p) => p.avg), 0.15);
  const y = (v) => PAD.t + IH - ((v - lo) / (hi - lo)) * IH;
  const x = (i) => PAD.l + (days.length > 1 ? (i / (days.length - 1)) * IW : IW / 2);
  let path = '';
  pts.forEach((p, i) => {
    if (p.avg == null) return;
    path += `${path ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.avg).toFixed(1)} `;
  });
  const s = sel != null ? pts[sel] : [...pts].reverse().find((p) => p.kg != null || p.avg != null);
  const display = s ? `${fmtShort(s.d)} · ${s.kg != null ? fmtNum(s.kg, 1) + ' kg' : 'pas de pesée'} · moy. ${fmtNum(s.avg, 1)}` : '';
  const slot = IW / Math.max(days.length, 1);

  return (
    <Frame
      title="Poids"
      display={display}
      empty={!has}
      legend={
        <div class="legend">
          <span><i class="lg-dot" /> pesée</span>
          <span><i class="lg-line" /> moyenne 7 jours</span>
        </div>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img" aria-label="Courbe du poids" onMouseLeave={() => setSel(null)}>
        <YAxis ticks={[lo + (hi - lo) * 0.15, lo + (hi - lo) * 0.85].map((t) => Math.round(t * 2) / 2)} y={y} fmt={(t) => fmtNum(t, 1)} />
        <line x1={PAD.l} x2={W - PAD.r} y1={PAD.t + IH} y2={PAD.t + IH} class="base" />
        <path d={path} class="line" />
        {pts.map((p, i) => p.kg != null && <circle key={p.d} cx={x(i)} cy={y(p.kg)} r={sel === i ? 5 : 3.5} class="dot" />)}
        {sel != null && <line x1={x(sel)} x2={x(sel)} y1={PAD.t} y2={PAD.t + IH} class="cross" />}
        <XLabels days={days} />
        {days.map((d, i) => (
          <rect key={'h' + d} x={x(i) - slot / 2} y={PAD.t} width={slot} height={IH} fill="transparent"
            onClick={() => setSel(sel === i ? null : i)} onMouseEnter={() => setSel(i)} />
        ))}
      </svg>
    </Frame>
  );
}
