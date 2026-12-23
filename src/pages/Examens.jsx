import { useEffect, useState } from "react";
import { sb, q } from "../supabase.js";
import { fdate, today } from "../utils.js";
import { Badge, Loading, useAction, useLoad, useToast } from "../components/ui.jsx";

const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}h${String(min % 60).padStart(2, "0")}`;
const versMin = (t) => { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + (m || 0); };

// Planification d'un examen : date, horaires et salle pour plusieurs classes, puis créneaux individuels du Sprechen.
export default function Examens() {
  const notify = useToast();
  const [run, busy] = useAction();
  const st = useLoad(async () => {
    const [etus, infos, passages] = await Promise.all([
      q(sb.from("etudiants").select("id, nom, classe, niveau, suspendu").order("nom")),
      q(sb.from("classes_infos").select("*").order("classe")),
      q(sb.from("passages_examen").select("*").order("date_examen", { ascending: false }).order("ordre")),
    ]);
    return { etus, infos, passages };
  }, []);

  const [date, setDate] = useState(today());
  const [horaires, setHoraires] = useState("09h00");
  const [salle, setSalle] = useState("Salle Heidelberg");
  const [classes, setClasses] = useState([]);
  const [debut, setDebut] = useState("11:20");
  const [duree, setDuree] = useState(15);
  const [exclus, setExclus] = useState({});

  const dispo = st.data ? [...new Set(st.data.etus.filter((e) => !e.suspendu).map((e) => e.classe).filter(Boolean))].sort() : [];
  useEffect(() => { setExclus({}); }, [classes.join("|")]);
  if (!st.data) return <Loading state={st} />;

  const { etus, infos, passages } = st.data;
  const basculer = (c) => setClasses((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));
  const candidats = etus.filter((e) => !e.suspendu && classes.includes(e.classe)).sort((a, b) => (a.classe || "").localeCompare(b.classe || "") || a.nom.localeCompare(b.nom));
  const retenus = candidats.filter((e) => !exclus[e.id]);
  const nomDe = Object.fromEntries(etus.map((e) => [e.id, e]));
  const creneaux = retenus.map((e, i) => ({ e, heure: hhmm(versMin(debut) + i * duree) }));
  const dates = [...new Set(passages.map((p) => p.date_examen))];

  const enregistrerCalendrier = () => run(async () => {
    if (!classes.length) return notify("Choisis au moins une classe.", true);
    await q(sb.from("classes_infos").upsert(classes.map((c) => ({ classe: c, examen: date, horaires, salle })), { onConflict: "classe" }));
    notify(`Calendrier enregistré pour ${classes.length} classe(s) : examen le ${fdate(date)} à ${horaires}, ${salle}.`);
    st.reload();
  });
  const genererCreneaux = () => run(async () => {
    if (!creneaux.length) return notify("Aucun candidat retenu.", true);
    if (passages.some((p) => p.date_examen === date) && !window.confirm(`Des créneaux existent déjà le ${fdate(date)} : ceux des candidats choisis seront remplacés. Continuer ?`)) return;
    await q(sb.from("passages_examen").upsert(creneaux.map((c, i) => ({ etudiant_id: c.e.id, date_examen: date, heure_sprechen: c.heure, ordre: i + 1 })), { onConflict: "etudiant_id,date_examen" }));
    notify(`${creneaux.length} créneaux de Sprechen enregistrés (${creneaux[0].heure} → ${creneaux[creneaux.length - 1].heure}).`);
    st.reload();
  });
  const effacerDate = (d) => {
    if (!window.confirm(`Supprimer tous les créneaux de Sprechen du ${fdate(d)} ?`)) return;
    run(async () => {
      await q(sb.from("passages_examen").delete().eq("date_examen", d));
      notify("Créneaux supprimés.");
      st.reload();
    });
  };

  return (
    <>
      <h2>Examens</h2>
      <p className="muted">Planifie un examen pour plusieurs classes, puis génère l'ordre de passage du Sprechen. Les étudiants voient la date, la salle et leur heure dans leur espace et dans leur invitation.</p>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>1. Date, horaires et salle des épreuves écrites</h3>
        <div className="row">
          <div><label htmlFor="ex-d">Date de l'examen</label><input id="ex-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><label htmlFor="ex-h">Horaires</label><input id="ex-h" value={horaires} onChange={(e) => setHoraires(e.target.value)} placeholder="09h00" /></div>
        </div>
        <label htmlFor="ex-s">Salle des épreuves écrites</label>
        <input id="ex-s" value={salle} onChange={(e) => setSalle(e.target.value)} />
        <label>Classes concernées</label>
        <div className="chips">
          {dispo.map((c) => <button key={c} type="button" className={"chip" + (classes.includes(c) ? " on" : "")} onClick={() => basculer(c)}>{c}</button>)}
        </div>
        <div className="actions" style={{ marginTop: 14 }}>
          <button className="primary" disabled={busy} onClick={enregistrerCalendrier}>Enregistrer le calendrier</button>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>2. Ordre de passage du Sprechen</h3>
        <p className="muted" style={{ marginTop: 0 }}>Utilise la date et les classes choisies ci-dessus. Les candidats passent dans l'ordre classe puis alphabétique.</p>
        <div className="row">
          <div><label htmlFor="ex-db">Début du premier passage</label><input id="ex-db" type="time" value={debut} onChange={(e) => setDebut(e.target.value)} /></div>
          <div><label htmlFor="ex-du">Minutes par candidat</label><input id="ex-du" type="number" min="5" max="60" value={duree} onChange={(e) => setDuree(+e.target.value || 15)} /></div>
        </div>
        {candidats.length > 0 ? (
          <div className="lignes" style={{ marginTop: 14 }}>
            {candidats.map((e) => {
              const c = creneaux.find((x) => x.e.id === e.id);
              return (
                <label key={e.id} className="ligne ex-cand" style={{ cursor: "pointer", opacity: exclus[e.id] ? 0.5 : 1 }}>
                  <div className="ligne-top">
                    <span><input type="checkbox" style={{ width: "auto", marginRight: 10 }} checked={!exclus[e.id]} onChange={() => setExclus((x) => ({ ...x, [e.id]: !x[e.id] }))} /><b>{e.nom}</b> <span className="muted">· {e.classe}</span></span>
                    <Badge def={[c ? c.heure : "Ne passe pas", c ? "ok" : "neutral"]} />
                  </div>
                </label>
              );
            })}
          </div>
        ) : <p className="muted" style={{ marginTop: 14 }}>Choisis au moins une classe dans l'étape 1.</p>}
        <div className="actions" style={{ marginTop: 14 }}>
          <button className="primary" disabled={busy || !creneaux.length} onClick={genererCreneaux}>Enregistrer {creneaux.length} créneau(x)</button>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>La salle du Sprechen reste « Salle Clausthal » pour l'A2 et « Salle Humboldt » pour les autres niveaux.</p>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Calendriers enregistrés</h3>
        <div className="lignes">
          {infos.filter((i) => i.examen).map((i) => (
            <div className="ligne" key={i.classe}>
              <div className="ligne-top"><b>{i.classe}</b><Badge def={[fdate(i.examen), "neutral"]} /></div>
              <span className="muted">{[i.horaires, i.salle].filter(Boolean).join(" · ") || "—"}</span>
            </div>
          ))}
          {!infos.some((i) => i.examen) && <p className="muted">Aucun examen planifié.</p>}
        </div>
      </div>

      {dates.map((d) => (
        <div className="card" key={d}>
          <div className="between">
            <h3 style={{ margin: 0 }}>Sprechen du {fdate(d)}</h3>
            <button className="small danger" disabled={busy} onClick={() => effacerDate(d)}>Effacer</button>
          </div>
          <div className="lignes" style={{ marginTop: 12 }}>
            {passages.filter((p) => p.date_examen === d).map((p) => (
              <div className="ligne" key={p.etudiant_id}>
                <div className="ligne-top"><span><b>{nomDe[p.etudiant_id]?.nom || "Étudiant"}</b> <span className="muted">· {nomDe[p.etudiant_id]?.classe || ""}</span></span><Badge def={[p.heure_sprechen, "ok"]} /></div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
