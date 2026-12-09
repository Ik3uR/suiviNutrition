import { useMemo, useState } from 'preact/hooks';
import { BarChart, WeekBars, WeightChart } from '../charts.jsx';
import { CLAUDE_INSTRUCTIONS } from '../claude.js';
import { dayContent, db, deleteDay, useLive } from '../db.js';
import { sessionSummary, TYPES } from '../effort.js';
import { CountUp, Icon, Segmented, Sheet, toast } from '../ui.jsx';
import {
  addDays, avg, fmtDay, fmtNum, fmtShort, gapLevel, MEALS, parseDate, r0, r1, reliability, SOURCES, sumMacros, TARGETS, today, weekStart,
} from '../util.js';
import { BackupCard, useBackupDue } from './Backup.jsx';
import { ImportSheet } from './ImportSheet.jsx';

// ---------------------------------------------------------------- barre du haut
function TopBar({ children, onImport, onSettings }) {
  const due = useBackupDue();
  return (
    <header class="topbar">
      <div class="tb-left">{children}</div>
      <button class="tb-icon" onClick={onSettings} aria-label="Réglages et sauvegarde">
        <Icon name="gear" size={20} />
        {due && <i class="dot" aria-label="Sauvegarde à faire" />}
      </button>
      <button class="tb-add" onClick={onImport} aria-label="Importer une journée">
        <Icon name="plus" size={22} />
      </button>
    </header>
  );
}

function Stepper({ label, onPrev, onNext, nextDisabled, onLabel }) {
  return (
    <div class="stepper-nav">
      <button class="sn-arrow" onClick={onPrev} aria-label="Précédent"><Icon name="left" size={20} /></button>
      <button class="sn-label" onClick={onLabel}>{label}</button>
      <button class="sn-arrow" onClick={onNext} disabled={nextDisabled} aria-label="Suivant"><Icon name="right" size={20} /></button>
    </div>
  );
}

export function Dashboard({ tab, setTab }) {
  const [date, setDate] = useState(today());
  const [importing, setImporting] = useState(false);
  const [settings, setSettings] = useState(false);
  const bar = { onImport: () => setImporting(true), onSettings: () => setSettings(true) };

  const openDay = (d) => {
    setDate(d);
    setTab('jour');
    window.scrollTo(0, 0);
  };

  return (
    <>
      {tab === 'jour' && <DayView date={date} setDate={setDate} bar={bar} />}
      {tab === 'semaine' && <WeekView anchor={date} onPickDay={openDay} bar={bar} />}
      {tab === 'courbes' && <ChartsView bar={bar} />}
      <ImportSheet open={importing} onClose={() => setImporting(false)} onDone={openDay} />
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
    </>
  );
}

// ---------------------------------------------------------------- JOUR
function headline(t, hasFood, date) {
  if (!hasFood) return null;
  const ongoing = date === today() && new Date().getHours() < 20;
  if (t.kcal != null && t.kcal > TARGETS.kcal * 1.1) return ['over', `${fmtNum(r0(t.kcal - TARGETS.kcal))} kcal au-dessus de la cible`];
  if (t.p != null && t.p < TARGETS.p * 0.9) return ['warn', `Il manque ${fmtNum(r0(TARGETS.p - t.p))} g de protéines`];
  if (!ongoing && t.kcal != null && t.kcal < TARGETS.kcal * 0.9) return ['warn', `${fmtNum(r0(TARGETS.kcal - t.kcal))} kcal sous la cible`];
  if (ongoing && (t.kcal || 0) < TARGETS.kcal * 0.97) return ['ok', `Encore ${fmtNum(r0(TARGETS.kcal - (t.kcal || 0)))} kcal disponibles`];
  if (ongoing) return ['ok', 'Cible atteinte'];
  return ['ok', 'Journée dans la cible'];
}

