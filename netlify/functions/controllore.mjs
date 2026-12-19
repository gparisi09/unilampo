import { store, oggi } from "../lib/base.mjs";

// Controllore: ogni 5 minuti cerca le dispense ferme e le fa ripartire da dove si erano fermate.
// I pezzi già pronti non si rifanno (sono salvati), quindi riprendere non costa di nuovo.
// - ferma per un errore o senza segni di vita da 3 minuti: riparte, al massimo 3 volte
// - ferma per il tetto di spesa: riparte il giorno dopo, quando il tetto si azzera
// - AI spenta dal titolare: aspetta
const MAX_RIPRESE = 3;
export default async () => {
  const st = store("lavori"), ora = Date.now(), base = process.env.URL || "";
  if (!base) return;
  let lista = [];
  try { lista = (await st.list()).blobs || []; } catch { return; }
  for (const x of lista) {
    const L = await st.get(x.key, { type: "json" }).catch(() => null);
    if (!L || L.fine || ora - (L.inizio || 0) > 48 * 3600e3) continue;
    const [uid, cid] = x.key.split("/");
    const fermo = !L.errore && ora - (L.agg || 0) > 180000;
    const errore = L.errore && !["spenta", "tetto", "nessuno", "bad"].includes(L.errore) && ora - (L.agg || 0) > 60000;
    const tettoScaduto = L.errore === "tetto" && L.giorno && L.giorno !== oggi();
    if (!(fermo || errore || tettoScaduto)) continue;
    if (!tettoScaduto && (L.riprese || 0) >= MAX_RIPRESE) continue;
    await fetch(base + "/api/prepara", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ uid, cid, materia: L.materia || "", ripresa: true }) }).catch(() => {});
  }
};
export const config = { schedule: "*/5 * * * *" };
