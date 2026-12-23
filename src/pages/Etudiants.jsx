import { useEffect, useState } from "react";
import { sb, q, avecColonne } from "../supabase.js";
import { echeancesDepuisDebut, fcfa, fdate, GLOBAL, modeLabel, STAT, TYPE, today, noteSur80, maxModules, MODULES_EXAMEN, modulesARepasser, fpts, RATT_MAX, bilanModules, noteModule } from "../utils.js";
import { Badge, Loading, Modal, useAction, useLoad, useToast } from "../components/ui.jsx";
import { HistoriqueEtudiant } from "./Journal.jsx";
import ImportEtudiants from "../components/ImportEtudiants.jsx";
import { telechargerRecu, messageRecu, waLink, waNumber } from "../data.js";
import { ECOLE } from "../config.js";

const NIVEAUX = ["A1", "A2", "B1", "B2", "C1"];

function PasserNiveau({ etudiant, onClose, onDone }) {
  const notify = useToast();
  const [run, busy] = useAction();
  const suivants = NIVEAUX.slice(NIVEAUX.indexOf(etudiant.niveau) + 1);
  const info = useLoad(async () => {
    const [tarifs, frais] = await Promise.all([
      q(sb.from("tarifs_niveau").select("*")),
      q(sb.from("v_frais").select("solde,a_valider").eq("etudiant_id", etudiant.id)),
    ]);
    return { tarifs, impaye: frais.reduce((s, f) => s + Math.max(0, f.solde - f.a_valider), 0) };
  }, [etudiant.id]);
  const [niveau, setNiveau] = useState(suivants[0]);
  const [classe, setClasse] = useState("");
  const [date, setDate] = useState(today());
  const [f, setF] = useState({ m1: null, d1: "", m2: null, d2: "" });
  const [debut, setDebut] = useState("");
  const onDebut = (e) => { setDebut(e.target.value); setF((s) => ({ ...s, ...echeancesDepuisDebut(e.target.value) })); };
  const tarif = info.data?.tarifs.find((t) => t.niveau === niveau);
  const m1 = f.m1 ?? tarif?.scolarite_t1 ?? "";
  const m2 = f.m2 ?? tarif?.scolarite_t2 ?? "";

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      if (f.d2 < f.d1) return notify("La tranche 2 doit être après la tranche 1.", true);
      await q(sb.rpc("passer_niveau", {
        p_etudiant: etudiant.id, p_niveau: niveau, p_classe: classe, p_date: date,
        p_t1: +m1, p_d1: f.d1, p_t2: +m2, p_d2: f.d2,
      }));
      notify(`${etudiant.nom} passe en ${niveau}.`);
      onDone();
    });
  };

  return (
    <Modal onClose={onClose}>
      <div className="between">
        <h2>Passage au niveau supérieur</h2>
        <button className="small" onClick={onClose}>Fermer</button>
      </div>
      <p><b>{etudiant.nom}</b> — {etudiant.niveau}{etudiant.classe ? ` (${etudiant.classe})` : ""}</p>
      {!info.data ? <Loading state={info} /> : (
        <form onSubmit={submit}>
          {info.data.impaye > 0 && (
            <p className="badge warn" style={{ display: "block" }}>
              Attention : il reste {fcfa(info.data.impaye)} à payer sur les niveaux précédents. Ils restent dus et restent visibles dans les relances.
            </p>
          )}
          <p className="muted">Réservé aux étudiants ayant réussi leur niveau. L'historique (reçus, frais, classe) du niveau actuel est conservé tel quel.</p>
          <div className="row">
            <div>
              <label htmlFor="pn-niv">Nouveau niveau</label>
              <select id="pn-niv" value={niveau} onChange={(e) => { setNiveau(e.target.value); setF((s) => ({ ...s, m1: null, m2: null })); }}>
                {suivants.map((n) => <option key={n}>{n}</option>)}
              </select>
            </div>
            <div><label htmlFor="pn-cl">Nouvelle classe</label><input id="pn-cl" placeholder="ex. B1 Clausthal" value={classe} onChange={(e) => setClasse(e.target.value)} /></div>
          </div>
          <div className="row">
            <div><label htmlFor="pn-dt">Date du passage</label><input id="pn-dt" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div><label htmlFor="pn-db">Début des cours du nouveau niveau</label><input id="pn-db" type="date" value={debut} onChange={onDebut} /></div>
          </div>
          <p className="muted">Les échéances se remplissent à partir du début des cours : tranche 1 au début, tranche 2 deux semaines après. Tu peux les ajuster.</p>
          <h3>Scolarité {niveau} (2 tranches)</h3>
          {!tarif?.scolarite_t1 && <p className="muted">Aucun tarif défini pour {niveau} : saisis-le ici (ou dans Mon profil → Tarifs).</p>}
          <div className="row">
            <div><label htmlFor="pn-m1">Tranche 1 — montant (FCFA)</label><input id="pn-m1" type="number" min="0" required value={m1} onChange={(e) => setF((s) => ({ ...s, m1: e.target.value }))} /></div>
            <div><label htmlFor="pn-d1">Tranche 1 — date limite</label><input id="pn-d1" type="date" required value={f.d1} onChange={(e) => setF((s) => ({ ...s, d1: e.target.value }))} /></div>
          </div>
          <div className="row">
            <div><label htmlFor="pn-m2">Tranche 2 — montant (FCFA)</label><input id="pn-m2" type="number" min="0" required value={m2} onChange={(e) => setF((s) => ({ ...s, m2: e.target.value }))} /></div>
            <div><label htmlFor="pn-d2">Tranche 2 — date limite</label><input id="pn-d2" type="date" required value={f.d2} onChange={(e) => setF((s) => ({ ...s, d2: e.target.value }))} /></div>
          </div>
          <button className="primary block" disabled={busy}>Confirmer le passage en {niveau}</button>
        </form>
      )}
    </Modal>
  );
}