function DayView({ date, setDate, bar }) {
  const c = useLive(() => dayContent(date), [date], null);
  const [open, setOpen] = useState(null);
  if (!c) return null;
  const { entries, sessions, weight, day } = c;
  const t = sumMacros(entries);
  const has = entries.length > 0;
  const empty = !has && !sessions.length && !weight && !day;
  const msg = headline(t, has, date);
  const rel = reliability(entries);
  const left = t.kcal == null ? null : TARGETS.kcal - t.kcal;

  const remove = async () => {
    if (!confirm(`Supprimer toutes les données de cette journée (${fmtDay(date)}, ${date}) ?`)) return;
    await deleteDay(date);
    toast('Journée supprimée');
  };

  return (
    <div class="view">
      <TopBar {...bar}>
        <Stepper
          label={fmtDay(date, { weekday: 'long', day: 'numeric', month: 'short' })}
          onPrev={() => setDate(addDays(date, -1))}
          onNext={() => setDate(addDays(date, 1))}
          nextDisabled={date >= today()}
          onLabel={() => setDate(today())}
        />
      </TopBar>

      <section class="hero" key={date}>
        <div class="h-top">
          <span class="label">Énergie</span>
          <span class="label">Cible {fmtNum(TARGETS.kcal)}</span>
        </div>
        <div class="big">
          <span class="num">{has ? <CountUp value={r0(t.kcal)} replay={date} /> : '–'}</span>
          <span class="unit">kcal</span>
        </div>
        <Meter value={has ? t.kcal : 0} target={TARGETS.kcal} />
        {msg && <p class={'status ' + msg[0]}>{msg[1]}</p>}

        <div class="macros">
          <Macro label="Protéines" value={t.p} target={TARGETS.p} overOk date={date} />
          <Macro label="Glucides" value={t.g} target={TARGETS.g} date={date} />
          <Macro label="Lipides" value={t.l} target={TARGETS.l} date={date} />
        </div>
      </section>

      {empty && (
        <div class="empty-state">
          <p>Rien d'importé pour ce jour.</p>
          <button class="btn primary" onClick={bar.onImport}>Importer la journée</button>
        </div>
      )}

      {(sessions.length > 0 || weight || day?.sommeil_h != null || day?.eau_l != null) && (
        <div class="facts">
          {sessions.map((s) => (
            <div key={s.id} class="session">
              <span class="label">{TYPES[s.type]?.label ?? s.type}</span>
              <span class="s-val">{sessionSummary(s) || '—'}</span>
            </div>
          ))}
          <div class="fact-row">
          {weight && <Fact label="Poids" value={fmtNum(weight.kg, 1)} unit="kg" />}
          {day?.sommeil_h != null && <Fact label="Sommeil" value={fmtNum(day.sommeil_h, 1)} unit="h" />}
          {day?.eau_l != null && <Fact label="Eau" value={fmtNum(day.eau_l, 1)} unit="L" />}
          </div>
        </div>
      )}

      {has && (
        <div class="list">
          <span class="label list-title">Repas</span>
          {MEALS.map((m) => {
            const items = entries.filter((e) => e.meal === m.id);
            if (!items.length) return null;
            const mt = sumMacros(items);
            const isOpen = open === m.id;
            return (
              <div key={m.id} class={'meal' + (isOpen ? ' open' : '')}>
                <button class="meal-row" onClick={() => setOpen(isOpen ? null : m.id)} aria-expanded={isOpen}>
                  <span class="m-name">{m.label}</span>
                  <span class="m-kcal">{fmtNum(r0(mt.kcal))} <small>kcal</small></span>
                  <span class="chev"><Icon name="down" size={18} /></span>
                </button>
                <div class="foods-wrap"><ul class="foods">
                    {items.map((e) => (
                      <li key={e.id}>
                        <span class="fd-name">
                          {e.label || e.name}
                          {!SOURCES[e.source]?.sure && <em class="fd-est">{SOURCES[e.source]?.label?.toLowerCase() ?? 'estimé'}</em>}
                        </span>
                        <span class="fd-g">{fmtNum(e.grams)} g</span>
                        <span class="fd-k">{fmtNum(r0(e.kcal))}</span>
                      </li>
                    ))}
                  </ul></div>
              </div>
            );
          })}
        </div>
      )}

      {has && rel != null && rel < 80 && <p class="note-line">{100 - rel} % des kcal du jour sont estimées.</p>}
      {day?.notes && <p class="day-notes">{day.notes}</p>}
      {!empty && <button class="link-danger" onClick={remove}>Supprimer cette journée</button>}
    </div>
  );
}

function Meter({ value, target }) {
  // Échelle jusqu'à 125 % de la cible, repère vertical sur la cible.
  const max = target * 1.25;
  const pct = Math.min(100, ((value || 0) / max) * 100);
  const over = value > target * 1.1;
  return (
    <div class="meter">
      <i class={'fill' + (over ? ' over' : '')} style={{ width: pct + '%' }} />
      <b class="tick" style={{ left: (100 / 1.25) + '%' }} />
    </div>
  );
}

