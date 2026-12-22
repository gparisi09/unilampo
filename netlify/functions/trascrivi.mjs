import { json, uidOk, aiAccesa, puoSpendere, registraSpesa } from "../lib/base.mjs";
import { urlOpenAI, chiaveOpenAI, voceGatewayOk } from "../lib/openai.mjs";
import { TRASCRIZIONE_MODELLO, USD_TRASCRIZIONE_AL_SECONDO, costoTrascrizione } from "../lib/regole.mjs";
import { conta } from "../lib/statistiche.mjs";

// Trascrive la risposta a voce registrata dal telefono (funziona anche su iPhone).
// L'app manda pezzi da circa 22 secondi (al massimo 32): un pezzo più lungo o più pesante non è dell'app.
const SEC_MAX_PEZZO = 40, BYTE_MAX_PEZZO = 3e6;
export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!chiaveOpenAI()) return json({ error: "off" }, 503);
  // "sec" lo dice il telefono: serve solo al controllo prima della chiamata. Quello che si paga davvero
  // si conta dopo, dai token che OpenAI dichiara nella risposta.
  const url = new URL(req.url), uid = url.searchParams.get("uid") || "", sec = Math.max(1, Math.min(SEC_MAX_PEZZO, Number(url.searchParams.get("sec")) || SEC_MAX_PEZZO));
  if (!uidOk(uid)) return json({ error: "bad" }, 400);
  if (!(await aiAccesa())) return json({ error: "spenta" }, 503);
  const stima = sec * USD_TRASCRIZIONE_AL_SECONDO;
  if (!(await puoSpendere(stima, uid)).ok || !(await voceGatewayOk(stima))) return json({ error: "tetto" }, 429);
  const tipo = (req.headers.get("content-type") || "audio/webm").split(";")[0];
  const buf = await req.arrayBuffer();
  if (!buf.byteLength) return json({ text: "" });
  if (buf.byteLength > BYTE_MAX_PEZZO) return json({ error: "troppo" }, 413);
  const ext = /mp4|m4a|aac/.test(tipo) ? "m4a" : /ogg/.test(tipo) ? "ogg" : /wav/.test(tipo) ? "wav" : "webm";
  const fd = new FormData();
  fd.append("file", new Blob([buf], { type: tipo }), "risposta." + ext);
  fd.append("model", TRASCRIZIONE_MODELLO);
  fd.append("language", "it");
  fd.append("prompt", "Risposta orale di una studentessa universitaria a un esame: termini tecnici della materia.");
  const r = await fetch(urlOpenAI() + "/audio/transcriptions", { method: "POST", headers: { authorization: "Bearer " + process.env.OPENAI_API_KEY }, body: fd });
  if (!r.ok) { console.error("trascrivi", r.status, (await r.text().catch(() => "")).slice(0, 200)); await conta("trascrizioneKo"); return json({ error: "upstream", status: r.status }, 502); }
  const d = await r.json().catch(() => ({}));
  const usd = costoTrascrizione(d.usage) ?? stima;
  await registraSpesa("trascrizione", usd, 0, uid); await conta("trascrizioni");
  return json({ text: String(d.text || "").trim().slice(0, 5000) });
};
export const config = { path: "/api/trascrivi" };
