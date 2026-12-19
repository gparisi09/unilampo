import { store } from "../lib/base.mjs";
import { avvisa } from "../lib/avvisi.mjs";

// Promemoria giornaliero: ogni 15 minuti manda la notifica a chi l'ha chiesta per quest'ora e questo giorno,
// solo se quel giorno c'è qualcosa da fare. L'indice "promemoria/i/<codice>" lo aggiorna /api/dati.
export default async () => {
  const now = new Date(), ora = now.toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hour12: false });
  const [hh, mm] = ora.split(":").map(Number), slot = String(hh).padStart(2, "0") + ":" + String(Math.floor(mm / 15) * 15).padStart(2, "0");
  const giorno = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  const dow = new Date(giorno + "T12:00:00Z").getUTCDay();
  const st = store("promemoria");
  const lista = ((await st.list({ prefix: "i/" }).catch(() => ({ blobs: [] }))).blobs) || [];
  for (const x of lista) {
    const p = await st.get(x.key, { type: "json" }).catch(() => null);
    if (!p || !p.on || p.ora !== slot || !(p.giorni || []).includes(dow) || p.inviato === giorno) continue;
    const uid = x.key.slice(2), testo = messaggio(p.riassunto || [], giorno);
    p.inviato = giorno; await st.setJSON(x.key, p);
    if (testo) await avvisa(uid, "UniLampo · oggi", testo, "/").catch(() => {});
  }
};
function messaggio(materie, giorno) {
  const gg = (d) => d ? Math.round((Date.parse(d + "T12:00:00Z") - Date.parse(giorno + "T12:00:00Z")) / 864e5) : null;
  const m = materie.map((x) => ({ ...x, g: gg(x.esame) })).filter((x) => x.daLeggere || x.due)
    .sort((a, b) => ((a.g ?? 999) < 0 ? 999 : a.g ?? 999) - ((b.g ?? 999) < 0 ? 999 : b.g ?? 999))[0];
  if (!m) return "";
  const cap = m.daLeggere ? Math.min(m.daLeggere, Math.max(1, Math.ceil(m.daLeggere / Math.max(1, (m.g ?? 10) - 3)))) : 0;
  const pezzi = [];
  if (cap) pezzi.push(cap === 1 ? "1 capitolo" : cap + " capitoli");
  if (m.due) pezzi.push(m.due === 1 ? "1 domanda da ripassare" : m.due + " domande da ripassare");
  return `Oggi: ${pezzi.join(" e ")} di ${m.nome}.` + (m.g != null && m.g >= 0 ? (m.g === 0 ? " L'esame è oggi: in bocca al lupo!" : m.g === 1 ? " Esame domani 💪" : ` Esame tra ${m.g} giorni 💪`) : "");
}
export const config = { schedule: "*/15 * * * *" };