function NouvelEtudiant({ onAdded }) {
  const notify = useToast();
  const [run, busy] = useAction();
  const [nom, setNom] = useState("");
  const [tel, setTel] = useState("");
  const [niveau, setNiveau] = useState("A1");
  const [classe, setClasse] = useState("");

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      await q(sb.from("etudiants").insert({ nom: nom.trim(), telephone: tel.trim() || null, niveau, classe: classe.trim() || null }));
      setNom(""); setTel("");
      notify("Étudiant ajouté.");
      onAdded();
    });
  };

  return (
    <form className="card" onSubmit={submit}>
      <h3 style={{ marginTop: 0 }}>Ajouter un étudiant</h3>
      <div className="row">
        <div><label htmlFor="n-nom">Nom complet</label><input id="n-nom" required value={nom} onChange={(e) => setNom(e.target.value)} /></div>
        <div><label htmlFor="n-tel">Téléphone</label><input id="n-tel" type="tel" inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} /></div>
      </div>
      <div className="row">
        <div>
          <label htmlFor="n-niv">Niveau</label>
          <select id="n-niv" value={niveau} onChange={(e) => setNiveau(e.target.value)}>
            {NIVEAUX.map((n) => <option key={n}>{n}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="n-cl">Classe</label>
          <input id="n-cl" placeholder="ex. A1 Clausthal" value={classe} onChange={(e) => setClasse(e.target.value)} />
        </div>
      </div>
      <button className="primary" style={{ marginTop: 18 }} disabled={busy}>Ajouter</button>
    </form>
  );
}

function NouveauxFrais({ etudiantId, niveau, onCreated }) {
  const notify = useToast();
  const [run, busy] = useAction();
  const [f, setF] = useState({ type: "inscription", m1: "", d1: "", m2: "", d2: "" });
  const tarifs = useLoad(() => q(sb.from("tarifs_niveau").select("*").eq("niveau", niveau || "")), [niveau]);
  const tarif = (tarifs.data || [])[0];
  // Scolarité : montants proposés d'après les tarifs du niveau (Mon profil → Tarifs), modifiables
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const choisirType = (e) => {
    const type = e.target.value;
    setF((s) => ({ ...s, type, m1: type === "scolarite" && tarif?.scolarite_t1 ? String(tarif.scolarite_t1) : "", m2: type === "scolarite" && tarif?.scolarite_t2 ? String(tarif.scolarite_t2) : "" }));
  };
  const [debut, setDebut] = useState("");
  const onDebut = (e) => { setDebut(e.target.value); setF((s) => ({ ...s, ...echeancesDepuisDebut(e.target.value) })); };

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      if (f.d2 < f.d1) return notify("La tranche 2 doit être après la tranche 1.", true);
      // Les frais de même nature déjà définis pour ce niveau sont remplacés par les nouveaux
      let anciens = await q(sb.from("v_frais").select("id, montant_total").eq("etudiant_id", etudiantId).eq("type", f.type).eq("niveau", niveau || ""));
      if (anciens.length) {
        const trs = await q(sb.from("tranches").select("id, frais_id").in("frais_id", anciens.map((x) => x.id)));
        const avecPaiement = trs.length ? await q(sb.from("encaissements").select("tranche_id").in("tranche_id", trs.map((t) => t.id)).limit(1)) : [];
        if (avecPaiement.length) return notify("Des paiements existent déjà sur ces frais : ils ne peuvent pas être remplacés sans perdre les reçus. Utilise « Modifier » sur les tranches pour changer le montant ou l'échéance.", true);
        const liste = anciens.map((x) => fcfa(x.montant_total)).join(", ");
        if (!window.confirm(`Les frais ${f.type === "inscription" ? "d'inscription" : "de scolarité"} actuels (${liste}) seront supprimés et remplacés par les nouveaux. Continuer ?`)) return;
      }
      await q(sb.rpc("creer_frais", {
        p_etudiant: etudiantId, p_type: f.type,
        p_t1: +f.m1, p_d1: f.d1, p_t2: +f.m2, p_d2: f.d2,
      }));
      if (anciens.length) {
        await q(sb.from("tranches").delete().in("frais_id", anciens.map((x) => x.id)));
        await q(sb.from("frais").delete().in("id", anciens.map((x) => x.id)));
      }
      setF({ type: "inscription", m1: "", d1: "", m2: "", d2: "" });
      notify(anciens.length ? "Frais remplacés." : "Frais créés.");
      onCreated();
    });
  };

  return (
    <form onSubmit={submit}>
      <label htmlFor="f-type">Type</label>
      <select id="f-type" value={f.type} onChange={choisirType}>
        <option value="inscription">Inscription</option>
        <option value="scolarite">Scolarité</option>
        <option value="rattrapage">Rattrapage (1 seul versement)</option>
      </select>
      <label htmlFor="f-debut">Début des cours <span className="muted">(remplit les échéances : T1 au début, T2 deux semaines après)</span></label>
      <input id="f-debut" type="date" value={debut} onChange={onDebut} />
      <div className="row">
        <div><label htmlFor="f-m1">{f.type === "rattrapage" ? "Montant du rattrapage (FCFA)" : "Tranche 1 — montant (FCFA)"}</label><input id="f-m1" type="number" min="0" required value={f.m1} onChange={set("m1")} /></div>
        <div><label htmlFor="f-d1">{f.type === "rattrapage" ? "Date limite" : "Tranche 1 — date limite"}</label><input id="f-d1" type="date" required value={f.d1} onChange={set("d1")} /></div>
      </div>
      {f.type !== "rattrapage" && <div className="row">
        <div><label htmlFor="f-m2">Tranche 2 — montant (FCFA)</label><input id="f-m2" type="number" min="0" required={f.type !== "rattrapage"} value={f.m2} onChange={set("m2")} /></div>
        <div><label htmlFor="f-d2">Tranche 2 — date limite</label><input id="f-d2" type="date" required={f.type !== "rattrapage"} value={f.d2} onChange={set("d2")} /></div>
      </div>}
      <button className="primary" style={{ marginTop: 16 }} disabled={busy}>Créer les frais</button>
    </form>
  );
}

const STATUT_RES = { reussi: ["Réussi", "ok"], echec: ["Échec", "bad"], en_attente: ["En attente", "neutral"] };

