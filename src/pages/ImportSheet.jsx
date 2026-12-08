import { useState } from 'preact/hooks';
import { dayContent } from '../db.js';
import { sessionSummary, TYPES } from '../effort.js';
import { commitDay, parseDay, resolveDay, withCiqual } from '../importDay.js';
import { Icon, Sheet, toast } from '../ui.jsx';
import { fmtDay, fmtNum, MEALS, r0, reliability, SOURCES, sumMacros, TARGETS } from '../util.js';

export function ImportSheet({ open, onClose, onDone }) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState(null);
  const [preview, setPreview] = useState(null);
  const [existing, setExisting] = useState(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setErrors(null);
    setPreview(null);
    setExisting(null);
  };
  const close = () => {
    reset();
    setText('');
    onClose();
  };

  const check = async (t = text) => {
    reset();
    const { errors: errs, day } = parseDay(t);
    if (errs) return setErrors(errs);
    setBusy(true);
    try {
      const p = await resolveDay(day);
      const ex = await dayContent(p.date);
      const n = ex.entries.length + ex.sessions.length + (ex.weight ? 1 : 0) + (ex.day ? 1 : 0);
      setExisting(n ? ex : null);
      setPreview(p);
    } catch (e) {
      setErrors([`Erreur pendant l'analyse : ${e.message}`]);
    } finally {
      setBusy(false);
    }
  };

  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      setText(t);
      check(t);
    } catch {
      toast('Colle le JSON dans le champ (appui long → Coller)');
    }
  };

  const confirmImport = async () => {
    if (existing && !confirm(`Remplacer toute la journée (${fmtDay(preview.date)}, ${preview.date}) ?\nLes données actuelles de cette date seront effacées.`)) return;
    setBusy(true);
    try {
      await commitDay(preview);
      toast(existing ? 'Journée remplacée' : 'Journée importée');
      const d = preview.date;
      close();
      onDone?.(d);
    } catch (e) {
      toast('Import impossible : ' + e.message);
    } finally {
      setBusy(false);
    }
  };

  const changeFood = (i, code) => {
    const f = preview.foods[i];
    const c = f.cands.find((x) => String(x.code) === code);
    const foods = preview.foods.map((x, n) => (n === i ? { ...withCiqual(f, c, 'ciqual'), cands: f.cands, note: 'Correspondance choisie à la main.' } : x));
    setPreview({ ...preview, foods });
  };

  return (
    <Sheet open={open} title="Importer une journée" onClose={close} full>
      {!preview && (
        <>
          <button class="btn primary block" onClick={paste} disabled={busy}>
            <Icon name="paste" size={18} /> Coller le JSON
          </button>
          <textarea
            class="text-area mono"
            rows={9}
            placeholder={'ou colle ici le JSON de la journée\n{\n  "version": 2,\n  "date": "2026-12-08",\n  …\n}'}
            value={text}
            autocapitalize="off"
            autocorrect="off"
            autocomplete="off"
            spellcheck={false}
            onInput={(e) => {
              setText(e.currentTarget.value);
              setErrors(null);
            }}
          />
          {text.trim() && !busy && <button class="btn block" onClick={() => check()}>Vérifier</button>}
          {busy && <p class="center muted">Analyse en cours…</p>}
          {errors && (
            <div class="errors" role="alert">
              <b>Le JSON ne peut pas être importé :</b>
              <ul>{errors.slice(0, 12).map((e, i) => <li key={i}>{e}</li>)}</ul>
              {errors.length > 12 && <p class="small">… et {errors.length - 12} autre(s) erreur(s).</p>}
              <p class="small">Rien n'a été enregistré. Corrige le JSON (ou demande à Claude de le régénérer) puis réessaie.</p>
            </div>
          )}
          <p class="muted small">Format décrit dans Réglages → Projet Claude. Les totaux sont recalculés par l'app à partir des aliments.</p>
        </>
      )}

      {preview && <Preview p={preview} existing={existing} onChangeFood={changeFood} />}

      {preview && (
        <div class="sticky-actions">
          <button class="btn" onClick={reset}>Modifier</button>
          <button class={'btn grow ' + (existing ? 'danger-fill' : 'primary')} onClick={confirmImport} disabled={busy}>
            {existing ? 'Remplacer la journée' : 'Importer la journée'}
          </button>
        </div>
      )}
    </Sheet>
  );
}

