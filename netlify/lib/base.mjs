import { getStore } from "@netlify/blobs";
import { randomUUID, createHash, timingSafeEqual } from "node:crypto";
import { TETTO_GIORNO, TETTO_STUDENTE_GIORNO } from "./regole.mjs";

// Archivio (Netlify Blobs). Nelle prove in locale si usa una memoria finta.
// Lettura "forte": quello che è appena stato scritto si legge subito (serve ai passaggi in parallelo).
export const store = (nome) => (globalThis.__memStore ? globalThis.__memStore(nome) : getStore({ name: nome, consistency: "strong" }));

export const json = (o, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export const uidOk = (u) => /^u[a-z0-9]{8,30}$/.test(String(u || ""));
export const idOk = (u) => /^[a-z0-9-]{4,60}$/.test(String(u || ""));
export const oggi = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });

export async function sha(testo) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(testo)));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

// Interruttore AI: spento di default. Si accende solo con il PIN (variabile UNILAMPO_PIN su Netlify).
// Conta solo la chiave dell'utente: se manca, Netlify metterebbe la sua (AI Gateway, pagata in crediti Netlify) e qui la ignoriamo.
export const chiavePropria = () => !!process.env.ANTHROPIC_API_KEY && !/netlify/i.test(process.env.ANTHROPIC_BASE_URL || "");
export async function aiAccesa() {
  if (!chiavePropria()) return false;
  const c = await store("config").get("ai", { type: "json" }).catch(() => null);
  return !!(c && c.accesa === true);
}

// Spesa del giorno, in dollari, calcolata dai token davvero usati.
// Ogni chiamata pagata lascia una voce a sé nello store "spesa", con tutto scritto nel nome:
//   conto/<giorno>/<impronta dello studente>/<voce>/<microdollari>/<ricerche>/<id casuale>
// e il totale si somma dai nomi. Prima si rileggeva e riscriveva un solo blob al giorno: con 4 passaggi
// in parallelo due scritture potevano cancellarsi a vicenda e la spesa contata restava sotto quella vera.
// Le voci non si riscrivono mai, quindi non si perdono. Il blob del formato di prima si legge e si somma ancora.
// L'impronta è un hash: dal nome della voce non si risale al codice dello studente.
const tondo = (x) => Math.round(x * 1e5) / 1e5;
const improntaSpesa = async (uid) => (uidOk(uid) ? (await sha("spesa|" + uid)).slice(0, 16) : "nessuno");

// { usd, voci: { passo: { chiamate, usd, ricerche } }, studente: spesa dello studente uid }.
// Se l'archivio non risponde l'errore sale: chi controlla il tetto si ferma invece di spendere alla cieca.
export async function spesaDel(giorno, uid = "") {
  const st = store("spesa"), voci = {}, mia = await improntaSpesa(uid);
  let usd = 0, studente = 0;
  const somma = (voce, chiamate, u, ricerche) => {
    const v = voci[voce] || (voci[voce] = { chiamate: 0, usd: 0, ricerche: 0 });
    v.chiamate += chiamate; v.usd = tondo(v.usd + u); v.ricerche += ricerche; usd += u;
  };
  const vecchio = await st.get(giorno, { type: "json" }).catch(() => null);
  if (vecchio) for (const [k, v] of Object.entries(vecchio.voci || {})) somma(k, v.chiamate || 0, v.usd || 0, v.ricerche || 0);
  const l = await st.list({ prefix: `conto/${giorno}/` });
  for (const x of l.blobs || []) {
    const [, , imp, voce, micro, ric] = x.key.split("/"), u = (Number(micro) || 0) / 1e6;
    somma(voce, 1, u, Number(ric) || 0);
    if (uidOk(uid) && imp === mia) studente += u;
  }
  return { usd: tondo(usd), voci, studente: tondo(studente) };
}