function Macro({ label, value, target, overOk, date }) {
  const pct = value == null ? 0 : Math.min(100, (value / target) * 100);
  const over = !overOk && value != null && value > target * 1.1;
  return (
    <div class="macro">
      <span class="label">{label}</span>
      <span class="mc-val"><span class="num">{value == null ? '–' : <CountUp value={r0(value)} replay={date} />}</span><small>/{target}</small></span>
      <span class="mc-track"><i class={over ? 'over' : ''} style={{ width: pct + '%' }} /></span>
    </div>
  );
}

function Fact({ label, value, unit }) {
  return (
    <div class="fact">
      <span class="label">{label}</span>
      <span class="f-val"><span class="num">{value}</span><small>{unit}</small></span>
    </div>
  );
}

// ---------------------------------------------------------------- SEMAINE
function WeekView({ anchor, onPickDay, bar }) {
  const [ws, setWs] = useState(weekStart(anchor));
  const we = addDays(ws, 6);
  const data = useLive(async () => ({
    entries: await db.entries.where('date').between(ws, we, true, true).toArray(),
    sessions: await db.sessions.where('date').between(ws, we, true, true).toArray(),
    weights: await db.weights.where('date').between(addDays(ws, -7), we, true, true).toArray(),
  }), [ws], null);

  const fmtD = (d, o) => parseDate(d).toLocaleDateString('fr-FR', o);
  const label = `${fmtD(ws, { day: 'numeric' })} – ${fmtD(we, { day: 'numeric', month: 'short' })}`;

  const top = (
    <TopBar {...bar}>
      <Stepper label={label} onPrev={() => setWs(addDays(ws, -7))} onNext={() => setWs(addDays(ws, 7))} nextDisabled={we >= today()} onLabel={() => setWs(weekStart(today()))} />
    </TopBar>
  );
  if (!data) return <div class="view">{top}</div>;

  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const rows = days.map((d) => {
    const list = data.entries.filter((e) => e.date === d);
    return { d, n: list.length, t: sumMacros(list) };
  });
  const full = rows.filter((r) => r.n && r.d !== today()); // le jour en cours n'entre pas dans les moyennes
  const kcalAvg = avg(full.map((r) => r.t.kcal));
  const pAvg = avg(full.map((r) => r.t.p));
  const inTarget = full.filter((r) => gapLevel(r.t.kcal, TARGETS.kcal) === 'ok').length;
  const wNow = avg(data.weights.filter((w) => w.date >= ws).map((w) => w.kg));
  const wPrev = avg(data.weights.filter((w) => w.date < ws).map((w) => w.kg));
  const mins = data.sessions.reduce((a, s) => a + (s.duration || 0), 0);
  const diff = kcalAvg == null ? null : Math.round((kcalAvg / TARGETS.kcal - 1) * 100);

  return (
    <div class="view">
      {top}
      <section class="hero week-hero" key={ws}>
        <span class="label">Moyenne par jour</span>
        <div class="big">
          <span class="num">{kcalAvg == null ? '–' : <CountUp value={r0(kcalAvg)} replay={ws} />}</span>
          <span class="unit">kcal</span>
        </div>
        <span class="wh-sub">
          {kcalAvg == null
            ? 'Pas encore de journée complète'
            : `${diff > 0 ? '+' : ''}${diff} % vs cible · ${inTarget}/${full.length} jour${full.length > 1 ? 's' : ''} dans la cible`}
        </span>
        <WeekBars days={rows.map((r) => ({ d: r.d, value: r.n ? r.t.kcal : null }))} target={TARGETS.kcal} todayStr={today()} onPick={onPickDay} />
        <span class="wh-hint">Pointillés : cible {fmtNum(TARGETS.kcal)} kcal. Touche un jour pour l'ouvrir.</span>
      </section>

      <div class="fact-row" key={'f' + ws}>
        <Fact label="Protéines" value={fmtNum(r0(pAvg))} unit="g/j" />
        <div class="fact">
          <span class="label">Poids</span>
          <span class="f-val"><span class="num">{fmtNum(r1(wNow), 1)}</span><small>kg</small></span>
          {wNow != null && wPrev != null && <span class="f-sub">{wNow - wPrev > 0 ? '+' : ''}{fmtNum(r1(wNow - wPrev), 1)} kg</span>}
        </div>
        <div class="fact">
          <span class="label">Effort</span>
          <span class="f-val"><span class="num">{data.sessions.length}</span><small>séance{data.sessions.length > 1 ? 's' : ''}</small></span>
          {mins > 0 && <span class="f-sub">{fmtNum(mins)} min</span>}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- COURBES
function ChartsView({ bar }) {
  const [n, setN] = useState(30);
  const end = today();
  const start = addDays(end, -(n - 1));
  const data = useLive(async () => ({
    entries: await db.entries.where('date').between(start, end, true, true).toArray(),
    weights: await db.weights.where('date').between(addDays(start, -6), end, true, true).toArray(),
    sessions: await db.sessions.where('date').between(weekStart(start), end, true, true).toArray(),
  }), [start], null);

  const s = useMemo(() => {
    if (!data) return null;
    const days = Array.from({ length: n }, (_, i) => addDays(start, i));
    const byDay = new Map();
    for (const e of data.entries) {
      if (!byDay.has(e.date)) byDay.set(e.date, []);
      byDay.get(e.date).push(e);
    }
    const tot = days.map((d) => ({ d, t: byDay.has(d) ? sumMacros(byDay.get(d)) : null }));
    const weeks = [];
    for (let w = weekStart(start); w <= end; w = addDays(w, 7)) {
      const we = addDays(w, 6);
      const mins = data.sessions.filter((x) => x.date >= w && x.date <= we).reduce((a, x) => a + (x.duration || 0), 0);
      weeks.push({ key: w, label: `semaine du ${parseDate(w).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`, value: mins || null });
    }
    return {
      days,
      kcal: tot.map(({ d, t }) => ({ key: d, label: fmtShort(d), value: t?.kcal ?? null })),
      prot: tot.map(({ d, t }) => ({ key: d, label: fmtShort(d), value: t?.p ?? null })),
      weeks,
    };
  }, [data, n, start]);

  return (
    <div class="view">
      <TopBar {...bar}>
        <Segmented small options={[{ id: 30, label: '30 jours' }, { id: 90, label: '3 mois' }]} value={n} onChange={setN} />
      </TopBar>
      {s && (
        <>
          <WeightChart days={s.days} weights={data.weights} />
          <BarChart title="Énergie" unit="kcal" points={s.kcal} target={TARGETS.kcal} />
          <BarChart title="Protéines" unit="g" points={s.prot} target={TARGETS.p} />
          <BarChart title="Effort" unit="min" points={s.weeks} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- RÉGLAGES
function SettingsSheet({ open, onClose }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CLAUDE_INSTRUCTIONS);
      toast('Consigne copiée');
    } catch {
      toast('Copie impossible');
    }
  };
  return (
    <Sheet open={open} title="Réglages" onClose={onClose} full>
      <BackupCard />
      <div class="card">
        <h3>Projet Claude « Nutrition »</h3>
        <ol class="steps small">
          <li>Dans l'app Claude, crée un projet « Nutrition ».</li>
          <li>
            Colle la consigne dans ses instructions.
            <button class="btn ghost small-btn" onClick={copy}><Icon name="paste" size={16} /> Copier la consigne</button>
          </li>
          <li>
            Ajoute la table Ciqual à ses connaissances.
            <a class="btn ghost small-btn" href={import.meta.env.BASE_URL + 'ciqual-claude.csv'} download="ciqual-claude.csv">
              <Icon name="download" size={16} /> Télécharger la table Ciqual
            </a>
          </li>
          <li>Raconte ta journée à Claude, copie le JSON, puis touche + dans l'app.</li>
        </ol>
      </div>
      <div class="card">
        <h3>Cible quotidienne (fixe)</h3>
        <p class="small">{TARGETS.kcal} kcal · {TARGETS.p} g protéines · {TARGETS.g} g glucides · {TARGETS.l} g lipides</p>
        <h3>Sources</h3>
        <p class="small">
          ANSES, Table Ciqual 2025 (CC-BY 4.0), intégrée à l'app : les totaux sont recalculés à partir des codes Ciqual.
          Open Food Facts (ODbL) pour les produits emballés. Dépense des séances : estimation indicative.
        </p>
        <h3>Stockage</h3>
        <p class="small">Tout reste dans ce téléphone. Ouvre l'app depuis l'icône de l'écran d'accueil.</p>
      </div>
    </Sheet>
  );
}