function Resultats({ etudiant }) {
  const notify = useToast();
  const [run, busy] = useAction();
  const st = useLoad(() => q(sb.from("resultats").select("*").eq("etudiant_id", etudiant.id).order("niveau")), [etudiant.id]);
  const vide = { niveau: etudiant.niveau, date_examen: "", note: "", mention: "", statut: "reussi", pts: {}, ratt: {} };
  const [f, setF] = useState(vide);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const save = (e) => {
    e.preventDefault();
    const saisis = MODULES_EXAMEN.filter(([n]) => f.pts[n] !== undefined && f.pts[n] !== "");
    const modules = saisis.length ? saisis.map(([m, max]) => ({ m, pts: +f.pts[m], max, ...(f.ratt[m] !== undefined && f.ratt[m] !== "" && RATT_MAX[m] ? { ratt: { pts: +f.ratt[m], max: RATT_MAX[m] } } : {}) })) : null;
    const avecRatt = !!modules?.some((x) => x.ratt);
    const bilan = avecRatt ? bilanModules(modules) : null; // rattrapage : total, résultat et mention recalculés
    const total = bilan ? bilan.total : f.note === "" && saisis.length === MODULES_EXAMEN.length ? modules.reduce((a, x) => a + x.pts, 0) : f.note === "" ? null : +f.note;
    run(async () => {
      const ligne = { etudiant_id: etudiant.id, niveau: f.niveau, date_examen: f.date_examen || null, note: total, mention: bilan ? bilan.mention : f.mention.trim(), statut: bilan ? bilan.statut : f.statut };
      await avecColonne("modules", (avec) => q(sb.from("resultats").upsert(avec ? { ...ligne, modules } : ligne, { onConflict: "etudiant_id,niveau" })));
      setF(vide);
      notify(`Résultat ${f.niveau} enregistré.`);
      st.reload();
    });
  };
  const del = (r) => {
    if (!window.confirm(`Supprimer le résultat ${r.niveau} ?`)) return;
    run(async () => { await q(sb.from("resultats").delete().eq("id", r.id)); st.reload(); });
  };
  return (
    <>
      <h3 className="fiche-titre">Résultats d'examen</h3>
      <p className="muted">Visibles par l'étudiant dans « Mon profil ». Le relevé de notes est téléchargeable dès que les points par module sont saisis ; l'attestation de niveau seulement si le résultat est « Réussi » et que tous les modules sont validés.</p>
      {st.data?.length > 0 && (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Niveau</th><th>Examen</th><th>Note</th><th>Résultat</th><th></th></tr></thead>
            <tbody>
              {st.data.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.niveau}</b></td>
                  <td>{r.date_examen ? fdate(r.date_examen) : "—"}</td>
                  <td>{r.note != null ? noteSur80(r.note, maxModules(r.modules)) : "—"}{r.mention ? <><br /><span className="muted">{r.mention}</span></> : null}</td>
                  <td><Badge def={STATUT_RES[r.statut]} />{modulesARepasser(r.modules).length > 0 && <><br /><span className="muted">À repasser : {modulesARepasser(r.modules).map((m) => m.m).join(", ")}</span></>}</td>
                  <td className="actions">
                    <button className="small" onClick={() => setF({ niveau: r.niveau, date_examen: r.date_examen || "", note: r.note ?? "", mention: r.mention || "", statut: r.statut, pts: Object.fromEntries((r.modules || []).map((m) => [m.m, m.pts])), ratt: Object.fromEntries((r.modules || []).filter((m) => m.ratt).map((m) => [m.m, m.ratt.pts])) })}>Modifier</button>
                    {r.modules?.length > 0 && <button className="small" disabled={busy} onClick={() => run(async () => { const { releveNotesPdf } = await import("../pdf.js"); const i = r.releve || {}; await releveNotesPdf({ nom: i.nom || etudiant.nom, naissance: i.naissance, rang: i.rang, rattrapage: i.rattrapage, epreuve: i.epreuve, niveau: r.niveau, date_examen: r.date_examen, note: r.note, mention: r.mention, statut: r.statut, modules: r.modules }); })}>Relevé PDF</button>}
                    <button className="small danger" onClick={() => del(r)}>Supprimer</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form onSubmit={save}>
        <div className="row">
          <div><label htmlFor="rs-n">Niveau</label><select id="rs-n" value={f.niveau} onChange={set("niveau")}>{NIVEAUX.map((n) => <option key={n}>{n}</option>)}</select></div>
          <div><label htmlFor="rs-s">Résultat</label><select id="rs-s" value={f.statut} onChange={set("statut")}><option value="reussi">Réussi</option><option value="echec">Échec</option><option value="en_attente">En attente</option></select></div>
        </div>
        <div className="row">
          <div><label htmlFor="rs-d">Date de l'examen</label><input id="rs-d" type="date" value={f.date_examen} onChange={set("date_examen")} /></div>
          <div><label htmlFor="rs-no">Total des points, sur 75 <span className="muted">(facultatif)</span></label><input id="rs-no" type="number" step="0.01" min="0" value={f.note} onChange={set("note")} /></div>
        </div>
        <p className="muted" style={{ margin: "12px 0 4px" }}>Points par module <span className="muted">(facultatif — un module sous 50 % est à repasser et l'étudiant en est informé dans son espace)</span></p>
        <div className="row">
          {MODULES_EXAMEN.map(([n, max]) => (
            <div key={n}><label htmlFor={"rs-" + n}>{n} <span className="muted">/ {max}</span></label><input id={"rs-" + n} type="number" step="0.5" min="0" max={max} value={f.pts[n] ?? ""} onChange={(e) => setF((x) => ({ ...x, pts: { ...x.pts, [n]: e.target.value } }))} /></div>
          ))}
        </div>
        <p className="muted" style={{ margin: "12px 0 4px" }}>Rattrapage <span className="muted">(points du module repassé : il remplace l'ancien score au prorata ; total, résultat et mention sont recalculés)</span></p>
        <div className="row">
          {MODULES_EXAMEN.filter(([n]) => RATT_MAX[n]).map(([n]) => (
            <div key={n}><label htmlFor={"rt-" + n}>{n} <span className="muted">/ {RATT_MAX[n]}</span></label><input id={"rt-" + n} type="number" step="0.5" min="0" max={RATT_MAX[n]} value={f.ratt[n] ?? ""} onChange={(e) => setF((x) => ({ ...x, ratt: { ...x.ratt, [n]: e.target.value } }))} /></div>
          ))}
        </div>
        <label htmlFor="rs-m">Mention / commentaire <span className="muted">(facultatif)</span></label>
        <input id="rs-m" value={f.mention} onChange={set("mention")} />
        <button className="primary" style={{ marginTop: 14 }} disabled={busy}>Enregistrer le résultat</button>
      </form>
    </>
  );
}

function PageWrap({ children }) {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return <div className="fiche-page">{children}</div>;
}

export function Detail({ etudiant: initial, onClose, onChanged, onEncaisser, page = false }) {
  const notify = useToast();
  const [onglet, setOnglet] = useState("apercu");
  const Wrap = page ? PageWrap : Modal;
  const [etudiant, setEtudiant] = useState(initial);
  const [edit, setEdit] = useState(null); // { nom, telephone, email, ville, classe } pendant la modification
  const basculerBlocage = () => {
    const bloquer = !etudiant.resultats_bloques;
    if (bloquer && !window.confirm(`Bloquer les résultats et notes de ${etudiant.nom} dans son espace ? Il verra « Bloqué : non-paiement de frais dû ».`)) return;
    run(async () => {
      await q(sb.from("etudiants").update({ resultats_bloques: bloquer }).eq("id", etudiant.id));
      setEtudiant({ ...etudiant, resultats_bloques: bloquer });
      notify(bloquer ? "Résultats bloqués." : "Résultats débloqués.");
      onChanged();
    });
  };
  const basculerSuspension = () => {
    const suspendre = !etudiant.suspendu;
    if (suspendre && !window.confirm(`Suspendre ${etudiant.nom} de la comptabilité ? Ses frais ne seront plus comptés dans le tableau de bord, les relances et les exports (son historique reste conservé).`)) return;
    run(async () => {
      await q(sb.from("etudiants").update({ suspendu: suspendre }).eq("id", etudiant.id));
      setEtudiant({ ...etudiant, suspendu: suspendre });
      notify(suspendre ? "Étudiant suspendu de la comptabilité." : "Étudiant réintégré dans la comptabilité.");
      onChanged();
    });
  };
  const envoyerRecuWhatsApp = (c) => {
    let tel = etudiant.telephone;
    if (!waNumber(tel)) {
      tel = window.prompt(`Numéro WhatsApp de ${etudiant.nom} (ex. 690123456) :`);
      if (!waNumber(tel)) return;
    }
    window.open(waLink(tel, messageRecu({ nom: etudiant.nom, numero_recu: c.numero_recu, montant: c.montant, objet: `${TYPE[c.tranches.frais.type]}, tranche ${c.tranches.numero}`, date: c.date_paiement })), "_blank", "noopener");
  };
  const basculerInvitation = () => {
    const autoriser = !etudiant.invitation_autorisee;
    run(async () => {
      await q(sb.from("etudiants").update({ invitation_autorisee: autoriser }).eq("id", etudiant.id));
      setEtudiant({ ...etudiant, invitation_autorisee: autoriser });
      notify(autoriser ? "Invitation à l'examen débloquée (même avec un reste dû)." : "Invitation à l'examen de nouveau soumise au règlement des frais.");
      onChanged();
    });
  };
  const ouvrirEdit = () => setEdit({ nom: etudiant.nom || "", telephone: etudiant.telephone || "", email: etudiant.email || "", ville: etudiant.ville || "", classe: etudiant.classe || "" });
  const enregistrerEdit = (e) => {
    e.preventDefault();
    const nom = edit.nom.trim();
    if (!nom) return notify("Le nom est obligatoire.", true);
    const maj = { nom, telephone: edit.telephone.trim() || null, email: edit.email.trim() || null, ville: edit.ville.trim() || null, classe: edit.classe.trim() || null };
    run(async () => {
      await q(sb.from("etudiants").update(maj).eq("id", etudiant.id));
      // la classe du niveau en cours suit la fiche
      if (maj.classe !== (etudiant.classe || null)) await sb.from("parcours").update({ classe: maj.classe }).eq("etudiant_id", etudiant.id).eq("niveau", etudiant.niveau);
      setEtudiant({ ...etudiant, ...maj });
      setEdit(null);
      notify("Informations enregistrées.");
      onChanged();
    });
  };
  const [passage, setPassage] = useState(false);
  const [run, busy] = useAction();
  const [code, setCode] = useState(etudiant.code_acces);

  const messageAcces = () =>
    `Bonjour ${etudiant.nom},\n\n${ECOLE.nom} met à votre disposition le suivi de votre situation de paiement :\n` +
    `Lien : ${window.location.origin}/situation\nMatricule : ${etudiant.matricule}\nCode d'accès : ${code}\n\n` +
    `Gardez ce code pour vous. Cordialement,\n${ECOLE.direction}`;
  const envoyerAcces = () => {
    if (waNumber(etudiant.telephone)) window.open(waLink(etudiant.telephone, messageAcces()), "_blank", "noopener");
    else navigator.clipboard?.writeText(messageAcces()).then(() => notify("Pas de numéro WhatsApp : message copié, colle-le où tu veux."));
  };
  const renouveler = () => {
    if (!window.confirm("Générer un nouveau code ? L'ancien ne fonctionnera plus.")) return;
    run(async () => { setCode(await q(sb.rpc("nouveau_code_acces", { p_etudiant: etudiant.id }))); notify("Nouveau code généré."); });
  };
  const st = useLoad(async () => {
    const [trs, encs, parcours] = await Promise.all([
      q(sb.from("v_tranches").select("*").eq("etudiant_id", etudiant.id).order("frais_id").order("numero")),
      q(sb.from("encaissements")
        .select("*, tranches!inner(numero, frais!inner(type, etudiant_id))")
        .eq("tranches.frais.etudiant_id", etudiant.id)
        .order("created_at", { ascending: false })),
      q(sb.from("parcours").select("*").eq("etudiant_id", etudiant.id).order("date_debut")),
    ]);
    return { trs, encs, parcours };
  }, [etudiant.id]);

  const refresh = () => { st.reload(); onChanged(); };

  // Suppression d'un étudiant : possible seulement si aucun encaissement (même annulé) n'est rattaché à ses frais
  const supprimerEtudiant = () => {
    run(async () => {
      const frais = await q(sb.from("frais").select("id").eq("etudiant_id", etudiant.id));
      const ids = frais.map((x) => x.id);
      const trs = ids.length ? await q(sb.from("tranches").select("id").in("frais_id", ids)) : [];
      const paiements = trs.length ? await q(sb.from("encaissements").select("id").in("tranche_id", trs.map((x) => x.id)).limit(1)) : [];
      if (paiements.length) return notify("Suppression impossible : cet étudiant a des paiements enregistrés (les reçus doivent être conservés).", true);
      if (!window.confirm(`Supprimer définitivement ${etudiant.nom} (${etudiant.matricule}) avec ses frais, son parcours et ses résultats ? Cette action est irréversible.`)) return;
      if (ids.length) {
        await q(sb.from("tranches").delete().in("frais_id", ids));
        await q(sb.from("frais").delete().in("id", ids));
      }
      await q(sb.from("parcours").delete().eq("etudiant_id", etudiant.id));
      await q(sb.from("etudiants").delete().eq("id", etudiant.id));
      notify("Étudiant supprimé.");
      onChanged();
      onClose();
    });
  };

  // Suppression d'un frais (ses deux tranches), possible seulement sans aucun paiement rattaché
  const supprimerFrais = (t) => {
    const libelle = `${TYPE[t.type]} ${t.niveau || ""}`.trim();
    run(async () => {
      const trs = await q(sb.from("tranches").select("id").eq("frais_id", t.frais_id));
      const paiements = trs.length ? await q(sb.from("encaissements").select("id").in("tranche_id", trs.map((x) => x.id)).limit(1)) : [];
      if (paiements.length) return notify("Impossible : des paiements existent sur ces frais (les reçus doivent être conservés). Utilise « Modifier » pour changer le montant ou l'échéance.", true);
      if (!window.confirm(`Supprimer les frais « ${libelle} » (les 2 tranches) de ${etudiant.nom} ? Cette action est définitive.`)) return;
      await q(sb.from("tranches").delete().eq("frais_id", t.frais_id));
      await q(sb.from("frais").delete().eq("id", t.frais_id));
      notify("Frais supprimés.");
      refresh();
    });
  };

  // Modification d'une tranche (montant dû, échéance)
  const [tr, setTr] = useState(null); // { id, frais_id, label, montant, date, min }
  const ouvrirTr = (t) => setTr({ id: t.id, frais_id: t.frais_id, label: `${TYPE[t.type]} T${t.numero}`, montant: String(t.montant_du), date: t.date_limite, min: (t.paye || 0) + (t.a_valider || 0) });
  const enregistrerTr = (e) => {
    e.preventDefault();
    const montant = Number(tr.montant);
    if (!Number.isFinite(montant) || montant < 0) return notify("Montant invalide.", true);
    if (montant < tr.min) return notify(`Impossible : ${fcfa(tr.min)} sont déjà payés ou en attente de validation sur cette tranche.`, true);
    if (!tr.date) return notify("Indique une date d'échéance.", true);
    run(async () => {
      await q(sb.from("tranches").update({ montant_du: montant, date_limite: tr.date }).eq("id", tr.id));
      // le total des frais reste égal à la somme de ses tranches
      const somme = (await q(sb.from("tranches").select("montant_du").eq("frais_id", tr.frais_id))).reduce((a, x) => a + x.montant_du, 0);
      if (somme >= 0) await q(sb.from("frais").update({ montant_total: somme }).eq("id", tr.frais_id));
      setTr(null);
      notify("Tranche modifiée.");
      refresh();
    });
  };

  const openBordereau = (path) =>
    run(async () => {
      const { data, error } = await sb.storage.from("bordereaux").createSignedUrl(path, 300);
      if (error) throw error;
      window.open(data.signedUrl, "_blank", "noopener");
    });

  const annuler = (id) => {
    const motif = window.prompt("Motif de l'annulation (obligatoire) :");
    if (!motif || !motif.trim()) return;
    run(async () => {
      await q(sb.from("encaissements").update({ statut: "rejete", motif: motif.trim() }).eq("id", id));
      notify("Encaissement annulé.");
      refresh();
    });
  };

  return (
    <Wrap onClose={onClose}>
      {page && <button className="fiche-retour" onClick={onClose}>← Retour à la liste des étudiants</button>}
      <div className="fiche-head">
        <div className="fiche-avatar" aria-hidden="true">{(etudiant.nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase()}</div>
        <div className="fiche-id">
          <h2>{etudiant.nom}</h2>
          <div className="fiche-meta">
            <span className="fiche-mat">{etudiant.matricule}</span>
            <Badge>{etudiant.niveau}</Badge>
            {etudiant.classe && <Badge>{etudiant.classe}</Badge>}
            {etudiant.suspendu && <Badge def={["Suspendu (compta)", "neutral"]} />}
            {etudiant.resultats_bloques && <Badge def={["Résultats bloqués", "bad"]} />}
            {etudiant.invitation_autorisee && <Badge def={["Invitation débloquée", "ok"]} />}
          </div>
        </div>
        {!page && <button className="small" onClick={onClose}>Fermer</button>}
      </div>
      <div className="fiche-contact">
        <span>📞 {etudiant.telephone || "—"}</span>
        <span>✉️ {etudiant.email || "—"}</span>
        <span>📍 {etudiant.ville || "—"}</span>
      </div>
      {st.data && (() => {
        const trs = st.data.trs || [];
        const du = trs.reduce((n, t) => n + (t.montant_du || 0), 0);
        const paye = trs.reduce((n, t) => n + (t.paye || 0), 0);
        const att = trs.reduce((n, t) => n + (t.a_valider || 0), 0);
        const reste = trs.reduce((n, t) => n + Math.max((t.solde || 0) - (t.a_valider || 0), 0), 0);
        const pct = du > 0 ? Math.min(100, Math.round((paye / du) * 100)) : 100;
        return (
          <div className="fiche-kpis">
            <div className="kpi"><span>Total dû</span><b>{fcfa(du)}</b></div>
            <div className="kpi ok"><span>Payé</span><b>{fcfa(paye)}</b></div>
            <div className={"kpi " + (reste > 0 ? "bad" : "ok")}><span>Reste à payer</span><b>{fcfa(reste)}</b></div>
            {att > 0 && <div className="kpi warn"><span>À valider</span><b>{fcfa(att)}</b></div>}
            <div className="kpi-bar" title={pct + " % réglé"}><i style={{ width: pct + "%" }} /></div>
          </div>
        );
      })()}
      <div className="fiche-tabs" role="tablist">
        {[["apercu", "Aperçu"], ["finances", "Finances"], ["resultats", "Résultats"], ["historique", "Historique"], ["parametres", "Paramètres"]].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={onglet === k} className={onglet === k ? "on" : ""} onClick={() => setOnglet(k)}>{l}</button>
        ))}
      </div>
      {onglet === "apercu" && (
        <>
      <div className="fiche-infos">
        {[["Nationalité", etudiant.nationalite], ["Date de naissance", etudiant.date_naissance ? fdate(etudiant.date_naissance) : ""], ["Lieu de naissance", etudiant.lieu_naissance], ["Classe", etudiant.classe], ["Niveau", etudiant.niveau], ["Matricule", etudiant.matricule]].map(([l, v]) => (
          <div key={l}><span>{l}</span><b>{v || "—"}</b></div>
        ))}
      </div>
      <div className="fiche-actions">
        {onEncaisser && <button className="primary" onClick={() => { onClose(); onEncaisser(etudiant.id); }}>＋ Encaisser un paiement</button>}
        {!edit && <button onClick={ouvrirEdit}>✏️ Modifier les informations</button>}
        {etudiant.niveau !== "C1" && <button onClick={() => setPassage(true)}>⬆️ Niveau supérieur</button>}
      </div>
      {edit && (
        <form className="card" onSubmit={enregistrerEdit}>
          <h3 style={{ marginTop: 0 }}>Modifier les informations</h3>
          <div className="row">
            <div><label htmlFor="ed-nom">Nom complet</label><input id="ed-nom" required value={edit.nom} onChange={(e) => setEdit({ ...edit, nom: e.target.value })} /></div>
            <div><label htmlFor="ed-tel">Téléphone</label><input id="ed-tel" type="tel" inputMode="tel" value={edit.telephone} onChange={(e) => setEdit({ ...edit, telephone: e.target.value })} /></div>
          </div>
          <div className="row">
            <div><label htmlFor="ed-mail">E-mail</label><input id="ed-mail" type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
            <div><label htmlFor="ed-ville">Ville</label><input id="ed-ville" value={edit.ville} onChange={(e) => setEdit({ ...edit, ville: e.target.value })} /></div>
          </div>
          <div className="row">
            <div><label htmlFor="ed-cl">Classe</label><input id="ed-cl" value={edit.classe} onChange={(e) => setEdit({ ...edit, classe: e.target.value })} /></div>
          </div>
          <p className="muted" style={{ margin: "8px 0 0" }}>Le matricule ne change jamais. Pour changer de niveau, utilise « Passer au niveau supérieur ».</p>
          <div className="actions" style={{ marginTop: 12 }}>
            <button className="primary" disabled={busy}>Enregistrer</button>
            <button type="button" onClick={() => setEdit(null)}>Annuler</button>
          </div>
        </form>
      )}
      {code && (
        <p className="muted">
          Accès en ligne : matricule <b>{etudiant.matricule}</b> · code <b>{code}</b>{" "}
          <button className="small" onClick={envoyerAcces}>Envoyer ses accès</button>{" "}
          <button className="small" onClick={renouveler}>Nouveau code</button>
        </p>
      )}
          {st.data && st.data.parcours.length > 1 && (
            <p className="fiche-parcours">Parcours : {st.data.parcours.map((p) => `${p.niveau}${p.classe ? ` (${p.classe})` : ""}`).join(" → ")}</p>
          )}
        </>
      )}
      {onglet === "finances" && (!st.data ? <Loading state={st} /> : (
        <>
          <h3 className="fiche-titre">Échéancier</h3>
          {st.data.trs.length ? (
            <div className="lignes">
              {st.data.trs.map((t) => {
                const pct = t.montant_du > 0 ? Math.min(100, Math.round(((t.paye || 0) / t.montant_du) * 100)) : 100;
                return (
                  <div className="ligne" key={t.id}>
                    <div className="ligne-top">
                      <div><b>{TYPE[t.type]} · T{t.numero}</b> <span className="muted">· {t.niveau}</span></div>
                      <Badge def={STAT[t.statut]} />
                    </div>
                    <div className="ligne-mid">
                      <span>Échéance <b>{fdate(t.date_limite)}</b></span>
                      <span><b>{fcfa(t.paye)}</b> <span className="muted">sur {fcfa(t.montant_du)}</span></span>
                    </div>
                    <div className="mini-bar"><i style={{ width: pct + "%" }} /></div>
                    <div className="actions">
                      <button className="small" onClick={() => ouvrirTr(t)}>Modifier</button>
                      <button className="small danger" disabled={busy} onClick={() => supprimerFrais(t)}>Supprimer</button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : <p className="muted">Aucun frais défini.</p>}

          {tr && (
            <form className="card" onSubmit={enregistrerTr}>
              <h3 style={{ marginTop: 0 }}>Modifier : {tr.label}</h3>
              <div className="row">
                <div><label htmlFor="tr-m">Montant dû (FCFA)</label><input id="tr-m" type="number" min={tr.min} step="500" required value={tr.montant} onChange={(e) => setTr({ ...tr, montant: e.target.value })} /></div>
                <div><label htmlFor="tr-d">Date d'échéance</label><input id="tr-d" type="date" required value={tr.date} onChange={(e) => setTr({ ...tr, date: e.target.value })} /></div>
              </div>
              {tr.min > 0 && <p className="muted" style={{ margin: "8px 0 0" }}>Minimum : {fcfa(tr.min)} (déjà payé ou en attente de validation).</p>}
              <div className="actions" style={{ marginTop: 12 }}>
                <button className="primary" disabled={busy}>Enregistrer</button>
                <button type="button" onClick={() => setTr(null)}>Annuler</button>
              </div>
            </form>
          )}

          <details className="fiche-details">
            <summary>＋ Définir de nouveaux frais</summary>
            <p className="muted" style={{ marginTop: 10 }}>Si des frais de même nature existent déjà pour ce niveau et qu'aucun paiement n'y est rattaché, ils sont remplacés par les nouveaux.</p>
            <NouveauxFrais etudiantId={etudiant.id} niveau={etudiant.niveau} onCreated={refresh} />
          </details>

          <h3 className="fiche-titre">Encaissements</h3>
          {st.data.encs.length ? (
            <div className="lignes">
              {st.data.encs.map((c) => (
                <div className="ligne" key={c.id}>
                  <div className="ligne-top">
                    <div>{c.numero_recu ? <b>{c.numero_recu}</b> : <span className="muted">Sans n° de reçu</span>}</div>
                    {c.statut === "valide" && <Badge def={["Validé", "ok"]} />}
                    {c.statut === "en_attente" && <Badge def={["À valider", "warn"]} />}
                    {c.statut === "rejete" && <Badge def={["Rejeté", "bad"]} />}
                  </div>
                  <div className="ligne-mid">
                    <span className="ligne-montant">{fcfa(c.montant)}</span>
                    <span className="muted">{TYPE[c.tranches.frais.type]} T{c.tranches.numero} · {fdate(c.date_paiement)}</span>
                  </div>
                  {(c.mode_paiement || c.reference_banque) && <div className="muted">{[c.mode_paiement ? modeLabel(c.mode_paiement) : "", c.reference_banque || ""].filter(Boolean).join(" · ")}</div>}
                  {c.statut === "rejete" && c.motif && <div className="muted">Motif : {c.motif}</div>}
                  <div className="actions">
                    {c.statut === "valide" && <button className="small" onClick={() => run(() => telechargerRecu(c.id))}>Reçu PDF</button>}
                    {c.statut === "valide" && c.numero_recu && <button className="small" onClick={() => envoyerRecuWhatsApp(c)}>📲 WhatsApp</button>}
                    {c.bordereau_path && <button className="small" onClick={() => openBordereau(c.bordereau_path)}>Bordereau</button>}
                    {c.statut === "valide" && <button className="small danger" onClick={() => annuler(c.id)}>Annuler</button>}
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="muted">Aucun encaissement.</p>}
        </>
      ))}
      {onglet === "resultats" && <Resultats etudiant={etudiant} />}
      {onglet === "historique" && <HistoriqueEtudiant etudiant={etudiant} />}
      {onglet === "parametres" && (
        <>
      <div className="fiche-etats">
        <div className="etat">
          <div><b>Résultats</b><span className="muted">{etudiant.resultats_bloques ? "Masqués dans l'espace étudiant (frais dus)" : "Visibles dans l'espace étudiant"}</span></div>
          <button className={"small" + (etudiant.resultats_bloques ? " primary" : "")} disabled={busy} onClick={basculerBlocage}>{etudiant.resultats_bloques ? "Débloquer" : "Bloquer"}</button>
        </div>
        <div className="etat">
          <div><b>Comptabilité</b><span className="muted">{etudiant.suspendu ? "Suspendu : frais exclus du tableau de bord et des relances" : "Actif : frais comptés partout"}</span></div>
          <button className={"small" + (etudiant.suspendu ? " primary" : "")} disabled={busy} onClick={basculerSuspension}>{etudiant.suspendu ? "Réintégrer" : "Suspendre"}</button>
        </div>
        <div className="etat">
          <div><b>Invitation à l'examen</b><span className="muted">{etudiant.invitation_autorisee ? "Téléchargeable même avec un reste dû" : "Téléchargeable une fois les frais réglés"}</span></div>
          <button className={"small" + (etudiant.invitation_autorisee ? " primary" : "")} disabled={busy} onClick={basculerInvitation}>{etudiant.invitation_autorisee ? "Reverrouiller" : "Débloquer"}</button>
        </div>
      </div>

      <div className="fiche-danger">
        <button className="small danger" disabled={busy} onClick={supprimerEtudiant}>Supprimer cet étudiant</button>
        <span className="muted" style={{ marginLeft: 10 }}>Possible seulement s'il n'a aucun paiement enregistré.</span>
      </div>
        </>
      )}
      {passage && <PasserNiveau etudiant={etudiant} onClose={() => setPassage(false)} onDone={() => { setPassage(false); onChanged(); onClose(); }} />}
    </Wrap>
  );
}

export default function Etudiants({ onEncaisser }) {
  const st = useLoad(async () => {
    const [etus, frais] = await Promise.all([
      q(sb.from("etudiants").select("*").order("nom")),
      q(sb.from("v_frais").select("*")),
    ]);
    return { etus, frais };
  }, []);
  const [search, setSearch] = useState("");
  const [classe, setClasse] = useState("");
  const [filtre, setFiltre] = useState("tous");
  const [panneau, setPanneau] = useState(null); // null | "ajout" | "import"
  const [sel, setSel] = useState({});
  const notifier = useToast();
  const [runGroupe, busyGroupe] = useAction();
  // La fiche s'ouvre dans sa propre page, avec un lien (#etudiant=<id>) : le bouton Retour du navigateur ferme la fiche.
  const lireHash = () => (window.location.hash.match(/^#etudiant=([\w-]+)/) || [])[1] || null;
  const [openId, setOpenId] = useState(lireHash);
  useEffect(() => {
    const sync = () => setOpenId(lireHash());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const ouvrir = (e) => { window.location.hash = "etudiant=" + e.id; };
  const fermer = () => { if (window.location.hash) window.history.pushState(null, "", window.location.pathname + window.location.search); setOpenId(null); window.scrollTo(0, 0); };

  if (!st.data) return <Loading state={st} />;
  const open = openId ? st.data.etus.find((e) => e.id === openId) : null;
  if (open) return <Detail key={open.id} page etudiant={open} onClose={fermer} onChanged={st.reload} onEncaisser={onEncaisser} />;

  const byE = {};
  st.data.frais.forEach((f) => (byE[f.etudiant_id] ||= []).push(f));
  const classes = [...new Set(st.data.etus.map((e) => e.classe).filter(Boolean))].sort();
  const etat = (e) => {
    const fr = byE[e.id] || [];
    if (!fr.length) return "sans";
    if (fr.some((f) => f.solde - f.a_valider > 0)) return "impayes";
    if (fr.some((f) => f.a_valider > 0)) return "avalider";
    return "soldes";
  };
  const base = st.data.etus.filter(
    (e) => (e.nom + " " + e.matricule).toLowerCase().includes(search.toLowerCase()) && (!classe || e.classe === classe)
  );
  const compte = (k) => base.filter((e) => etat(e) === k).length;
  const FILTRES = [["tous", "Tous", base.length], ["impayes", "Reste à payer", compte("impayes")], ["avalider", "À valider", compte("avalider")], ["soldes", "Soldés", compte("soldes")]];
  const list = filtre === "tous" ? base : base.filter((e) => etat(e) === filtre);

  const ids = Object.keys(sel).filter((k) => sel[k]);
  const toutSel = list.length > 0 && list.every((e) => sel[e.id]);
  const groupe = (champs, texte, confirmation) => {
    if (!ids.length) return;
    if (confirmation && !window.confirm(`${texte} pour ${ids.length} étudiant(s) ?`)) return;
    runGroupe(async () => {
      await q(sb.from("etudiants").update(champs).in("id", ids));
      notifier(`${texte} : ${ids.length} étudiant(s) mis à jour.`);
      setSel({});
      st.reload();
    });
  };

  return (
    <>
      <div className="between" style={{ marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Étudiants <span className="muted" style={{ fontSize: ".95rem", fontWeight: 400 }}>({list.length})</span></h2>
        <div className="actions">
          <button className={"small" + (panneau === "ajout" ? " primary" : "")} onClick={() => setPanneau(panneau === "ajout" ? null : "ajout")}>＋ Nouvel étudiant</button>
          <button className={"small" + (panneau === "import" ? " primary" : "")} onClick={() => setPanneau(panneau === "import" ? null : "import")}>Importer un fichier Excel</button>
        </div>
      </div>
      {panneau === "ajout" && <NouvelEtudiant onAdded={() => { st.reload(); setPanneau(null); }} />}
      {panneau === "import" && <ImportEtudiants onDone={() => { st.reload(); setPanneau(null); }} />}
      <div className="row" style={{ marginBottom: 12 }}>
        <input type="search" placeholder="Rechercher un nom ou un matricule…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={classe} onChange={(e) => setClasse(e.target.value)}>
          <option value="">Toutes les classes</option>
          {classes.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="chips" role="tablist">
        {FILTRES.map(([id, label, n]) => (
          <button key={id} role="tab" aria-selected={filtre === id} className={"chip" + (filtre === id ? " on" : "")} onClick={() => setFiltre(id)}>{label} <b>{n}</b></button>
        ))}
      </div>

      {!list.length && <p className="muted">Aucun étudiant.</p>}
      <div className="etu-bar">
        <label className="etu-tout"><input type="checkbox" checked={toutSel} onChange={() => setSel(toutSel ? {} : Object.fromEntries(list.map((e) => [e.id, true])))} /> Tout sélectionner ({list.length})</label>
        {ids.length > 0 && (
          <div className="actions">
            <b>{ids.length} sélectionné(s)</b>
            <button className="small" disabled={busyGroupe} onClick={() => groupe({ resultats_bloques: false }, "Résultats débloqués", true)}>Débloquer les résultats</button>
            <button className="small" disabled={busyGroupe} onClick={() => groupe({ resultats_bloques: true }, "Résultats bloqués", true)}>Bloquer les résultats</button>
            <button className="small" disabled={busyGroupe} onClick={() => groupe({ invitation_autorisee: true }, "Invitation débloquée", true)}>Débloquer l'invitation</button>
            <button className="small" disabled={busyGroupe} onClick={() => groupe({ invitation_autorisee: false }, "Invitation reverrouillée", true)}>Reverrouiller l'invitation</button>
            <button className="small" disabled={busyGroupe} onClick={() => groupe({ suspendu: true }, "Suspendus de la comptabilité", true)}>Suspendre</button>
            <button className="small" disabled={busyGroupe} onClick={() => groupe({ suspendu: false }, "Réintégrés en comptabilité", true)}>Réintégrer</button>
            <button className="small" onClick={() => setSel({})}>Annuler</button>
          </div>
        )}
      </div>
      <div className="etu-grid">
        {list.map((e) => {
          const fr = byE[e.id] || [];
          const du = fr.reduce((n, f) => n + (f.montant_total || 0), 0);
          const paye = fr.reduce((n, f) => n + (f.paye || 0), 0);
          const att = fr.reduce((n, f) => n + (f.a_valider || 0), 0);
          const reste = fr.reduce((n, f) => n + Math.max((f.solde || 0) - (f.a_valider || 0), 0), 0);
          const pct = du > 0 ? Math.min(100, Math.round((paye / du) * 100)) : 0;
          const k = etat(e);
          const statut = { sans: ["Aucun frais", "neutral"], impayes: ["Reste à payer", "bad"], avalider: ["À valider", "warn"], soldes: ["Soldé", "ok"] }[k];
          const initiales = (e.nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
          return (
            <div className={"etu-card" + (e.suspendu ? " susp" : "")} key={e.id} role="button" tabIndex={0} onClick={() => ouvrir(e)} onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && (ev.preventDefault(), ouvrir(e))}>
              <div className="etu-top">
                <input type="checkbox" className="etu-check" aria-label={"Sélectionner " + e.nom} checked={!!sel[e.id]} onClick={(ev) => ev.stopPropagation()} onChange={() => setSel((x) => ({ ...x, [e.id]: !x[e.id] }))} />
                <div className="etu-av" aria-hidden="true">{initiales}</div>
                <div className="etu-id">
                  <b>{e.nom}</b>
                  <span className="muted">{e.matricule} · {e.telephone || "Pas de téléphone"}</span>
                </div>
              </div>
              <div className="etu-tags">
                <Badge def={statut} />
                <Badge>{e.niveau}</Badge>
                {e.classe && <Badge>{e.classe}</Badge>}
                {e.suspendu && <Badge def={["Suspendu", "neutral"]} />}
                {e.resultats_bloques && <Badge def={["Résultats bloqués", "bad"]} />}
                {e.invitation_autorisee && <Badge def={["Invitation débloquée", "ok"]} />}
              </div>
              {fr.length ? (
                <>
                  <div className="etu-fin">
                    <span><span className="muted">Payé</span> <b>{fcfa(paye)}</b> <span className="muted">/ {fcfa(du)}</span></span>
                    <span className={reste > 0 ? "etu-reste" : "etu-ok"}>{reste > 0 ? "Reste " + fcfa(reste) : "✓ Réglé"}</span>
                  </div>
                  <div className="mini-bar"><i style={{ width: pct + "%" }} /></div>
                  {att > 0 && <span className="muted">{fcfa(att)} en attente de validation</span>}
                </>
              ) : <span className="muted">Aucun frais défini.</span>}
              <div className="actions" onClick={(ev) => ev.stopPropagation()}>
                <button className="small" onClick={() => ouvrir(e)}>Ouvrir la fiche</button>
                <button className="small primary" onClick={() => onEncaisser(e.id)}>＋ Encaisser</button>
              </div>
            </div>
          );
        })}
      </div>

    </>
  );
}
