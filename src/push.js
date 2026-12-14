import { sb } from "./supabase.js";

// Notifications push : abonnement de l'appareil de l'étudiant (le serveur envoie via la fonction « envoyer-push »).
export const pushPossible = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const estIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const estInstallee = () => window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

const b64 = (s) => {
  const p = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};
const enc = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) || (await navigator.serviceWorker.register("/sw.js"));
}

export async function etatPush() {
  if (!pushPossible()) return "indisponible";
  if (Notification.permission === "denied") return "refuse";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  return sub && Notification.permission === "granted" ? "actif" : "inactif";
}

export async function activerPush(matricule, code) {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("permission");
  const { data: cle } = await sb.rpc("push_cle_publique");
  if (!cle) throw new Error("cle");
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cle) });
  const { data, error } = await sb.rpc("push_s_abonner", { p_matricule: matricule, p_code: code, p_endpoint: sub.endpoint, p_p256dh: enc(sub.getKey("p256dh")), p_auth: enc(sub.getKey("auth")) });
  if (error || data !== true) throw new Error("abonnement");
}

export async function desactiverPush(matricule, code) {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return;
  await sb.rpc("push_se_desabonner", { p_matricule: matricule, p_code: code, p_endpoint: sub.endpoint });
  await sub.unsubscribe();
}

// Côté administration : envoie une notification à tous, à une classe ou à un étudiant.
export async function envoyerPush({ titre, message, classe, etudiant_id }) {
  const { data, error } = await sb.functions.invoke("envoyer-push", { body: { titre, message, classe: classe || null, etudiant_id: etudiant_id || null } });
  if (error) throw new Error(error.message || "Échec de l'envoi");
  if (data?.erreur) throw new Error(data.erreur);
  return data;
}