export async function registraSpesa(voce, usd, ricerche = 0, uid = "") {
  const micro = Math.max(0, Math.round((Number(usd) || 0) * 1e6));
  const nome = String(voce || "").replace(/[^A-Za-z0-9]/g, "") || "altro";
  const ric = Math.max(0, Math.round(Number(ricerche) || 0));
  const k = `conto/${oggi()}/${await improntaSpesa(uid)}/${nome}/${micro}/${ric}/${randomUUID()}`;
  // Se la scrittura fallisce non si butta il risultato già pagato: si segnala nei log di Netlify.
  await store("spesa").set(k, "1").catch((e) => console.error("spesa non registrata", nome, micro, e.message));
}

// Tetti del giorno. L'extra aggiunto dal pannello alza sia il tetto di tutti sia quello di ogni studente.
async function extraOggi() {
  const x = await store("config").get("extra/" + oggi(), { type: "json" }).catch(() => null);
  return (x && x.usd) || 0;
}
export async function tettoOggi() {
  return Math.round((TETTO_GIORNO + (await extraOggi())) * 100) / 100;
}
// Si può spendere "stima" dollari? Controlla il tetto di tutti e, se c'è il codice, quello dello studente.
// Oltre uno dei due la risposta è la stessa ("tetto"): l'app mostra la pausa e il controllore riprende domani.
export async function puoSpendere(stima, uid = "") {
  const extra = await extraOggi();
  const tetto = Math.round((TETTO_GIORNO + extra) * 100) / 100, suo = Math.round((TETTO_STUDENTE_GIORNO + extra) * 100) / 100;
  let g;
  try { g = await spesaDel(oggi(), uid); } catch (e) { console.error("spesa non leggibile", e.message); return { ok: false, speso: 0, tetto }; }
  const ok = g.usd + stima <= tetto && (!uidOk(uid) || g.studente + stima <= suo);
  return { ok, speso: g.usd, tetto };
}

// PIN del pannello. I tentativi si contano nell'archivio (store "config", chiavi pin/<giorno>/<impronta dell'IP>/<id>)
// e non nella memoria della funzione: Netlify avvia più copie della funzione e ognuna aveva il suo conteggio,
// che ripartiva da zero a ogni avvio. In un giorno: al massimo PIN_MAX_IP tentativi per indirizzo e PIN_MAX_TUTTI
// in tutto, anche contro chi cambia indirizzo. Il PIN giusto azzera i tentativi di quell'indirizzo.
const PIN_MAX_IP = 8, PIN_MAX_TUTTI = 50;
export async function controllaPin(req, pin) {
  const giusto = process.env.UNILAMPO_PIN;
  if (!giusto) return "nopin";
  const st = store("config"), base = `pin/${oggi()}/`;
  const ip = req.headers.get("x-nf-client-connection-ip") || "x", mio = base + (await sha("pin|" + ip)).slice(0, 16) + "/";
  const conta = async () => {
    const l = (await st.list({ prefix: base })).blobs || [];
    return { tutti: l.length, suoi: l.filter((x) => x.key.startsWith(mio)).length };
  };
  try {
    let n = await conta();
    if (n.suoi >= PIN_MAX_IP || n.tutti >= PIN_MAX_TUTTI) return "troppi";
    // Il tentativo si segna PRIMA del confronto e poi si ricontrolla: anche molte richieste partite insieme
    // vengono contate tutte, e quelle oltre il limite non arrivano al confronto.
    await st.set(mio + randomUUID(), "1");
    n = await conta();
    if (n.suoi > PIN_MAX_IP || n.tutti > PIN_MAX_TUTTI) return "troppi";
  } catch (e) { console.error("pin", e.message); return "troppi"; }
  // Confronto a tempo costante: il tempo di risposta non dice quante cifre iniziali sono giuste.
  const a = createHash("sha256").update(String(pin || "")).digest(), b = createHash("sha256").update(String(giusto)).digest();
  if (!timingSafeEqual(a, b)) return "pin";
  const l = (await st.list({ prefix: mio }).catch(() => ({ blobs: [] }))).blobs || [];
  await Promise.all(l.map((x) => st.delete(x.key).catch(() => {})));
  return "";
}
