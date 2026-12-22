import { store, uidOk, puoSpendere, registraSpesa } from "../lib/base.mjs";
import { chiedi, leggiJSON } from "../lib/claude.mjs";
import { ECONOMICO } from "../lib/regole.mjs";
import { conta } from "../lib/statistiche.mjs";

// Legge le foto degli appunti con il modello economico: trascrive fedelmente e dice se una foto si legge male.
const ISTRUZIONI = `Ricevi la foto di una pagina di appunti universitari: scritti a mano, stampati, una slide proiettata o la pagina di un libro.
Trascrivi FEDELMENTE tutto il testo leggibile, nell'ordine di lettura: titoli, elenchi, formule (in testo semplice, es. E = ΔQ% / ΔP%), tabelle (una riga per riga).
Non aggiungere, non riassumere, non correggere il contenuto. Le parti che non si leggono segnale come [illeggibile].
"leggibile" è false se la foto è sfocata, tagliata, troppo scura o se più di qualche parola non si legge; in "nota" spiega in breve cosa non va (es. "sfocata in basso").
Rispondi SOLO con JSON: {"testo": "...", "leggibile": true, "nota": ""}`;
export default async (req) => {
  let b; try { b = await req.json(); } catch { return; }
  if (!uidOk(b.uid) || !/^[a-z0-9]{6,20}$/.test(String(b.lotto || ""))) return;
  const st = store("foto"), lista = (Array.isArray(b.quali) ? b.quali : []).map(Number).filter((n) => n >= 1 && n <= 30);
  const coda = lista.slice(), lavora = async () => {
    while (coda.length) {
      const n = coda.shift(), kImg = `${b.uid}/${b.lotto}/img/${n}`, kR = `${b.uid}/${b.lotto}/r/${n}`;
      const img = await st.get(kImg).catch(() => null);
      if (!img) continue;
      if (!(await puoSpendere(0.004, b.uid)).ok) { await st.setJSON(kR, { errore: "tetto", leggibile: false }); continue; }
      let ris = null;
      for (let t = 0; t < 2 && !ris; t++) {
        try {
          const r = await chiedi({ modello: ECONOMICO, istruzioni: ISTRUZIONI, max: 3500, testo: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: img } }, { type: "text", text: "Trascrivi questa pagina." }] });
          await registraSpesa("foto", r.usd, 0, b.uid);
          const o = leggiJSON(r.text);
          ris = { testo: String(o.testo || "").slice(0, 20000), leggibile: o.leggibile !== false, nota: String(o.nota || "").slice(0, 160) };
        } catch (e) { console.error("foto", n, e.message, e.status || ""); }
      }
      await st.setJSON(kR, ris || { errore: "lettura", leggibile: false, nota: "Non sono riuscito a leggerla" });
      if (ris) { await st.delete(kImg).catch(() => {}); await conta("foto"); }
    }
  };
  await Promise.all([lavora(), lavora(), lavora()]);
};
export const config = { path: "/api/foto-leggi", background: true };
