import { store, oggi } from "./base.mjs";

// Statistiche per il pannello: solo conteggi, mai contenuti. Il codice si salva come impronta corta, non in chiaro.
const impronta = (uid) => { let h = 2166136261; for (const c of String(uid)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };

// Segna che questo codice ha usato l'app oggi (e se è la prima volta in assoluto).
export async function segnaAttivo(uid) {
  try {
    const st = store("statistiche"), g = oggi(), k = "attivi/" + g, h = impronta(uid);
    const d = (await st.get(k, { type: "json" }).catch(() => null)) || { u: {}, nuovi: 0 };
    if (d.u[h]) return;
    const visto = await st.get("visti/" + h).catch(() => null);
    if (!visto) { await st.set("visti/" + h, g); d.nuovi = (d.nuovi || 0) + 1; }
    d.u[h] = 1; await st.setJSON(k, d);
  } catch {}
}
// Conta un evento della giornata (dispensa creata, orale, errore, ripresa…).
export async function conta(voce, n = 1) {
  try {
    const st = store("statistiche"), k = "eventi/" + oggi();
    const d = (await st.get(k, { type: "json" }).catch(() => null)) || {};
    d[voce] = (d[voce] || 0) + n; await st.setJSON(k, d);
  } catch {}
}
export async function leggiGiorni(n = 30) {
  const st = store("statistiche"), out = [];
  for (let i = n - 1; i >= 0; i--) {
    const g = new Date(Date.now() - i * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
    const a = (await st.get("attivi/" + g, { type: "json" }).catch(() => null)) || { u: {}, nuovi: 0 };
    const e = (await st.get("eventi/" + g, { type: "json" }).catch(() => null)) || {};
    out.push({ giorno: g, attivi: Object.keys(a.u).length, nuovi: a.nuovi || 0, impronte: Object.keys(a.u), eventi: e });
  }
  return out;
}

// Tempi medi dei passaggi (millisecondi), misurati sul server: servono a stimare quando una dispensa sarà pronta.
export const TEMPI_BASE = { argomenti: 25000, ricerca: 30000, capitolo: 45000, domande: 15000, mappa: 35000, domandeT: 18000, mappaT: 25000 };
export async function leggiTempi() {
  const t = (await store("config").get("tempi", { type: "json" }).catch(() => null)) || {};
  const o = {}; for (const k of Object.keys(TEMPI_BASE)) o[k] = t[k] && t[k].n >= 3 ? Math.round(t[k].media) : TEMPI_BASE[k];
  return o;
}
export async function segnaTempo(passo, ms) {
  try {
    if (!(passo in TEMPI_BASE) || ms < 1500 || ms > 600000) return; // sotto 1,5 s era già pronto: non conta
    const st = store("config"), t = (await st.get("tempi", { type: "json" }).catch(() => null)) || {};
    const x = t[passo] || { media: TEMPI_BASE[passo], n: 0 };
    x.media = x.n ? x.media * 0.8 + ms * 0.2 : ms; x.n++; t[passo] = x;
    await st.setJSON("tempi", t);
  } catch {}
}
// Millisecondi che mancano, dato quanto resta e quanti passaggi corrono insieme.
export function quantoManca(T, P, n, c) {
  const lotti = (k, par) => Math.ceil(Math.max(0, k) / par);
  let ms = 0;
  if (!c.argomenti) ms += T.argomenti;
  const N = n || 8;
  if (P.dispensa) {
    ms += lotti(N - (c.fonti || 0), 4) * T.ricerca;
    ms += lotti(N - (c.capitoli || 0), 4) * (T.capitolo + T.domande);
    if (!c.mappa) ms += T.mappa;
  } else {
    if (P.test) ms += lotti(N - (c.domande || 0), 4) * T.domandeT;
    if (P.mappa && !c.mappa) ms += T.mappaT;
  }
  return ms;
}
