import { sb, q } from "../supabase.js";
import { fcfa, fdate, TYPE } from "../utils.js";
import { Badge, Loading, useLoad } from "../components/ui.jsx";

// Contrôle des données : repère les incohérences avant qu'elles ne se voient côté étudiant.
export default function Controle({ onGo }) {
  const st = useLoad(async () => {
    const [etus, frais, trs] = await Promise.all([
      q(sb.from("etudiants").select("id, nom, matricule, telephone, classe, niveau, suspendu")),
      q(sb.from("v_frais").select("*")),
      q(sb.from("v_tranches").select("*")),
    ]);
    return { etus, frais, trs };
  }, []);
  if (!st.data) return <Loading state={st} />;

  const { etus, frais, trs } = st.data;
  const actifs = etus.filter((e) => !e.suspendu);
  const nom = Object.fromEntries(etus.map((e) => [e.id, e]));
  const ouvrir = (id) => { window.location.hash = "etudiant=" + id; onGo("etudiants"); };

  // 1. Frais en double : même étudiant, même nature, même niveau
  const groupes = {};
  frais.forEach((f) => { (groupes[`${f.etudiant_id}|${f.type}|${f.niveau}`] ||= []).push(f); });
  const doublons = Object.values(groupes).filter((g) => g.length > 1 && g[0].type !== "rattrapage");

  // 2. Tranches payées au-delà du dû
  const surpaye = trs.filter((t) => t.solde < 0);

  // 3. Total des frais différent de la somme de ses tranches
  const somme = {};
  trs.forEach((t) => { somme[t.frais_id] = (somme[t.frais_id] || 0) + t.montant_du; });
  const ecarts = frais.filter((f) => somme[f.id] !== undefined && somme[f.id] !== f.montant_total);

  // 4. Montants suspects (de 1 à 999 FCFA)
  const suspects = frais.filter((f) => f.montant_total > 0 && f.montant_total < 1000);

  // 5. Étudiants actifs sans frais ou sans téléphone
  const avecFrais = new Set(frais.map((f) => f.etudiant_id));
  const sansFrais = actifs.filter((e) => !avecFrais.has(e.id));
  const sansTel = actifs.filter((e) => !(e.telephone || "").trim());

  const Etu = ({ id, children }) => (
    <button className="link" onClick={() => ouvrir(id)}>{nom[id]?.nom || "Étudiant"}</button>
  );
  const Bloc = ({ titre, aide, items, rendu }) => (
    <div className="card">
      <div className="between">
        <h3 style={{ margin: 0 }}>{titre}</h3>
        <Badge def={[items.length ? `${items.length} à vérifier` : "Rien à signaler", items.length ? "warn" : "ok"]} />
      </div>
      <p className="muted" style={{ margin: "6px 0 0" }}>{aide}</p>
      {items.length > 0 && <ul className="ctrl-liste">{items.map(rendu)}</ul>}
    </div>
  );

  const total = doublons.length + surpaye.length + ecarts.length + suspects.length + sansFrais.length;
  return (
    <>
      <div className="between" style={{ marginBottom: 16 }}>
        <h2 style={{ margin: 0 }}>Contrôle des données</h2>
        <button className="small" onClick={st.reload}>Actualiser</button>
      </div>
      <div className={"card ctrl-resume " + (total ? "warn" : "ok")}>
        {total ? <b>{total} point(s) à vérifier avant de communiquer avec les étudiants.</b> : <b>✓ Aucune anomalie détectée dans les frais et les échéanciers.</b>}
        <span className="muted"> Cliquer sur un nom ouvre sa fiche pour corriger.</span>
      </div>

      <Bloc titre="Frais en double" aide="Même étudiant, même nature de frais et même niveau enregistrés plusieurs fois."
        items={doublons} rendu={(g) => (
          <li key={g[0].id}><Etu id={g[0].etudiant_id} /> — {TYPE[g[0].type]} {g[0].niveau} : {g.map((f) => fcfa(f.montant_total)).join(" et ")}</li>
        )} />
      <Bloc titre="Tranches payées au-delà du dû" aide="Le payé dépasse le montant de la tranche : souvent un montant mal réparti entre deux frais."
        items={surpaye} rendu={(t) => (
          <li key={t.id}><Etu id={t.etudiant_id} /> — {TYPE[t.type]} T{t.numero} : dû {fcfa(t.montant_du)}, payé {fcfa(t.paye)}</li>
        )} />
      <Bloc titre="Total différent de la somme des tranches" aide="Le montant total d'un frais ne correspond pas à l'addition de ses tranches."
        items={ecarts} rendu={(f) => (
          <li key={f.id}><Etu id={f.etudiant_id} /> — {TYPE[f.type]} {f.niveau} : total {fcfa(f.montant_total)}, tranches {fcfa(somme[f.id])}</li>
        )} />
      <Bloc titre="Montants suspects" aide="Frais de moins de 1 000 FCFA (hors 0) : probablement une erreur de saisie."
        items={suspects} rendu={(f) => (
          <li key={f.id}><Etu id={f.etudiant_id} /> — {TYPE[f.type]} {f.niveau} : {fcfa(f.montant_total)}</li>
        )} />
      <Bloc titre="Étudiants actifs sans aucun frais" aide="Aucun frais défini : ils n'apparaissent ni dans les relances ni dans les totaux."
        items={sansFrais} rendu={(e) => (
          <li key={e.id}><Etu id={e.id} /> <span className="muted">· {e.classe || e.niveau}</span></li>
        )} />
      <Bloc titre="Étudiants actifs sans téléphone" aide="Impossible de les relancer par WhatsApp."
        items={sansTel} rendu={(e) => (
          <li key={e.id}><Etu id={e.id} /> <span className="muted">· {e.classe || e.niveau}</span></li>
        )} />
    </>
  );
}
