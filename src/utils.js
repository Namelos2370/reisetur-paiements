const nf = new Intl.NumberFormat("fr-FR");

export const fcfa = (n) => nf.format(Number(n || 0)) + " FCFA";
export const nombre = (n) => nf.format(Number(n || 0));

export const fdate = (d) =>
  d
    ? new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

export const fdatetime = (d) => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

export const today = () => new Date().toISOString().slice(0, 10);

export const TYPE = { inscription: "Inscription", scolarite: "Scolarité", rattrapage: "Rattrapage" };

export const STAT = {
  payee: ["Payée", "ok"],
  en_retard: ["En retard", "bad"],
  partielle: ["Partielle", "warn"],
  en_attente: ["En attente", "neutral"],
};

export const GLOBAL = {
  solde: ["Soldé", "ok"],
  rien_paye: ["Rien payé", "neutral"],
  tranche_1_payee: ["Tranche 1 payée", "warn"],
};

export function friendly(e) {
  const m = e?.message || String(e);
  if (/valid JavaScript MIME type|dynamically imported module|Importing a module script failed/i.test(m)) return "Le site vient d'être mis à jour : recharge la page (tire l'écran vers le bas ou ferme et rouvre) puis réessaie.";
  if (e?.code === "23505") {
    if (m.includes("numero_recu")) return "Ce numéro de reçu existe déjà.";
    if (m.includes("reference_banque")) return "Cette référence bancaire a déjà été validée.";
  }
  if (m.includes("Invalid login")) return "Email ou mot de passe incorrect.";
  return m;
}

// Règle d'échéances : tranche 1 versée au début des cours, tranche 2 deux semaines plus tard.
export function echeancesDepuisDebut(debut) {
  if (!debut) return { d1: "", d2: "" };
  const d = new Date(debut + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 14);
  return { d1: debut, d2: d.toISOString().slice(0, 10) };
}

// ---- Rappels (note PDF et WhatsApp) : mêmes montants, même date limite ----
export const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const dansJours = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); };

// Date limite affichée sur les notes et les WhatsApp : réglable dans « Relances » (mémorisée sur cet appareil).
// Par défaut : 7 jours à partir d'aujourd'hui.
const CLE_LIMITE = "reisetur_limite_rappel";
let limiteDefaut = null; // prochaine échéance à venir (calculée au chargement des relances)
export const proposerLimite = (v) => { limiteDefaut = v; };
export function limiteRappel() {
  try {
    const v = localStorage.getItem(CLE_LIMITE);
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= isoLocal(new Date())) return v;
  } catch { /* sans stockage */ }
  return limiteDefaut && limiteDefaut >= isoLocal(new Date()) ? limiteDefaut : dansJours(7);
}
export function fixerLimiteRappel(v) { try { v ? localStorage.setItem(CLE_LIMITE, v) : localStorage.removeItem(CLE_LIMITE); } catch { /* ignore */ } }

// Tranches à réclamer : celles dont l'échéance tombe au plus tard à la date limite des rappels (sinon la prochaine).
export function lignesRappel(lignes) {
  const limite = limiteRappel();
  const echues = lignes.filter((l) => l.date_limite <= limite);
  const dues = echues.length ? echues : [lignes[0]];
  // Une seule ligne par nature de frais (plus de séparation T1 / T2 sur les notes)
  const parType = [];
  dues.forEach((l) => {
    const x = parType.find((y) => y.type === l.type);
    if (x) { x.reste += l.reste; x.partiel = x.partiel || l.partiel; } else parType.push({ ...l });
  });
  return { lignes: parType, total: dues.reduce((s, l) => s + l.reste, 0), limite };
}

export const libelleRappel = (l) =>
  (l.type === "inscription" ? "Frais d'inscription" : l.type === "rattrapage" ? "Frais de rattrapage" : "Frais de scolarité") + (l.partiel ? " (solde)" : "");

// ---- Modes de paiement ----
export const MODES = [
  ["especes", "Espèces (au centre)"],
  ["banque", "Banque (bordereau / virement)"],
  ["orange_money", "Orange Money"],
  ["mtn_momo", "MTN Mobile Money"],
];
export const modeLabel = (m) => (MODES.find(([k]) => k === m) || [null, "Non précisé"])[1];
export const refLabel = (m) =>
  m === "banque" ? "Référence du bordereau bancaire" : m === "orange_money" || m === "mtn_momo" ? "ID de la transaction (SMS de confirmation)" : "Référence (facultatif)";
export const refHint = (m) => (m === "banque" ? "N° inscrit sur le bordereau" : m === "orange_money" || m === "mtn_momo" ? "ex. MP2610241234.AB12" : "");

// Note d'examen : total sur 80 points, virgule décimale (61.5 → « 61,5/80 »)
// Total sur le maximum du barème : déduit des modules quand ils sont connus (75 depuis le 21/11/2026, 80 avant), sinon 80.
export const maxModules = (modules) => (Array.isArray(modules) && modules.length ? modules.reduce((s, m) => s + (m.max || 0), 0) : 0) || 80;
export const noteSur80 = (n, max = 80) => `${String(+n).replace(".", ",")}/${max}`;

// Modules de l'examen final (points maximum). Un module est validé dès 50 % des points.
export const MODULES_EXAMEN = [["Lesen", 15], ["Hören", 15], ["Schreiben", 15], ["Grammatik", 15], ["Sprechen", 15]]; // total 75 (Schreiben = Teil 1 /5 + Teil 2 /10)
// Rattrapage : un module repassé garde son score initial et reçoit { ratt: { pts, max } } (barème propre au rattrapage).
export const RATT_MAX = { Lesen: 12, "Hören": 12, Sprechen: 15 };
export const noteModule = (m) => (m.ratt ? { pts: m.ratt.pts, max: m.ratt.max } : { pts: m.pts, max: m.max });
export const moduleValide = (m) => { const n = noteModule(m); return n.max > 0 && n.pts / n.max >= 0.5; };
export const modulesARepasser = (modules) => (Array.isArray(modules) ? modules : []).filter((m) => !moduleValide(m));
export const fpts = (n) => String(+n).replace(".", ",");

// L'attestation de niveau n'est délivrée que si le niveau est réussi ET que tous les modules sont validés.
export const attestationPossible = (r) => r.statut === "reussi" && modulesARepasser(r.modules).length === 0;

// Bilan d'un examen : un module repassé compte au prorata du barème initial (7/12 sur un module de 15 points = 8,75).
export const pointsEffectifs = (m) => (m.ratt ? (m.ratt.pts * m.max) / m.ratt.max : m.pts);
export function bilanModules(modules) {
  const total = Math.round(modules.reduce((s, m) => s + pointsEffectifs(m), 0) * 100) / 100;
  const max = modules.reduce((s, m) => s + m.max, 0);
  const pct = max ? (total / max) * 100 : 0;
  return { total, max, pct, statut: pct >= 60 ? "reussi" : "echec", mention: pct >= 75 ? "Gut" : pct >= 60 ? "Befriedigend" : "Ungenügend" };
}
