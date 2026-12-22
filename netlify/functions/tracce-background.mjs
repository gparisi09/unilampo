import { store, uidOk, idOk, registraSpesa } from "../lib/base.mjs";
import { chiedi, leggiJSON } from "../lib/claude.mjs";
import { ECONOMICO } from "../lib/regole.mjs";
import { assembla } from "../lib/dispensa.mjs";

// Legge le tracce del prof, capisce come chiede e scrive 30 domande nuove nel suo stile,
// prese SOLO dai contenuti delle dispense della studentessa (niente argomenti inventati).
const ISTRUZIONI = `Sei un docente universitario italiano. Ricevi le tracce d'esame degli anni passati di un professore e i contenuti delle dispense di una studentessa per la stessa materia.
1. Capisci lo stile del professore: che argomenti chiede di più, che tipo di domande (definizioni, esercizi con numeri, confronti, grafici, casi pratici), quanto sono difficili.
2. Scrivi 30 domande NUOVE a crocette nello stesso stile: non copiare le tracce; ogni domanda deve basarsi su contenuti presenti nelle dispense.
Ogni domanda: 4 opzioni plausibili, una sola giusta, spiegazione breve (massimo 35 parole) che dice perché è giusta.
"stile": 2-3 frasi semplici rivolte alla studentessa ("Chiede soprattutto…"). "temi": i 3-6 argomenti più chiesti.
Rispondi SOLO con JSON: {"stile": "...", "temi": ["..."], "domande": [{"testo": "...", "opzioni": ["...","...","...","..."], "giusta": 0, "spiegazione": "...", "argomento": "..."}]}`;
const s = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
export default async (req) => {
  let b; try { b = await req.json(); } catch { return; }
  if (!uidOk(b.uid) || !idOk(b.mid)) return;
  const st = store("tracce"), kL = `${b.uid}/${b.mid}/lavoro`;
  try {
    const l = (await st.list({ prefix: `${b.uid}/${b.mid}/t/` }).catch(() => ({ blobs: [] }))).blobs || [];
    let tracce = "";
    for (const x of l) { const t = await st.get(x.key, { type: "json" }).catch(() => null); if (t) tracce += `\n\n=== ${t.titolo} ===\n${t.testo}`; }
    if (!tracce) throw new Error("nessuna");
    let dispense = "";
    for (const cid of b.cids || []) {
      const d = await assembla(b.uid, cid).catch(() => null); if (!d) continue;
      d.argomenti.forEach((a, i) => { const c = d.capitoli[i]; dispense += `\n## ${a.titolo}\n` + (c ? [...(c.paragrafi || []), c.ricorda || "", c.trappola || ""].join("\n") : a.descrizione || ""); });
    }
    if (!dispense) throw new Error("dispense");
    const testo = `Materia: ${s(b.materia, 120)}\n\nTRACCE D'ESAME DEL PROFESSORE:${tracce.slice(0, 40000)}\n\nCONTENUTI DELLE DISPENSE:${dispense.replace(/\[\[[gcru]\|([^\]]*)\]\]/g, "$1").replace(/\[p\.[^\]]*\]|\[\d+\]/g, "").slice(0, 60000)}`;
    let o = null;
    for (let t = 0; t < 2 && !o; t++) {
      try { const r = await chiedi({ modello: ECONOMICO, istruzioni: ISTRUZIONI, testo, max: 9000 }); await registraSpesa("tracce", r.usd, 0, b.uid); o = leggiJSON(r.text); } catch (e) { console.error("tracce", e.message); }
    }
    if (!o) throw new Error("lettura");
    const domande = (Array.isArray(o.domande) ? o.domande : []).map((q) => ({ testo: s(q && q.testo, 400), opzioni: (Array.isArray(q && q.opzioni) ? q.opzioni : []).slice(0, 4).map((x) => s(x, 200)), giusta: Number(q && q.giusta) || 0, spiegazione: s(q && q.spiegazione, 300), argomento: s(q && q.argomento, 80) }))
      .filter((q) => q.testo && q.opzioni.length === 4 && q.giusta >= 0 && q.giusta < 4).slice(0, 30);
    if (domande.length < 5) throw new Error("poche");
    await st.setJSON(`${b.uid}/${b.mid}/sim`, { stile: s(o.stile, 500), temi: (Array.isArray(o.temi) ? o.temi : []).slice(0, 6).map((x) => s(x, 60)), domande, tracce: l.length, data: new Date().toISOString() });
    await st.setJSON(kL, { fine: true, agg: Date.now() });
  } catch (e) {
    await st.setJSON(kL, { fine: false, errore: e.message || "errore", agg: Date.now() });
  }
};
export const config = { path: "/api/tracce-prepara", background: true };
