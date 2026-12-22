import { store, json, chiavePropria, aiAccesa, controllaPin, oggi, tettoOggi, spesaDel } from "../lib/base.mjs";
import * as R from "../lib/regole.mjs";
import { chiaveOpenAI, viaGateway } from "../lib/openai.mjs";
import { leggiGiorni } from "../lib/statistiche.mjs";

// Pannello del titolare (/pannello): stato AI, interruttore, spesa e tester. Tutto dietro il PIN.
export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: "bad" }, 400); }
  const e = await controllaPin(req, b.pin);
  if (e) return json({ error: e }, e === "troppi" ? 429 : 403);

  if (b.azione === "interruttore") {
    if (b.accesa === true && !chiavePropria()) return json({ error: "nochiave" }, 409);
    await store("config").setJSON("ai", { accesa: b.accesa === true, quando: new Date().toISOString() });
  }

  if (b.azione === "tetto+") {
    const k = "extra/" + oggi(), x = (await store("config").get(k, { type: "json" }).catch(() => null)) || { usd: 0 };
    if (x.usd + 1 > R.EXTRA_MAX_GIORNO) return json({ error: "maxextra" }, 409);
    await store("config").setJSON(k, { usd: x.usd + 1, quando: new Date().toISOString() });
  }

  // spesa: oggi e ultimi 7 giorni
  const giorni = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
    const g = await spesaDel(d).catch(() => ({ usd: 0, voci: {} }));
    giorni.push({ giorno: d, usd: g.usd, voci: g.voci });
  }
  const og = giorni.find((g) => g.giorno === oggi()) || giorni[giorni.length - 1];

  // tester: solo numeri, mai il contenuto
  const ut = store("utenti"), tester = [];
  try {
    const l = await ut.list();
    for (const x of (l.blobs || []).slice(0, 100)) {
      const d = await ut.get(x.key, { type: "json" }).catch(() => null);
      if (!d) continue;
      const risposte = Object.values(d.risposte || {}).reduce((a, r) => a + (r.ok || 0) + (r.ko || 0), 0);
      // Solo l'inizio del codice: il codice intero apre (e cancella) i dati dello studente, nel pannello basta riconoscerlo.
      tester.push({ codice: x.key.slice(0, 5) + "…", materie: (d.materie || []).length, dispense: (d.caricamenti || []).filter((c) => c.stato === "pronta").length, caricamenti: (d.caricamenti || []).length, risposte, orali: (d.orali || []).length, agg: d.agg || null });
    }
  } catch {}
  tester.sort((a, b) => (b.agg || 0) - (a.agg || 0));

  // chi usa l'app: persone attive (impronte dei codici, mai i codici), nuove, eventi
  const gg = await leggiGiorni(30), unione = (lista) => new Set(lista.flatMap((g) => g.impronte)).size;
  const somma = (lista) => lista.reduce((o, g) => { for (const [k, v] of Object.entries(g.eventi)) o[k] = (o[k] || 0) + v; return o; }, {});
  const uso = {
    oggi: gg[gg.length - 1].attivi, ieri: gg[gg.length - 2].attivi,
    sette: unione(gg.slice(-7)), trenta: unione(gg), nuovi7: gg.slice(-7).reduce((a, g) => a + g.nuovi, 0), nuovi30: gg.reduce((a, g) => a + g.nuovi, 0),
    giorni: gg.map((g) => ({ giorno: g.giorno, attivi: g.attivi, nuovi: g.nuovi })), eventi7: somma(gg.slice(-7)), eventi30: somma(gg),
  };
  const ultimoErrore = await store("config").get("ultimoErrore", { type: "json" }).catch(() => null);
  return json({
    ultimoErrore, uso,
    accesa: await aiAccesa(), chiave: chiavePropria(), chiaveVoce: chiaveOpenAI(), voceGateway: viaGateway(), tetto: await tettoOggi(), tettoBase: R.TETTO_GIORNO, extraMax: R.EXTRA_MAX_GIORNO, oggi: og, giorni, tester,
    regole: { ECONOMICO: R.ECONOMICO, COSTOSO: R.COSTOSO, PREZZI: R.PREZZI, PREZZO_RICERCA: R.PREZZO_RICERCA, MAX_FONTI_PER_ARGOMENTO: R.MAX_FONTI_PER_ARGOMENTO, RICERCHE_PER_ARGOMENTO: R.RICERCHE_PER_ARGOMENTO, MAX_ARGOMENTI: R.MAX_ARGOMENTI },
  });
};
export const config = { path: "/api/pannello" };
