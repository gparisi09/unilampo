import { store, json, uidOk, aiAccesa, puoSpendere } from "../lib/base.mjs";

// Foto degli appunti: si caricano una alla volta (già rimpicciolite dal telefono), poi le legge foto-background.
// GET: a che punto è la lettura di un gruppo di foto (testo, e se una foto è poco leggibile).
const lottoOk = (x) => /^[a-z0-9]{6,20}$/.test(String(x || ""));
export const MAX_FOTO = 30;
export default async (req) => {
  const url = new URL(req.url), st = store("foto");
  if (req.method === "GET") {
    const uid = url.searchParams.get("uid"), lotto = url.searchParams.get("lotto"), tot = Math.min(MAX_FOTO, Number(url.searchParams.get("totale")) || 0);
    if (!uidOk(uid) || !lottoOk(lotto)) return json({ error: "bad" }, 400);
    const pagine = [];
    for (let n = 1; n <= tot; n++) {
      const r = await st.get(`${uid}/${lotto}/r/${n}`, { type: "json" }).catch(() => null);
      pagine.push(r ? { n, fatto: true, leggibile: r.leggibile !== false, nota: r.nota || "", testo: r.testo || "", errore: r.errore || "" } : { n, fatto: false });
    }
    return json({ pagine, fatti: pagine.filter((p) => p.fatto).length, totale: tot });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad" }, 400); }
  const n = Number(b.n);
  if (!uidOk(b.uid) || !lottoOk(b.lotto) || !(n >= 1 && n <= MAX_FOTO)) return json({ error: "bad" }, 400);
  if (!(await aiAccesa())) return json({ error: "spenta" }, 503);
  if (!(await puoSpendere(0.004, b.uid)).ok) return json({ error: "tetto" }, 429);
  const img = String(b.img || "").replace(/^data:image\/\w+;base64,/, "");
  if (img.length < 2000 || img.length > 4.5e6) return json({ error: "foto" }, 400);
  await st.set(`${b.uid}/${b.lotto}/img/${n}`, img);
  await st.delete(`${b.uid}/${b.lotto}/r/${n}`).catch(() => {}); // foto rifatta: si rilegge
  return json({ ok: true });
};
export const config = { path: "/api/foto" };
