import { json } from "../lib/base.mjs";
import { esegui } from "../lib/passi.mjs";
import { conta } from "../lib/statistiche.mjs";

// Un passaggio alla volta, chiamato dall'app (approfondimenti, orale, e come riserva se il background non parte).
export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: "bad" }, 400); }
  const r = await esegui(b);
  if (b && b.passo === "orale" && r.ok) { const j = await r.clone().json().catch(() => null); if (j && j.dato && j.dato.fine) await conta("orale"); }
  return r;
};
export const config = { path: "/api/genera" };
