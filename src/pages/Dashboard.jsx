import { useMemo, useState } from 'preact/hooks';
import { BarChart, Ring, WeightChart } from '../charts.jsx';
import { CLAUDE_INSTRUCTIONS } from '../claude.js';
import { dayContent, db, deleteDay, useLive } from '../db.js';
import { sessionSummary, TYPES } from '../effort.js';
import { Bar, Empty, Icon, Segmented, Sheet, toast } from '../ui.jsx';
import {
  addDays, avg, fmtDay, fmtNum, fmtShort, gapLevel, MEALS, parseDate, r0, r1, reliability, sumMacros, TARGETS, today, weekStart,
} from '../util.js';
import { BackupCard, useBackupDue } from './Backup.jsx';
import { ImportSheet, SourceTag } from './ImportSheet.jsx';

export function Dashboard() {
  const [view, setView] = useState('jour');
  const [date, setDate] = useState(today());
  const [importing, setImporting] = useState(false);
  const [settings, setSettings] = useState(false);
  const backupDue = useBackupDue();

  const openDay = (d) => {
    setDate(d);
    setView('jour');
    window.scrollTo(0, 0);
  };

  return (
    <div class="page">
      <header class="page-head">
        <h1>Bilan</h1>
        <div class="head-actions">
          <button class="icon-btn" onClick={() => setSettings(true)} aria-label="Réglages, sauvegarde et projet Claude">
            <Icon name="gear" />
            {backupDue && <i class="dot" />}
          </button>
          <button class="btn primary small-btn import-btn" onClick={() => setImporting(true)}>
            <Icon name="plus" size={18} /> Importer
          </button>
        </div>
      </header>

      {backupDue && (
        <button class="banner warn" onClick={() => setSettings(true)}>
          Pense à sauvegarder ton historique (1 fois par semaine) → Réglages
        </button>
      )}

      <Segmented
        options={[{ id: 'jour', label: 'Jour' }, { id: 'semaine', label: 'Semaine' }, { id: 'courbes', label: 'Courbes' }]}
        value={view}
        onChange={setView}
      />

      {view === 'jour' && <DayView date={date} setDate={setDate} onImport={() => setImporting(true)} />}
      {view === 'semaine' && <WeekView anchor={date} onPickDay={openDay} />}
      {view === 'courbes' && <ChartsView />}

      <ImportSheet open={importing} onClose={() => setImporting(false)} onDone={openDay} />
      <SettingsSheet open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}

// ---------------------------------------------------------------- JOUR
function DayView({ date, setDate, onImport }) {
  const c = useLive(() => dayContent(date), [date], null);
  if (!c) return null;
  const { entries, sessions, weight, day } = c;
  const t = sumMacros(entries);
  const rel = reliability(entries);
  const isEmpty = !entries.length && !sessions.length && !weight && !day;
  const effortMin = sessions.reduce((a, s) => a + (s.duration || 0), 0);
  const effortKcal = sessions.some((s) => s.kcal != null) ? sessions.reduce((a, s) => a + (s.kcal || 0), 0) : null;

  const remove = async () => {
    if (!confirm(`Supprimer toutes les données de cette journée (${fmtDay(date)}, ${date}) ?`)) return;
    await deleteDay(date);
    toast('Journée supprimée');
  };

  return (
    <>
      <div class="date-nav">
        <button class="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Jour précédent"><Icon name="left" /></button>
        <button class="date-label" onClick={() => setDate(today())}>{fmtDay(date)}</button>
        <button class="icon-btn" onClick={() => setDate(addDays(date, 1))} disabled={date >= today()} aria-label="Jour suivant"><Icon name="right" /></button>
      </div>

      {isEmpty ? (
        <div class="card empty-card">
          <p>Aucune donnée pour ce jour.</p>
          <button class="btn primary" onClick={onImport}><Icon name="plus" size={18} /> Importer la journée</button>
        </div>
      ) : (
        <>
          {/* Énergie et macros */}
          <div class="card hero">
            <div class="hero-row">
              <Ring value={t.kcal} target={TARGETS.kcal} />
              <div class="hero-macros">
                <Bar label="Protéines" value={t.p} target={TARGETS.p} overIsBad={false} />
                <Bar label="Glucides" value={t.g} target={TARGETS.g} />
                <Bar label="Lipides" value={t.l} target={TARGETS.l} />
              </div>
            </div>
            <div class="hero-foot">
              {t.kcal != null && (
                <span class={'gap ' + gapLevel(t.kcal, TARGETS.kcal)}>
                  {t.kcal <= TARGETS.kcal ? `${fmtNum(r0(TARGETS.kcal - t.kcal))} kcal sous la cible` : `+${fmtNum(r0(t.kcal - TARGETS.kcal))} kcal au-dessus`}
                </span>
              )}
              {rel != null && <span class={'rel ' + (rel >= 90 ? 'ok' : rel >= 70 ? 'warn' : 'bad')}>{rel} % sourcé</span>}
            </div>
            {entries.length > 0 && <DayTips t={t} />}
          </div>

          {/* Activité et récupération */}
          <div class="card">
            <div class="mini-stats">
              <div><b>{fmtNum(day?.pas)}</b><span>pas</span></div>
              <div><b>{fmtNum(day?.sommeil_h, 1)}</b><span>h sommeil</span></div>
              <div><b>{fmtNum(day?.eau_l, 1)}</b><span>L d'eau</span></div>
              <div><b>{fmtNum(weight?.kg, 1)}</b><span>kg</span></div>
            </div>
            {sessions.length > 0 && (
              <div class="sessions-list">
                {sessions.map((s) => (
                  <div key={s.id} class="session-line">
                    <span class={'badge ' + s.type}>{TYPES[s.type]?.label ?? s.type}</span>
                    <span class="grow small">{sessionSummary(s) || 'durée inconnue'}</span>
                    {s.kcal != null && <span class="muted small">≈ {fmtNum(r0(s.kcal))} kcal</span>}
                  </div>
                ))}
                <p class="muted small">
                  Effort : {fmtNum(effortMin)} min{effortKcal != null && `, ≈ ${fmtNum(r0(effortKcal))} kcal`} (indicatif, la cible reste {fmtNum(TARGETS.kcal)} kcal).
                </p>
              </div>
            )}
          </div>

          {/* Repas */}
          {entries.length > 0 && (
            <div class="card">
              <h3>Repas</h3>
              {MEALS.map((m) => {
                const list = entries.filter((e) => e.meal === m.id);
                if (!list.length) return null;
                const mt = sumMacros(list);
                return (
                  <section key={m.id} class="meal-block">
                    <div class="meal-title">
                      <b>{m.label}</b>
                      <span class="muted small">{fmtNum(r0(mt.kcal))} kcal · P {fmtNum(r0(mt.p))} g</span>
                    </div>
                    {list.map((e) => (
                      <div key={e.id} class="food-line">
                        <span class="fl-name">{e.label || e.name}</span>
                        <SourceTag source={e.source} />
                        <span class="fl-g">{fmtNum(e.grams)} g</span>
                        <span class="fl-k">{fmtNum(r0(e.kcal))}</span>
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          )}

          {day?.notes && (
            <div class="card">
              <h3>Notes</h3>
              <p class="notes">{day.notes}</p>
            </div>
          )}

          <button class="btn ghost danger-text" onClick={remove}><Icon name="trash" size={18} /> Supprimer cette journée</button>
        </>
      )}
    </>
  );
}

function DayTips({ t }) {
  const tips = [];
  const ongoing = new Date().getHours() < 20;
  if (t.p != null && t.p < TARGETS.p * 0.9) tips.push(['warn', `Protéines : il manque ${fmtNum(r0(TARGETS.p - t.p))} g.`]);
  else if (t.p != null) tips.push(['ok', 'Protéines : objectif atteint.']);
  if (t.kcal != null && t.kcal > TARGETS.kcal * 1.1) tips.push(['warn', `Énergie : +${fmtNum(r0(t.kcal - TARGETS.kcal))} kcal au-dessus de la cible.`]);
  if (t.l != null && t.l > TARGETS.l * 1.15) tips.push(['warn', `Lipides : +${fmtNum(r0(t.l - TARGETS.l))} g au-dessus.`]);
  if (t.g != null && t.g > TARGETS.g * 1.15) tips.push(['warn', `Glucides : +${fmtNum(r0(t.g - TARGETS.g))} g au-dessus.`]);
  if (!ongoing && t.g != null && t.g < TARGETS.g * 0.8) tips.push(['warn', `Glucides bas : ${fmtNum(r0(t.g))} g sur ${TARGETS.g} g.`]);
  if (!tips.length) return null;
  return (
    <ul class="tips">
      {tips.map(([lvl, txt], i) => <li key={i} class={lvl}>{txt}</li>)}
    </ul>
  );
}

// ---------------------------------------------------------------- SEMAINE
function WeekView({ anchor, onPickDay }) {
  const [ws, setWs] = useState(weekStart(anchor));
  const we = addDays(ws, 6);
  const data = useLive(async () => ({
    entries: await db.entries.where('date').between(ws, we, true, true).toArray(),
    sessions: await db.sessions.where('date').between(ws, we, true, true).toArray(),
    weights: await db.weights.where('date').between(addDays(ws, -7), we, true, true).toArray(),
    days: await db.days.where('date').between(ws, we, true, true).toArray(),
  }), [ws], null);
  if (!data) return null;

  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const rows = days.map((d) => {
    const list = data.entries.filter((e) => e.date === d);
    return { d, n: list.length, t: sumMacros(list), pas: data.days.find((x) => x.date === d)?.pas ?? null };
  });
  const full = rows.filter((r) => r.n && r.d !== today()); // jour en cours exclu des moyennes
  const kcalAvg = avg(full.map((r) => r.t.kcal));
  const pAvg = avg(full.map((r) => r.t.p));
  const inTarget = full.filter((r) => gapLevel(r.t.kcal, TARGETS.kcal) === 'ok').length;
  const pOk = full.filter((r) => r.t.p != null && r.t.p >= TARGETS.p * 0.9).length;
  const pasAvg = avg(rows.map((r) => r.pas));
  const wNow = avg(data.weights.filter((w) => w.date >= ws).map((w) => w.kg));
  const wPrev = avg(data.weights.filter((w) => w.date < ws).map((w) => w.kg));
  const effMin = data.sessions.reduce((a, s) => a + (s.duration || 0), 0);
  const maxK = Math.max(TARGETS.kcal * 1.3, ...rows.map((r) => r.t.kcal || 0));
  const title = `Semaine du ${parseDate(ws).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;

  return (
    <>
      <div class="date-nav">
        <button class="icon-btn" onClick={() => setWs(addDays(ws, -7))} aria-label="Semaine précédente"><Icon name="left" /></button>
        <span class="date-label">{title}</span>
        <button class="icon-btn" onClick={() => setWs(addDays(ws, 7))} disabled={we >= today()} aria-label="Semaine suivante"><Icon name="right" /></button>
      </div>

      <div class="tiles">
        <div class="tile">
          <span class="t-label">Énergie moyenne</span>
          <b>{fmtNum(r0(kcalAvg))} <small>kcal</small></b>
          <span class={'t-sub gap ' + gapLevel(kcalAvg, TARGETS.kcal)}>
            {kcalAvg != null ? `${kcalAvg >= TARGETS.kcal ? '+' : ''}${fmtNum(r0((kcalAvg / TARGETS.kcal - 1) * 100))} % vs cible` : 'pas de jour complet'}
          </span>
        </div>
        <div class="tile">
          <span class="t-label">Protéines moyennes</span>
          <b>{fmtNum(r0(pAvg))} <small>g</small></b>
          <span class="t-sub">objectif atteint {pOk}/{full.length} j</span>
        </div>
        <div class="tile">
          <span class="t-label">Jours dans la cible</span>
          <b>{inTarget}<small> / {full.length}</small></b>
          <span class="t-sub">énergie à ±10 %</span>
        </div>
        <div class="tile">
          <span class="t-label">Pas par jour</span>
          <b>{fmtNum(r0(pasAvg))}</b>
          <span class="t-sub">moyenne</span>
        </div>
        <div class="tile">
          <span class="t-label">Effort</span>
          <b>{data.sessions.length} <small>séance{data.sessions.length > 1 ? 's' : ''}</small></b>
          <span class="t-sub">{fmtNum(effMin)} min</span>
        </div>
        <div class="tile">
          <span class="t-label">Poids moyen</span>
          <b>{fmtNum(r1(wNow), 1)} <small>kg</small></b>
          <span class="t-sub">{wNow != null && wPrev != null ? `${wNow - wPrev > 0 ? '+' : ''}${fmtNum(r1(wNow - wPrev), 1)} kg vs sem. préc.` : '—'}</span>
        </div>
      </div>

      <div class="card">
        <h3>Jour par jour</h3>
        <div class="week-rows">
          {rows.map((r) => (
            <button key={r.d} class={'week-row' + (r.d === today() ? ' today' : '')} onClick={() => onPickDay(r.d)} disabled={r.d > today()}>
              <span class="wr-day">{fmtShort(r.d)}</span>
              <span class="wr-bar">
                {r.t.kcal != null && <i class={gapLevel(r.t.kcal, TARGETS.kcal)} style={{ width: (r.t.kcal / maxK) * 100 + '%' }} />}
                <em style={{ left: (TARGETS.kcal / maxK) * 100 + '%' }} />
              </span>
              <span class="wr-k">{r.n ? fmtNum(r0(r.t.kcal)) : r.d > today() ? '' : '—'}</span>
              <span class={'wr-p ' + (r.t.p != null ? (r.t.p >= TARGETS.p * 0.9 ? 'ok' : 'warn') : '')}>{r.n ? `${fmtNum(r0(r.t.p))} g` : ''}</span>
            </button>
          ))}
        </div>
        <p class="muted small">Barre = kcal, trait = cible {fmtNum(TARGETS.kcal)}. Vert ±10 %, orange ±20 %, rouge au-delà. Colonne de droite = protéines. Touche un jour pour le détail.</p>
      </div>

      {data.sessions.length > 0 && (
        <div class="card">
          <h3>Séances de la semaine</h3>
          {[...data.sessions].sort((a, b) => a.date.localeCompare(b.date)).map((s) => (
            <div key={s.id} class="session-line">
              <span class="wr-day">{fmtShort(s.date)}</span>
              <span class={'badge ' + s.type}>{TYPES[s.type]?.label ?? s.type}</span>
              <span class="grow small">{sessionSummary(s)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- COURBES
function ChartsView() {
  const [n, setN] = useState(30);
  const end = today();
  const start = addDays(end, -(n - 1));
  const data = useLive(async () => ({
    entries: await db.entries.where('date').between(start, end, true, true).toArray(),
    weights: await db.weights.where('date').between(addDays(start, -6), end, true, true).toArray(),
    days: await db.days.where('date').between(start, end, true, true).toArray(),
    sessions: await db.sessions.where('date').between(weekStart(start), end, true, true).toArray(),
  }), [start], null);

  const series = useMemo(() => {
    if (!data) return null;
    const days = Array.from({ length: n }, (_, i) => addDays(start, i));
    const byDay = new Map();
    for (const e of data.entries) {
      if (!byDay.has(e.date)) byDay.set(e.date, []);
      byDay.get(e.date).push(e);
    }
    const tot = days.map((d) => ({ d, t: byDay.has(d) ? sumMacros(byDay.get(d)) : null }));
    const pas = new Map(data.days.map((x) => [x.date, x.pas]));
    const weeks = [];
    for (let w = weekStart(start); w <= end; w = addDays(w, 7)) {
      const we = addDays(w, 6);
      const mins = data.sessions.filter((s) => s.date >= w && s.date <= we).reduce((a, s) => a + (s.duration || 0), 0);
      weeks.push({ key: w, label: `sem. ${parseDate(w).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`, value: mins || null });
    }
    return {
      days,
      kcal: tot.map(({ d, t }) => ({ key: d, label: fmtShort(d), value: t?.kcal ?? null })),
      prot: tot.map(({ d, t }) => ({ key: d, label: fmtShort(d), value: t?.p ?? null })),
      pas: days.map((d) => ({ key: d, label: fmtShort(d), value: pas.get(d) ?? null })),
      weeks,
    };
  }, [data, n, start]);

  if (!series) return null;
  return (
    <>
      <Segmented small options={[{ id: 30, label: '30 jours' }, { id: 90, label: '3 mois' }]} value={n} onChange={setN} />
      <WeightChart days={series.days} weights={data.weights} />
      <BarChart title="Énergie" unit="kcal" points={series.kcal} target={TARGETS.kcal} xDays={series.days} />
      <BarChart title="Protéines" unit="g" points={series.prot} target={TARGETS.p} xDays={series.days} />
      <BarChart title="Pas" unit="pas" points={series.pas} xDays={series.days} />
      <BarChart title="Effort par semaine" unit="min" points={series.weeks} />
      <p class="muted small center">Pointillés = cible. Touche une barre ou un point pour voir sa valeur.</p>
    </>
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
          <li>Raconte ta journée à Claude, copie le JSON final, puis touche « Importer » ici.</li>
        </ol>
      </div>

      <div class="card">
        <h3>Cible quotidienne (fixe)</h3>
        <p class="small">{TARGETS.kcal} kcal · {TARGETS.p} g protéines · {TARGETS.g} g glucides · {TARGETS.l} g lipides</p>
        <h3>Sources</h3>
        <p class="small">
          ANSES, Table Ciqual 2025 (CC-BY 4.0), intégrée à l'app : les totaux sont recalculés à partir des codes Ciqual.
          Open Food Facts (ODbL) pour les produits emballés. Dépense des séances : estimation indicative (méthode MET).
        </p>
        <h3>Stockage</h3>
        <p class="small">Tout reste dans ce téléphone. Ouvre l'app depuis l'icône de l'écran d'accueil.</p>
      </div>
    </Sheet>
  );
}
