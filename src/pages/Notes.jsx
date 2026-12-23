import { useEffect, useState } from "react";
import { sb, q } from "../supabase.js";
import { fdate, fpts, today } from "../utils.js";
import { Badge, Loading, useAction, useLoad, useToast } from "../components/ui.jsx";

const MODULES = ["Lesen", "Hören", "Schreiben", "Grammatik", "Sprechen"];
const NIVEAUX = ["A1", "A2", "B1", "B2", "C1"];

// Saisie rapide des notes d'une classe + génération groupée des relevés, attestations et du récapitulatif.
export default function Notes() {
  const notify = useToast();
  const [run, busy] = useAction();
  const [niveau, setNiveau] = useState("A2");
  const [date, setDate] = useState(today());
  const [classes, setClasses] = useState([]);
  const [max, setMax] = useState(20);
  const [seuilTotal, setSeuilTotal] = useState(60);
  const [seuilModule, setSeuilModule] = useState(50);
  const [lieu, setLieu] = useState("");
  const [pts, setPts] = useState({});

  const st = useLoad(async () => {
    const [etus, res] = await Promise.all([
      q(sb.from("etudiants").select("id, nom, matricule, classe, niveau, suspendu, date_naissance, lieu_naissance").order("nom")),
      q(sb.from("resultats").select("*")),
    ]);
    return { etus, res };
  }, []);
  useEffect(() => { setMax(niveau === "A1" ? 15 : 20); }, [niveau]);
  const cle = classes.join("|") + niveau;
  useEffect(() => {
    // préremplit avec les notes déjà enregistrées pour ce niveau
    if (!st.data) return;
    const init = {};
    st.data.res.filter((r) => r.niveau === niveau && Array.isArray(r.modules)).forEach((r) => {
      init[r.etudiant_id] = Object.fromEntries(r.modules.map((m) => [m.m, String(m.pts)]));
    });
    setPts((prev) => ({ ...init, ...prev }));
  }, [cle, !!st.data]);

  if (!st.data) return <Loading state={st} />;
  const { etus, res } = st.data;
  const tous = [...new Set(etus.filter((e) => !e.suspendu).map((e) => e.classe).filter(Boolean))].sort();
  const liste = etus.filter((e) => !e.suspendu && classes.includes(e.classe));
  const exist = Object.fromEntries(res.filter((r) => r.niveau === niveau).map((r) => [r.etudiant_id, r]));

  const calc = (e) => {
    const p = pts[e.id] || {};
    const saisis = MODULES.filter((m) => p[m] !== undefined && p[m] !== "");
    if (saisis.length < MODULES.length) return { complet: false, saisis: saisis.length };
    const note = MODULES.reduce((s, m) => s + Number(p[m]), 0);
    const maxTotal = MODULES.length * max;
    const pct = (note / maxTotal) * 100;
    const faibles = MODULES.filter((m) => (Number(p[m]) / max) * 100 < seuilModule);
    const reussi = pct >= seuilTotal && faibles.length === 0;
    const mention = !reussi ? "" : pct >= 80 ? "Sehr gut" : pct >= 65 ? "Gut" : "Befriedigend";
    return { complet: true, note, maxTotal, pct, faibles, statut: reussi ? "reussi" : "echec", mention };
  };
  const lignes = liste.map((e) => ({ e, c: calc(e) }));
  const reussis = lignes.filter((l) => l.c.complet && l.c.statut === "reussi").sort((a, b) => b.c.note - a.c.note);
  const rang = {};
  reussis.forEach((l, i) => { rang[l.e.id] = i > 0 && l.c.note === reussis[i - 1].c.note ? rang[reussis[i - 1].e.id] : i + 1; });
  const completes = lignes.filter((l) => l.c.complet);

  const naissance = (e) => {
    const r = exist[e.id]?.releve;
    return r?.naissance || (e.date_naissance ? fdate(e.date_naissance) + (e.lieu_naissance ? " à " + e.lieu_naissance : "") : undefined);
  };
  const donnees = ({ e, c }) => ({
    nom: exist[e.id]?.releve?.nom || e.nom, naissance: naissance(e), rang: rang[e.id], epreuve: lieu.trim() || exist[e.id]?.releve?.epreuve,
    niveau, date_examen: date, note: c.note, mention: c.mention, statut: c.statut,
    modules: MODULES.map((m) => ({ m, pts: Number(pts[e.id][m]), max })),
  });

  const modifier = (id, m, v) => setPts((x) => ({ ...x, [id]: { ...(x[id] || {}), [m]: v } }));
  const enregistrer = () => run(async () => {
    if (!completes.length) return notify("Aucune ligne complète : saisis les 5 modules d'au moins un étudiant.", true);
    const rows = completes.map((l) => {
      const d = donnees(l);
      const releve = { ...(exist[l.e.id]?.releve || {}), ...(rang[l.e.id] ? { rang: rang[l.e.id] } : { rang: undefined }) };
      Object.keys(releve).forEach((k) => releve[k] === undefined && delete releve[k]);
      return { etudiant_id: l.e.id, niveau, date_examen: date || null, note: d.note, mention: d.mention, statut: d.statut, modules: d.modules, releve: Object.keys(releve).length ? releve : null };
    });
    await q(sb.from("resultats").upsert(rows, { onConflict: "etudiant_id,niveau" }));
    notify(`${rows.length} résultat(s) ${niveau} enregistré(s). Ils restent masqués pour les étudiants dont les résultats sont bloqués.`);
    st.reload();
  });

  const titre = `Niveau ${niveau} — ${classes.join(" + ")}`;
  const docs = (kind) => run(async () => {
    const { zipDe, releveNotesPdf, attestationNiveauPdf, recapResultatsPdf } = await import("../pdf.js");
    if (kind === "recap") {
      const triees = [...completes].sort((a, b) => (rang[a.e.id] || 999) - (rang[b.e.id] || 999) || b.c.note - a.c.note);
      return recapResultatsPdf({ titre, date, modules: MODULES, lignes: triees.map((l) => ({ rang: rang[l.e.id], nom: l.e.nom, pts: Object.fromEntries(MODULES.map((m) => [m, Number(pts[l.e.id][m])])), total: l.c.note, pct: l.c.pct, mention: l.c.mention, statut: l.c.statut })) });
    }
    const cibles = kind === "attest" ? completes.filter((l) => l.c.statut === "reussi") : completes;
    if (!cibles.length) return notify("Aucun document à générer.", true);
    await zipDe(cibles.map((l) => async () => {
      const d = donnees(l);
      if (kind === "attest") await attestationNiveauPdf({ nom: d.nom, matricule: l.e.matricule, niveau, classe: l.e.classe, date_examen: date, note: d.note, max: l.c.maxTotal, mention: d.mention, naissance: d.naissance });
      else await releveNotesPdf(d);
    }), `${kind === "attest" ? "Attestations" : "Releves"}_${titre.replace(/\W+/g, "_")}.zip`);
  });

  return (
    <>
      <h2>Saisie des notes</h2>
      <p className="muted">Saisis les 5 modules de chaque candidat : le total, le résultat, la mention et le rang se calculent seuls. Les résultats restent masqués pour les étudiants dont les résultats sont bloqués.</p>
      <div className="card">
        <div className="row">
          <div><label htmlFor="nt-n">Niveau</label><select id="nt-n" value={niveau} onChange={(e) => setNiveau(e.target.value)}>{NIVEAUX.map((n) => <option key={n}>{n}</option>)}</select></div>
          <div><label htmlFor="nt-d">Date de l'examen</label><input id="nt-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        <label>Classe(s)</label>
        <div className="chips">
          {tous.map((c) => <button key={c} type="button" className={"chip" + (classes.includes(c) ? " on" : "")} onClick={() => setClasses((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]))}>{c}</button>)}
        </div>
        <details className="fiche-details">
          <summary>Barème et règles de validation</summary>
          <div className="row" style={{ marginTop: 10 }}>
            <div><label htmlFor="nt-m">Points maximum par module</label><input id="nt-m" type="number" min="1" value={max} onChange={(e) => setMax(+e.target.value || 20)} /></div>
            <div><label htmlFor="nt-st">Total minimum pour réussir (%)</label><input id="nt-st" type="number" min="0" max="100" value={seuilTotal} onChange={(e) => setSeuilTotal(+e.target.value)} /></div>
          </div>
          <div className="row">
            <div><label htmlFor="nt-sm">Minimum par module (%)</label><input id="nt-sm" type="number" min="0" max="100" value={seuilModule} onChange={(e) => setSeuilModule(+e.target.value)} /></div>
            <div><label htmlFor="nt-l">Lieu de l'épreuve sur le relevé <span className="muted">(facultatif)</span></label><input id="nt-l" value={lieu} onChange={(e) => setLieu(e.target.value)} placeholder="ex. Heidelberg" /></div>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>Mentions : Sehr gut dès 80 %, Gut dès 65 %, Befriedigend jusqu'au seuil de réussite. Valeurs par défaut à confirmer avec la règle officielle de l'école.</p>
        </details>
      </div>

      {!classes.length ? <p className="muted">Choisis au moins une classe.</p> : (
        <>
          <div className="lignes">
            {lignes.map(({ e, c }) => (
              <div className="ligne" key={e.id}>
                <div className="ligne-top">
                  <span><b>{e.nom}</b> <span className="muted">· {e.classe}</span></span>
                  {c.complet ? <Badge def={[c.statut === "reussi" ? `Réussi${rang[e.id] ? " · n°" + rang[e.id] : ""}` : "Échec", c.statut === "reussi" ? "ok" : "bad"]} /> : <Badge def={[`${c.saisis}/5`, "neutral"]} />}
                </div>
                <div className="notes-grid">
                  {MODULES.map((m) => {
                    const v = pts[e.id]?.[m] ?? "";
                    const faible = v !== "" && (Number(v) / max) * 100 < seuilModule;
                    return (
                      <div key={m}>
                        <label htmlFor={`n-${e.id}-${m}`}>{m} <span className="muted">/{max}</span></label>
                        <input id={`n-${e.id}-${m}`} type="number" inputMode="decimal" step="0.5" min="0" max={max} value={v} style={faible ? { borderColor: "#b42318" } : undefined} onChange={(ev) => modifier(e.id, m, ev.target.value)} />
                      </div>
                    );
                  })}
                </div>
                {c.complet && (
                  <div className="ligne-mid">
                    <span>Total <b>{fpts(c.note)}/{c.maxTotal}</b> · {Math.round(c.pct)} %{c.mention ? ` · ${c.mention}` : ""}</span>
                    {c.faibles.length > 0 && <span className="muted" style={{ color: "var(--bad)" }}>Sous le minimum : {c.faibles.join(", ")}</span>}
                  </div>
                )}
                {exist[e.id] && <span className="muted">Déjà enregistré : {exist[e.id].note != null ? fpts(exist[e.id].note) : "—"}</span>}
              </div>
            ))}
          </div>
          <div className="card" style={{ marginTop: 14 }}>
            <div className="actions">
              <button className="primary" disabled={busy || !completes.length} onClick={enregistrer}>Enregistrer {completes.length} résultat(s)</button>
              <button disabled={busy || !completes.length} onClick={() => docs("recap")}>Récapitulatif PDF</button>
              <button disabled={busy || !completes.length} onClick={() => docs("releves")}>Tous les relevés (ZIP)</button>
              <button disabled={busy || !reussis.length} onClick={() => docs("attest")}>Attestations des réussis (ZIP)</button>
            </div>
            <p className="muted" style={{ margin: "10px 0 0" }}>Enregistre d'abord les notes, puis génère les documents : les relevés et attestations reprennent les notes saisies ci-dessus.</p>
          </div>
        </>
      )}
    </>
  );
}
