import { store, json, uidOk } from "../lib/base.mjs";
import { unisci } from "../lib/unisci.mjs";

// Accesso con Google: collega l'account Google al codice dei dati, così chi cambia o perde il telefono ritrova tutto.
// Il token di Google si verifica sul server di Google; si salvano solo l'identificativo dell'account, l'email e il codice.
export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const cliente = process.env.GOOGLE_CLIENT_ID || "";
  if (!cliente) return json({ error: "off" }, 503);
  let b; try { b = await req.json(); } catch { return json({ error: "bad" }, 400); }
  if (!uidOk(b.uid) || typeof b.credential !== "string" || b.credential.length > 4096) return json({ error: "bad" }, 400);
  const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(b.credential)).catch(() => null);
  const t = r && r.ok ? await r.json().catch(() => null) : null;
  if (!t || t.aud !== cliente || !["accounts.google.com", "https://accounts.google.com"].includes(t.iss) || Number(t.exp) * 1000 < Date.now() || !t.sub) return json({ error: "token" }, 401);
  const st = store("account"), k = "g/" + t.sub, ora = new Date().toISOString();
  const gia = await st.get(k, { type: "json" }).catch(() => null);
  const email = t.email_verified === "true" || t.email_verified === true ? String(t.email || "") : "";
  const nome = String(t.given_name || t.name || "").slice(0, 40);
  if (gia && gia.uid) {
    gia.ultimo = ora; if (email) gia.email = email;
    // questo telefono aveva un altro codice: se ci sono dati, si UNISCONO all'account (copia: il vecchio codice resta intatto)
    let unito = null;
    if (gia.uid !== b.uid) {
      const qui = await store("utenti").get(b.uid, { type: "json" }).catch(() => null);
      if (qui && ((qui.materie || []).length || (qui.caricamenti || []).length || Object.keys(qui.risposte || {}).length)) unito = await unisci(b.uid, gia.uid);
      gia.vecchi = [...new Set([...(gia.vecchi || []), b.uid])].slice(-20);
    }
    await st.setJSON(k, gia);
    return json({ uid: gia.uid, email: gia.email || email, nome, nuovo: false, cambia: gia.uid !== b.uid, unito });
  }
  await st.setJSON(k, { uid: b.uid, email, creato: ora, ultimo: ora });
  await st.set("u/" + b.uid, t.sub);
  return json({ uid: b.uid, email, nome, nuovo: true, cambia: false });
};
export const config = { path: "/api/accesso" };
