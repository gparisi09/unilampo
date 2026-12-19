import { store, json, uidOk } from "../lib/base.mjs";
import { segnaAttivo } from "../lib/statistiche.mjs";

// Progressi della studentessa (materie, caricamenti, risposte, orali): un documento per codice.
// Con lo stesso codice si ritrovano su un altro telefono.
export default async (req) => {
  if (req.method === "GET") {
    const uid = new URL(req.url).searchParams.get("uid");
    if (!uidOk(uid)) return json({ error: "bad" }, 400);
    const d = await store("utenti").get(uid, { type: "json" }).catch(() => null);
    if (d) await segnaAttivo(uid);
    return json({ data: d });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: "bad" }, 400); }
  if (!uidOk(b.uid)) return json({ error: "bad" }, 400);
  const raw = JSON.stringify(b.data || {});
  if (raw.length > 400000) return json({ error: "troppo" }, 413);
  await store("utenti").set(b.uid, raw);
  // promemoria giornaliero: indice piccolo per il controllo programmato (ora, giorni, cosa c'è da fare)
  const pr = b.data && b.data.promemoria;
  if (pr && typeof pr === "object") {
    const ip = store("promemoria"), k = "i/" + b.uid, prima = await ip.get(k, { type: "json" }).catch(() => null);
    const ora = /^\d{2}:(00|15|30|45)$/.test(String(pr.ora)) ? pr.ora : "18:30";
    const riassunto = (Array.isArray(b.data.riassunto) ? b.data.riassunto : []).slice(0, 12).map((m) => ({ nome: String(m.nome || "").slice(0, 60), esame: /^\d{4}-\d{2}-\d{2}$/.test(m.esame || "") ? m.esame : null, daLeggere: Math.max(0, Number(m.daLeggere) || 0), due: Math.max(0, Number(m.due) || 0) }));
    await ip.setJSON(k, { on: !!pr.on, ora, giorni: (pr.giorni || []).filter((g) => g >= 0 && g <= 6), riassunto, inviato: prima && prima.inviato || "" });
  }
  await segnaAttivo(b.uid);
  return json({ ok: true });
};
export const config = { path: "/api/dati" };
