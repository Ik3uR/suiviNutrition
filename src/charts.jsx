import { useState } from 'preact/hooks';
import { addDays, fmtNum, fmtShort, parseDate } from './util.js';

// Graphiques SVG épurés : une seule couleur (--accent), cible en pointillé, valeur affichée au toucher.
const W = 340;

/** Anneau de progression. */
export function Ring({ value, target, size = 216, stroke = 14, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = value == null ? 0 : Math.min(1, value / target);
  const over = value != null && value > target * 1.1;
  return (
    <div class="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" stroke-width={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={over ? 'var(--over)' : 'var(--accent)'} stroke-width={stroke} stroke-linecap="round"
          stroke-dasharray={`${c * pct} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dasharray .4s ease' }}
        />
      </svg>
      <div class="ring-inner">{children}</div>
    </div>
  );
}

/** Barres verticales Lun → Dim avec ligne de cible. days: [{ d, value }] */
export function WeekBars({ days, target, onPick, todayStr }) {
  const H = 150;
  const top = 18;
  const base = H - 24;
  const max = Math.max(target * 1.25, ...days.map((x) => x.value || 0));
  const y = (v) => base - (v / max) * (base - top);
  const slot = W / 7;
  const bw = Math.min(26, slot - 14);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img" aria-label="Énergie par jour de la semaine">
      <line x1="0" x2={W} y1={y(target)} y2={y(target)} class="target" />
      <text x={W} y={y(target) - 6} text-anchor="end" class="t-label">CIBLE</text>
      {days.map((x, i) => {
        const cx = i * slot + slot / 2;
        const future = x.d > todayStr;
        const v = x.value;
        const h = v == null ? 0 : Math.max(3, base - y(v));
        const r = Math.min(6, bw / 2, h / 2);
        const left = cx - bw / 2;
        const tp = base - h;
        return (
          <g key={x.d} class={'wb' + (x.d === todayStr ? ' today' : '') + (future ? ' future' : '')} onClick={() => !future && onPick?.(x.d)}>
            <rect x={cx - slot / 2} y="0" width={slot} height={H} fill="transparent" />
            {v == null ? (
              <rect x={left} y={base - 3} width={bw} height="3" rx="1.5" class="wb-empty" />
            ) : (
              <path
                d={`M${left},${base} V${tp + r} Q${left},${tp} ${left + r},${tp} H${left + bw - r} Q${left + bw},${tp} ${left + bw},${tp + r} V${base} Z`}
                class={'wb-bar grow-y' + (v > target * 1.1 ? ' over' : '')}
                style={{ animationDelay: `${120 + i * 55}ms` }}
              />
            )}
            <text x={cx} y={H - 6} text-anchor="middle" class="wb-day">
              {parseDate(x.d).toLocaleDateString('fr-FR', { weekday: 'narrow' })}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Card({ title, value, unit, sub, children }) {
  return (
    <section class="chart-card">
      <div class="cc-head">
        <span class="cc-title">{title}</span>
        <span class="cc-sub">{sub}</span>
      </div>
      <div class="cc-value">
        <span class="num">{value}</span>
        {unit && <small> {unit}</small>}
      </div>
      {children}
    </section>
  );
}

/** Barres par jour (ou par semaine) avec cible facultative. points: [{ key, label, value }] */
export function BarChart({ title, points, target, unit = '', digits = 0 }) {
  const [sel, setSel] = useState(null);
  const H = 120;
  const top = 6;
  const base = H - 4;
  const vals = points.map((p) => p.value).filter((v) => v != null);
  const max = Math.max(1, ...(target ? [target * 1.15] : []), ...vals.map((v) => v * 1.08));
  const y = (v) => base - (v / max) * (base - top);
  const n = points.length;
  const slot = W / Math.max(n, 1);
  const gap = Math.min(3, slot * 0.3);
  const bw = Math.max(2, slot - gap);
  const last = [...points].reverse().find((p) => p.value != null);
  const s = sel != null ? points[sel] : last;

  return (
    <Card title={title} value={s ? fmtNum(s.value, digits) : '–'} unit={s ? unit : ''} sub={s ? s.label : 'aucune donnée'}>
      {vals.length ? (
        <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img" aria-label={title} onMouseLeave={() => setSel(null)}>
          {points.map((p, i) => {
            if (p.value == null) return null;
            const x = i * slot + gap / 2;
            const h = Math.max(2, base - y(p.value));
            const r = Math.min(4, bw / 2, h / 2);
            const tp = base - h;
            return (
              <path
                key={p.key}
                d={`M${x},${base} V${tp + r} Q${x},${tp} ${x + r},${tp} H${x + bw - r} Q${x + bw},${tp} ${x + bw},${tp + r} V${base} Z`}
                class={'bar grow-y' + (sel != null && sel !== i ? ' dim' : '')}
                style={{ animationDelay: `${Math.round((i / n) * 400)}ms` }}
              />
            );
          })}
          {target && <line x1="0" x2={W} y1={y(target)} y2={y(target)} class="target" />}
          {points.map((p, i) => (
            <rect key={'h' + p.key} x={i * slot} y="0" width={slot} height={H} fill="transparent"
              onClick={() => setSel(sel === i ? null : i)} onMouseEnter={() => setSel(i)} />
          ))}
        </svg>
      ) : (
        <p class="cc-empty">Pas encore de données.</p>
      )}
    </Card>
  );
}

/** Poids : moyenne glissante 7 jours (ligne) + pesées (points discrets). */
export function WeightChart({ days, weights }) {
  const [sel, setSel] = useState(null);
  const H = 120;
  const top = 10;
  const base = H - 10;
  const map = new Map(weights.map((w) => [w.date, w.kg]));
  const pts = days.map((d) => {
    const win = [];
    for (let k = 6; k >= 0; k--) {
      const dd = addDays(d, -k);
      if (map.has(dd)) win.push(map.get(dd));
    }
    return { d, kg: map.get(d) ?? null, avg: win.length ? win.reduce((a, b) => a + b, 0) / win.length : null };
  });
  const all = pts.flatMap((p) => [p.kg, p.avg]).filter((v) => v != null);
  const lo = all.length ? Math.min(...all) - 0.4 : 0;
  const hi = all.length ? Math.max(...all) + 0.4 : 1;
  const y = (v) => base - ((v - lo) / (hi - lo)) * (base - top);
  const x = (i) => (days.length > 1 ? 6 + (i / (days.length - 1)) * (W - 12) : W / 2);
  let path = '';
  pts.forEach((p, i) => {
    if (p.avg != null) path += `${path ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.avg).toFixed(1)} `;
  });
  const lastAvg = [...pts].reverse().find((p) => p.avg != null);
  const firstAvg = pts.find((p) => p.avg != null);
  const s = sel != null ? pts[sel] : lastAvg;
  const delta = lastAvg && firstAvg && lastAvg !== firstAvg ? lastAvg.avg - firstAvg.avg : null;
  const slot = W / Math.max(days.length, 1);
  const sub = sel != null
    ? `${fmtShort(s.d)}${s.kg != null ? ` · pesée ${fmtNum(s.kg, 1)}` : ''}`
    : delta != null
      ? `${delta > 0 ? '+' : ''}${fmtNum(Math.round(delta * 10) / 10, 1)} kg sur la période`
      : 'moyenne 7 jours';

  return (
    <Card title="Poids" value={s?.avg != null ? fmtNum(Math.round(s.avg * 10) / 10, 1) : '–'} unit={s?.avg != null ? 'kg' : ''} sub={all.length ? sub : 'aucune pesée'}>
      {all.length ? (
        <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img" aria-label="Poids, moyenne sur 7 jours" onMouseLeave={() => setSel(null)}>
          {pts.map((p, i) => p.kg != null && <circle key={p.d} cx={x(i)} cy={y(p.kg)} r="2.5" class="wdot" style={{ animationDelay: `${300 + (i / days.length) * 600}ms` }} />)}
          <path d={path} class="line draw" pathLength="1" />
          {sel != null && pts[sel].avg != null && <circle cx={x(sel)} cy={y(pts[sel].avg)} r="5" class="ldot" />}
          {days.map((d, i) => (
            <rect key={'h' + d} x={x(i) - slot / 2} y="0" width={slot} height={H} fill="transparent"
              onClick={() => setSel(sel === i ? null : i)} onMouseEnter={() => setSel(i)} />
          ))}
        </svg>
      ) : (
        <p class="cc-empty">Pas encore de pesée.</p>
      )}
    </Card>
  );
}
