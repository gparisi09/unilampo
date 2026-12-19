import { store } from "./base.mjs";

// Unisce i dati di un codice (da) dentro un altro (a), senza cancellare niente:
// i dati del codice "da" restano dove sono, se ne fa una copia dentro "a".
// Serve quando una persona entra con Google su un telefono che aveva già un suo codice con dei dati.
const copiaPrefisso = async (nome, da, a, mappa = (k) => k) => {
  const st = store(nome), l = (await st.list({ prefix: da + "/" }).catch(() => ({ blobs: [] }))).blobs || [];
  for (const x of l) {
    const nuova = mappa(a + x.key.slice(da.length));
    if (!nuova) continue;
    const v = await st.get(x.key).catch(() => null);
    if (v != null && !(await st.get(nuova).catch(() => null))) await st.set(nuova, v);
  }
};
export async function unisci(da, a) {
  const U = store("utenti");
  const B = (await U.get(da, { type: "json" }).catch(() => null)) || {};
  const A = (await U.get(a, { type: "json" }).catch(() => null)) || { uid: a, materie: [], caricamenti: [], risposte: {}, orali: [] };
  A.uid = a; A.materie = A.materie || []; A.caricamenti = A.caricamenti || []; A.risposte = A.risposte || {}; A.orali = A.orali || [];
  const mm = {}; // materia di B → materia di A (stesso nome = stessa materia)
  for (const m of B.materie || []) {
    const gia = A.materie.find((x) => String(x.nome).trim().toLowerCase() === String(m.nome).trim().toLowerCase());
    if (gia) { mm[m.id] = gia.id; if (!gia.esame && m.esame) gia.esame = m.esame; }
    else { const id = A.materie.some((x) => x.id === m.id) ? m.id + "b" : m.id; A.materie.push({ ...m, id }); mm[m.id] = id; }
  }
  let dispense = 0;
  for (const c of B.caricamenti || []) {
    if (A.caricamenti.some((x) => x.id === c.id)) continue;
    A.caricamenti.push({ ...c, materiaId: mm[c.materiaId] || c.materiaId }); dispense++;
  }
  for (const [q, r] of Object.entries(B.risposte || {})) if (!A.risposte[q]) A.risposte[q] = r;
  A.orali = A.orali.concat((B.orali || []).map((o) => ({ ...o, mid: mm[o.mid] || o.mid })));
  if (B.simulazioni) A.simulazioni = (A.simulazioni || []).concat(B.simulazioni.map((s) => ({ ...s, mid: mm[s.mid] || s.mid }))).slice(-60);
  if (B.letti) A.letti = { ...B.letti, ...(A.letti || {}) };
  if (B.gruppi) { A.gruppi = A.gruppi || []; for (const g of B.gruppi) if (!A.gruppi.some((x) => x.gid === g.gid)) A.gruppi.push(g); }
  if (B.condivisioni) A.condivisioni = (A.condivisioni || []).concat(B.condivisioni);
  if (!A.nome && B.nome) A.nome = B.nome;
  if (!A.promemoria && B.promemoria) A.promemoria = B.promemoria;
  A.agg = Date.now();
  // dispense, testi, pezzi, avanzamento e notifiche: copia dei file del vecchio codice
  for (const nome of ["dispense", "testi", "pezzi", "lavori"]) await copiaPrefisso(nome, da, a);
  await copiaPrefisso("tracce", da, a, (k) => { const p = k.split("/"); if (p.length > 1 && mm[p[1]]) p[1] = mm[p[1]]; return p.join("/"); });
  const N = store("notifiche"), nb = (await N.get(da, { type: "json" }).catch(() => null)) || [], na = (await N.get(a, { type: "json" }).catch(() => null)) || [];
  if (nb.length) await N.setJSON(a, na.concat(nb.filter((s) => !na.some((x) => x.endpoint === s.endpoint))).slice(-5));
  // gruppi e condivisioni: ora appartengono all'account
  const G = store("gruppi");
  for (const g0 of B.gruppi || []) {
    const g = await G.get("g/" + g0.gid, { type: "json" }).catch(() => null); if (!g) continue;
    const io = g.membri.find((m) => m.u === da);
    if (io && !g.membri.some((m) => m.u === a)) io.u = a; else g.membri = g.membri.filter((m) => m.u !== da);
    g.voci.forEach((v) => { if (v.uid === da) v.uid = a; });
    await G.setJSON("g/" + g.gid, g);
  }
  for (const c of B.condivisioni || []) { const s = await G.get("s/" + c.sid, { type: "json" }).catch(() => null); if (s && s.uid === da) { s.uid = a; await G.setJSON("s/" + c.sid, s); } }
  await U.setJSON(a, A);
  return { materie: (B.materie || []).length, dispense };
}
