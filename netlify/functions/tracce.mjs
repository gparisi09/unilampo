import { store, json, uidOk, idOk, aiAccesa, puoSpendere } from "../lib/base.mjs";

// Tracce d'esame del prof: testi degli appelli passati (da PDF o foto) e la simulazione nel suo stile.
// GET ?uid&mid: tracce caricate e simulazione pronta. POST azioni: aggiungi, via, prepara.
const s = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
export default async (req) => {
  const st = store("tracce"), url = new URL(req.url);
  if (req.method === "GET") {
    const uid = url.searchParams.get("uid"), mid = url.searchParams.get("mid");
    if (!uidOk(uid) || !idOk(mid)) return json({ error: "bad" }, 400);
    const l = (await st.list({ prefix: `${uid}/${mid}/t/` }).catch(() => ({ blobs: [] }))).blobs || [];
    const tracce = [];
    for (const x of l) { const t = await st.get(x.key, { type: "json" }).catch(() => null); if (t) tracce.push({ id: x.key.split("/").pop(), titolo: t.titolo, caratteri: t.testo.length, data: t.data }); }
    tracce.sort((a, b) => String(a.data).localeCompare(String(b.data)));
    const sim = await st.get(`${uid}/${mid}/sim`, { type: "json" }).catch(() => null);
    const lav = await st.get(`${uid}/${mid}/lavoro`, { type: "json" }).catch(() => null);
    return json({ tracce, sim, lavoro: lav });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad" }, 400); }
  if (!uidOk(b.uid) || !idOk(b.mid)) return json({ error: "bad" }, 400);
  if (b.azione === "aggiungi") {
    const testo = String(b.testo || "").slice(0, 40000);
    if (testo.replace(/\[\[PAGINA \d+\]\]/g, "").trim().length < 80) return json({ error: "corto" }, 400);
    const id = "t" + Date.now().toString(36);
    await st.setJSON(`${b.uid}/${b.mid}/t/${id}`, { titolo: s(b.titolo, 100) || "Traccia d'esame", testo, data: new Date().toISOString() });
    return json({ ok: true, id });
  }
  if (b.azione === "via") {
    if (!/^t[a-z0-9]{4,20}$/.test(String(b.id || ""))) return json({ error: "bad" }, 400);
    await st.delete(`${b.uid}/${b.mid}/t/${b.id}`).catch(() => {});
    return json({ ok: true });
  }
  if (b.azione === "prepara") {
    if (!(await aiAccesa())) return json({ error: "spenta" }, 503);
    if (!(await puoSpendere(0.02, b.uid)).ok) return json({ error: "tetto" }, 429);
    await st.setJSON(`${b.uid}/${b.mid}/lavoro`, { inizio: Date.now(), fine: false, errore: "" });
    const base = process.env.URL || new URL(req.url).origin;
    await fetch(base + "/api/tracce-prepara", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ uid: b.uid, mid: b.mid, materia: s(b.materia, 120), cids: (Array.isArray(b.cids) ? b.cids : []).filter(idOk).slice(0, 12) }) }).catch(() => {});
    return json({ ok: true });
  }
  return json({ error: "azione" }, 400);
};
export const config = { path: "/api/tracce" };
