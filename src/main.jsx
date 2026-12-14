import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

// Après une mise à jour du site, un onglet resté ouvert réclame d'anciens fichiers qui n'existent plus
// (erreur « text/html is not a valid JavaScript MIME type ») : on recharge la page une fois pour récupérer la nouvelle version.
window.addEventListener("vite:preloadError", (e) => {
  try {
    if (sessionStorage.getItem("rt_reload") === "1") return;
    sessionStorage.setItem("rt_reload", "1");
    e.preventDefault();
    window.location.reload();
  } catch { /* sans stockage */ }
});
window.addEventListener("load", () => { try { setTimeout(() => sessionStorage.removeItem("rt_reload"), 4000); } catch { /* sans stockage */ } });

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