function Preview({ p, existing, onChangeFood }) {
  const t = sumMacros(p.foods);
  const rel = reliability(p.foods);
  const warns = p.foods.filter((f) => f.warn || f.cands).length;
  return (
    <div class="preview">
      <h3 class="preview-date">{fmtDay(p.date)} <span class="muted">({p.date})</span></h3>
      {existing && (
        <div class="banner warn">
          Cette date contient déjà {existing.entries.length} aliment(s), {existing.sessions.length} séance(s)
          {existing.weight ? ', une pesée' : ''}. Importer <b>remplacera toute la journée</b>.
        </div>
      )}

      <div class="card">
        <div class="totals">
          {[['kcal', 'kcal', ''], ['p', 'Protéines', 'g'], ['g', 'Glucides', 'g'], ['l', 'Lipides', 'g']].map(([k, label, u]) => (
            <div key={k}>
              <b>{fmtNum(r0(t[k]))}{u && <small> {u}</small>}</b>
              <span>{label} · cible {TARGETS[k]}</span>
            </div>
          ))}
        </div>
        {rel != null && <p class="small muted">Fiabilité : {rel} % des kcal viennent de Ciqual, Open Food Facts ou d'une étiquette.</p>}
        {warns > 0 && <p class="small warn-text">{warns} ligne(s) à vérifier ci-dessous.</p>}
      </div>

      {MEALS.map((m) => {
        const list = p.foods.map((f, i) => [f, i]).filter(([f]) => f.meal === m.id);
        if (!list.length) return null;
        return (
          <section key={m.id} class="card">
            <h3>{m.label} <span class="muted small">· {fmtNum(r0(sumMacros(list.map(([f]) => f)).kcal))} kcal</span></h3>
            {list.map(([f, i]) => (
              <div key={i} class={'pv-food' + (f.warn || f.cands ? ' attention' : '')}>
                <div class="pv-line">
                  <span class="pv-name">{f.label}</span>
                  <span class="pv-num">{fmtNum(f.grams)} g · <b>{fmtNum(r0(f.kcal))}</b> kcal</span>
                </div>
                <div class="pv-sub">
                  <SourceTag source={f.source} />
                  {f.cands ? (
                    <select value={f.foodId?.slice(1)} onChange={(e) => onChangeFood(i, e.currentTarget.value)}>
                      {f.cands.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.kcal} kcal/100 g)</option>)}
                    </select>
                  ) : (
                    f.name !== f.label && <span class="muted">{f.name}</span>
                  )}
                </div>
                <div class="pv-sub muted">P {fmtNum(r0(f.p))} · G {fmtNum(r0(f.g))} · L {fmtNum(r0(f.l))}</div>
                {f.note && <p class="pv-note">{f.note}</p>}
                {f.warn && <p class="pv-note warn-text">{f.warn}</p>}
              </div>
            ))}
          </section>
        );
      })}

      {p.sessions.length > 0 && (
        <section class="card">
          <h3>Séances</h3>
          {p.sessions.map((s, i) => (
            <p key={i} class="small">
              <span class={'badge ' + s.type}>{TYPES[s.type].label}</span> {sessionSummary(s) || 'durée inconnue'}
              {s.kcal != null && <span class="muted"> · ≈ {fmtNum(r0(s.kcal))} kcal (indicatif)</span>}
            </p>
          ))}
          {p.newExercises.length > 0 && (
            <p class="small muted">Nouveaux exercices ajoutés à ta liste : {p.newExercises.map((e) => e.name).join(', ')}.</p>
          )}
        </section>
      )}

      <section class="card">
        <h3>Journée</h3>
        <div class="mini-stats">
          <div><b>{fmtNum(p.poids_kg, 1)}</b><span>kg</span></div>
          <div><b>{fmtNum(p.pas)}</b><span>pas</span></div>
          <div><b>{fmtNum(p.sommeil_h, 1)}</b><span>h sommeil</span></div>
          <div><b>{fmtNum(p.eau_l, 1)}</b><span>L d'eau</span></div>
        </div>
        {p.notes && <p class="small">« {p.notes} »</p>}
      </section>
    </div>
  );
}

export function SourceTag({ source }) {
  const s = SOURCES[source] ?? { label: source, sure: false };
  return <span class={'src ' + (s.sure ? 'sure' : 'unsure')} title={s.long}>{s.label}</span>;
}
