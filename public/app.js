/* UniLampo · beta — dai tuoi appunti a dispense, test e orale. */
'use strict';
var $ = function (id) { return document.getElementById(id); };
function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
// Segni della dispensa: [[g|..]] giallo, [[c|..]] celeste, [[r|..]] rosa, [[u|..]] sottolineato, [n] fonte.
function marca(t) {
  return esc(t).replace(/\[\[([gcru])\|([^\]]{1,300})\]\]/g, function (m, k, x) { return '<span class="' + { g: 'hl', c: 'hb', r: 'hr', u: 'ul' }[k] + '">' + x + '</span>'; })
    .replace(/\[p\.\s?(\d{1,4})(?:\s?[-–]\s?(\d{1,4}))?\]/g, function (m, a, b) { return '<button type="button" class="pag" data-pag="' + a + '">' + (FONTI_VIS.tipo === 'parte' ? 'parte ' : 'p. ') + a + (b ? '–' + b : '') + '</button>'; })
    .replace(/\[(\d{1,2})\]/g, function (m, n) { var f = (FONTI_VIS.fonti || []).find(function (x) { return x.n === +n; }); return '<button type="button" class="cit" data-fonte="' + n + '">' + (f ? esc(nomeSito(f)) : '[' + n + ']') + '</button>'; });
}
var FONTI_VIS = {};
function nomeSito(f) { var x = f.sito || String(f.url || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0]; return x.length > 22 ? x.slice(0, 21) + '…' : x; }
function toast(t) { var e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('on'); }, 2600); }
function nid(p) { return (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
// Codice dello studente: è la sua unica chiave (legge, scrive e cancella i suoi dati), quindi si crea con il
// generatore casuale sicuro del telefono e non con Math.random, che non è fatto per i segreti.
// 'u' + 16 caratteri a-z0-9; i codici vecchi restano validi (il server accetta da 8 a 30 caratteri).
function nuovoCodice() {
  var a = 'abcdefghijklmnopqrstuvwxyz0123456789', c = 'u', b = new Uint8Array(1);
  while (c.length < 17) { crypto.getRandomValues(b); if (b[0] < 252) c += a[b[0] % 36]; } // 252 = 7 × 36: nessuna lettera più probabile delle altre
  return c;
}
function giorno(d) { var x = d ? new Date(d) : new Date(); return x.toLocaleDateString('sv-SE'); }
function traGiorni(n) { var d = new Date(); d.setDate(d.getDate() + n); return giorno(d); }
function api(url, body, metodo) {
  return fetch(url, body ? { method: metodo || 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { method: metodo || 'GET' })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { j.status = r.status; throw j; } return j; }); });
}

// ---------- stato salvato ----------
var S = (function () { try { return JSON.parse(localStorage.getItem('unilampo') || 'null'); } catch (e) { return null; } })();
var PRIMA_VOLTA = !S || !S.uid; // nessun dato su questo telefono: schermata di benvenuto con accesso Google
if (!S || !S.uid) S = { uid: nuovoCodice(), materie: [], caricamenti: [], risposte: {}, orali: [], creato: new Date().toISOString() };
['materie', 'caricamenti', 'orali'].forEach(function (k) { if (!Array.isArray(S[k])) S[k] = []; });
if (!S.risposte) S.risposte = {};
var syncT = null;
function salva() {
  S.agg = Date.now();
  try { localStorage.setItem('unilampo', JSON.stringify(S)); } catch (e) {}
  clearTimeout(syncT); syncT = setTimeout(function () { api('/api/dati', { uid: S.uid, data: S }).catch(function () {}); }, 1200);
}
// All'avvio prende la versione più recente tra telefono e server.
api('/api/dati?uid=' + S.uid).then(function (r) { if (r.data && (r.data.agg || 0) > (S.agg || 0)) { S = r.data; try { localStorage.setItem('unilampo', JSON.stringify(S)); } catch (e) {} rerender(); } }).catch(function () {});

var DISP = {};
function dispLocale(cid) { if (DISP[cid]) return DISP[cid]; try { var d = JSON.parse(localStorage.getItem('ul-d-' + cid) || 'null'); if (d) DISP[cid] = d; return d; } catch (e) { return null; } }
function dispSalva(cid, d) { DISP[cid] = d; try { localStorage.setItem('ul-d-' + cid, JSON.stringify(d)); } catch (e) {} }
function dispCarica(cid) {
  var loc = dispLocale(cid), cc = S.caricamenti.find(function (k) { return k.id === cid; });
  if (cc && cc.condivisa) return api('/api/gruppi?s=' + cc.condivisa).then(function (r) { cc.tolta = false; dispSalva(cid, r.dispensa); return r.dispensa; }).catch(function (e) { if (e && e.status === 404) cc.tolta = true; return loc; });
  return api('/api/caricamento?uid=' + S.uid + '&cid=' + cid).then(function (r) { dispSalva(cid, r.dispensa); return r.dispensa; }).catch(function () { return loc; });
}

// ---------- AI: stato (costi e regole sono solo nel pannello) ----------
var AI = { accesa: false, maxFonti: 3, maxCaratteri: 60000, letto: false };
function leggiStato() { return api('/api/stato').then(function (r) { r.letto = true; AI = r; return r; }).catch(function () { AI.letto = true; return AI; }); }
function genera(cid, passo, extra) { var c = S.caricamenti.find(function (x) { return x.id === cid; }), m = c && materia(c.materiaId); return api('/api/genera', Object.assign({ uid: S.uid, cid: cid, passo: passo, materia: m ? m.nome : '' }, extra || {})); }
var PAUSA = 'Il generatore è in pausa: le dispense già pronte, i test e il ripasso funzionano. Riprova più tardi.';
function erroreAI(e) {
  if (e && (e.error === 'spenta' || e.error === 'tetto')) return PAUSA;
  if (e && e.error === 'incompleta') return 'Non ho finito: mancano alcune parti. Premi «Riprendi» e completo solo quelle.';
  return 'Si è interrotto a metà: premi «Riprendi» e continuo da dove mi sono fermato.';
}


// ---------- navigazione: 3 sezioni, niente pagine dentro pagine ----------
var cur = { view: 'studia', tab: 'studia' }, VIEWS = ['studia', 'dispensa', 'test', 'orale', 'gruppi'];
var TABOF = { studia: 'studia', dispensa: 'studia', test: 'test', orale: 'orale', gruppi: 'gruppi' };
function mostra(v, arg) {
  if (cur.view === 'orale' && v !== 'orale') fermaOrale();
  cur.view = v; cur.arg = arg; cur.tab = TABOF[v];
  VIEWS.forEach(function (x) { $('v-' + x).classList.toggle('on', x === v); });
  document.querySelectorAll('nav.tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === cur.tab); });
  ({ studia: vStudia, dispensa: vDispensa, test: vTest, orale: vOrale, gruppi: vGruppi })[v](arg);
  window.scrollTo(0, 0);
}
function rerender() { var y = window.scrollY; mostra(cur.view, cur.arg); window.scrollTo(0, y); }
document.querySelectorAll('nav.tabs button').forEach(function (b) { b.addEventListener('click', function () { if (b.dataset.tab === 'test') T = null; mostra(b.dataset.tab); }); });
$('go-home').addEventListener('click', function () { mostra('studia'); });
function sheet(html, onOpen) { $('sheet-in').innerHTML = '<div class="grab"></div>' + html; $('sheet').classList.add('on'); document.body.style.overflow = 'hidden'; if (onOpen) onOpen($('sheet-in')); }
function chiudiSheet() { $('sheet').classList.remove('on'); document.body.style.overflow = ''; }
$('sheet').addEventListener('click', function (e) { if (e.target.hasAttribute('data-close')) chiudiSheet(); });
document.addEventListener('focusin', function (e) { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) document.body.classList.add('kb'); });
document.addEventListener('focusout', function () { setTimeout(function () { if (!/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) document.body.classList.remove('kb'); }, 50); });
var MATITA = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>';

// Materie in alto: le stesse in Studia, Test e Orale.
function materiaCorrente() { if (!S.materie.length) return null; if (!materia(S.ultimaMateria)) S.ultimaMateria = S.materie[0].id; return materia(S.ultimaMateria); }
function barraMaterie(conAggiungi) {
  var m = materiaCorrente();
  return '<div class="mat">' + S.materie.map(function (x) { return '<button type="button" data-mat="' + x.id + '" class="' + (m && x.id === m.id ? 'on' : '') + '">' + esc(x.nome) + '</button>'; }).join('') + (conAggiungi ? '<button type="button" class="add" data-nuova>+ Materia</button>' : '') + '</div>';
}
function legaMaterie(root) {
  root.querySelectorAll('[data-mat]').forEach(function (b) { b.onclick = function () { S.ultimaMateria = b.dataset.mat; salva(); rerender(); }; });
  var n = root.querySelector('[data-nuova]'); if (n) n.onclick = function () { schedaMateria(null); };
}
// Crea o rinomina una materia (ed eliminala).
function schedaMateria(m) {
  sheet('<h2 style="font-size:24px">' + (m ? 'Modifica materia' : 'Nuova materia') + '</h2><div class="field"><label for="nm">Nome della materia</label><input id="nm" maxlength="80" placeholder="es. Diritto privato" autocomplete="off" value="' + esc(m ? m.nome : '') + '"></div>' +
    '<button class="btn" id="nm-ok">' + (m ? 'Salva' : 'Aggiungi') + '</button>' + (m ? '<button class="btn ghost" id="nm-del" style="color:var(--kob)">Elimina materia e dispense</button>' : '') + '<button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
    var i = r.querySelector('#nm'); setTimeout(function () { i.focus(); if (m) i.select(); }, 120);
    var ok = function () { var n = i.value.trim(); if (!n) return; if (m) m.nome = n; else { var x = { id: nid('m'), nome: n }; S.materie.push(x); S.ultimaMateria = x.id; } salva(); chiudiSheet(); rerender(); };
    r.querySelector('#nm-ok').onclick = ok; i.onkeydown = function (e) { if (e.key === 'Enter') ok(); };
    r.querySelector('[data-close]').onclick = chiudiSheet;
    var d = r.querySelector('#nm-del'); if (d) d.onclick = function () {
      if (!confirm('Eliminare ' + m.nome + ' con tutte le sue dispense?')) return;
      carDi(m.id).forEach(function (c) { api('/api/caricamento?uid=' + S.uid + '&cid=' + c.id, null, 'DELETE').catch(function () {}); try { localStorage.removeItem('ul-d-' + c.id); } catch (e) {} });
      S.caricamenti = S.caricamenti.filter(function (c) { return c.materiaId !== m.id; }); S.materie = S.materie.filter(function (x) { return x.id !== m.id; }); salva(); chiudiSheet(); rerender();
    };
  });
}

// ---------- PIANO: data dell'esame, cosa fare oggi, quanto sei pronta ----------
function giorniA(data) { if (!data) return null; var a = new Date(giorno() + 'T00:00:00'), b = new Date(data + 'T00:00:00'); return Math.round((b - a) / 86400000); }
function capitoliMateria(mid) { // [{cid, i, titolo}] di tutte le dispense complete
  var o = []; carDi(mid).forEach(function (c) { var d = dispLocale(c.id); if (!d || !partiDi(c).dispensa) return; d.argomenti.forEach(function (a, i) { if (d.capitoli[i]) o.push({ cid: c.id, i: i, titolo: d.capitoli[i].titolo }); }); });
  return o;
}
function letto(cid, i) { return !!(S.letti && S.letti[cid + ':' + i]); }
function piano(m) {
  var caps = capitoliMateria(m.id), daLeggere = caps.filter(function (x) { return !letto(x.cid, x.i); }), qs = domandeMateria(m.id);
  var sapute = qs.filter(function (x) { var r = S.risposte[x.qid]; return r && r.box >= 2; }).length, gg = giorniA(m.esame);
  var perOggi = daLeggere.length ? (gg === null ? Math.min(2, daLeggere.length) : Math.min(daLeggere.length, Math.max(1, Math.ceil(daLeggere.length / Math.max(1, gg - 3))))) : 0;
  return { caps: caps, daLeggere: daLeggere, perOggi: perOggi, qs: qs, sapute: sapute, gg: gg, due: daRipassare(m.id) };
}
function boxPiano(m) {
  var p = piano(m), h = '<div class="oggi"><div class="flex"><span class="lab">Oggi</span>' +
    (p.gg === null ? '<button class="linkap" data-esame>📅 Quando hai l\'esame?</button>' : '<button class="pillx" data-esame>' + (p.gg > 1 ? 'Esame tra ' + p.gg + ' giorni' : p.gg === 1 ? 'Esame domani' : p.gg === 0 ? 'Esame oggi' : 'Esame passato') + ' · ' + giornoIt(m.esame) + '</button>') + '</div>';
  var cose = [];
  if (p.perOggi) cose.push('<button class="todo" data-leggi="' + p.daLeggere[0].cid + ':' + p.daLeggere[0].i + '"><i>📖</i><span><b>Studia ' + (p.perOggi === 1 ? '1 capitolo' : p.perOggi + ' capitoli') + '</b><small>Inizia da: ' + esc(p.daLeggere[0].titolo) + '</small></span><em>→</em></button>');
  if (p.due.length) cose.push('<button class="todo" data-rip2><i>🔁</i><span><b>Ripassa ' + p.due.length + (p.due.length === 1 ? ' domanda sbagliata' : ' domande sbagliate') + '</b><small>Tornano finché non le sai</small></span><em>→</em></button>');
  if (p.qs.length >= 10 && (!p.daLeggere.length || (p.gg !== null && p.gg <= 7))) cose.push('<button class="todo" data-sim2><i>⏱️</i><span><b>Simulazione d\'esame</b><small>' + Math.min(30, p.qs.length) + ' domande a tempo, voto in trentesimi</small></span><em>→</em></button>');
  else if (p.qs.length) cose.push('<button class="todo" data-test2><i>✅</i><span><b>Test veloce</b><small>15 domande, prima quelle che sai meno</small></span><em>→</em></button>');
  if (!cose.length) cose.push('<span class="note">Carica il primo PDF: qui comparirà cosa fare ogni giorno.</span>');
  cose.push('<button class="linkap" data-prom style="align-self:flex-start">' + (S.promemoria && S.promemoria.on ? '🔔 Promemoria alle ' + S.promemoria.ora + ' · cambia' : '🔔 Ricordamelo ogni giorno') + '</button>');
  h += cose.join('');
  if (p.caps.length || p.qs.length) h += '<div class="pronta">' +
    (p.caps.length ? '<div><span>Capitoli studiati</span><b>' + (p.caps.length - p.daLeggere.length) + ' / ' + p.caps.length + '</b><div class="bar"><i style="width:' + Math.round((p.caps.length - p.daLeggere.length) / p.caps.length * 100) + '%"></i></div></div>' : '') +
    (p.qs.length ? '<div><span>Domande che sai</span><b>' + p.sapute + ' / ' + p.qs.length + '</b><div class="bar"><i style="width:' + Math.round(p.sapute / p.qs.length * 100) + '%"></i></div></div>' : '') + '</div>';
  return h + '</div>';
}
function legaPiano(v, m) {
  var e = v.querySelector('[data-esame]'); if (e) e.onclick = function () { schedaEsame(m); };
  var pm = v.querySelector('[data-prom]'); if (pm) pm.onclick = schedaPromemoria;
  setTimeout(aggiornaRiassunto, 0);
  var l = v.querySelector('[data-leggi]'); if (l) l.onclick = function () { var q = l.dataset.leggi.split(':'); mostra('dispensa', q[0]); setTimeout(function () { var x = $('cap' + q[1]); if (x) x.scrollIntoView({ block: 'start' }); }, 80); };
  var r = v.querySelector('[data-rip2]'); if (r) r.onclick = function () { avviaTest({ tipo: 'ripasso', mid: m.id }); };
  var s = v.querySelector('[data-sim2]'); if (s) s.onclick = function () { avviaTest({ tipo: 'simulazione', mid: m.id }); };
  var t = v.querySelector('[data-test2]'); if (t) t.onclick = function () { avviaTest({ tipo: 'materia', mid: m.id }); };
}
function schedaEsame(m) {
  sheet('<h2 style="font-size:22px">Quando hai l\'esame di ' + esc(m.nome) + '?</h2><span style="font-size:14px">Con la data, ogni giorno ti dico quanti capitoli studiare per arrivare pronta, lasciando gli ultimi giorni per ripasso e simulazioni.</span><div class="field"><label for="es-d">Data dell\'esame</label><input id="es-d" type="date" min="' + giorno() + '" value="' + esc(m.esame || '') + '"></div><button class="btn" id="es-ok">Salva</button>' + (m.esame ? '<button class="btn ghost" id="es-via" style="color:var(--kob)">Togli la data</button>' : '') + '<button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    r.querySelector('#es-ok').onclick = function () { var x = $('es-d').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(x)) return toast('Scegli una data.'); m.esame = x; salva(); chiudiSheet(); rerender(); };
    var via = r.querySelector('#es-via'); if (via) via.onclick = function () { delete m.esame; salva(); chiudiSheet(); rerender(); };
  });
}
function segnaLetto(cid, i) {
  if (!S.letti) S.letti = {};
  if (S.letti[cid + ':' + i]) delete S.letti[cid + ':' + i]; else S.letti[cid + ':' + i] = giorno();
  salva();
}

// ---------- CERCA in tutte le dispense ----------
function pulito(t) { return String(t || '').replace(/\[\[[gcru]\|([^\]]*)\]\]/g, '$1').replace(/\s*\[p\.[^\]]*\]|\s*\[\d+\]/g, '').replace(/\s+/g, ' ').trim(); }
function senzaAccenti(t) { return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function indiceRicerca() { // [{cid, tipo, dove, testo, cap, k}]
  var out = [];
  S.caricamenti.forEach(function (c) {
    var d = dispLocale(c.id); if (!d) return;
    var mat = (materia(c.materiaId) || {}).nome || '', tit = c.titolo || d.titolo || '';
    var add = function (tipo, dove, testo, cap, k) { testo = pulito(testo); if (testo) out.push({ cid: c.id, mat: mat, disp: tit, tipo: tipo, dove: dove, testo: testo, cap: cap, k: k }); };
    Object.keys(d.capitoli || {}).forEach(function (i) {
      var cp = d.capitoli[i], nome = 'Cap. ' + (+i + 1) + ' · ' + cp.titolo;
      add('Titolo', nome, cp.titolo, +i, -1);
      (cp.paragrafi || []).forEach(function (p, k) { add('Capitolo', nome, p, +i, k); });
      if (cp.esempio) add('Esempio', nome, cp.esempio, +i, 'es');
      if (cp.trappola) add('Trappola', nome, cp.trappola, +i, 'tr');
      if (cp.ricorda) add('Da ricordare', nome, cp.ricorda, +i, 'rem');
    });
    if (d.mappa) (d.mappa.rami || []).forEach(function (r, n) { add('Mappa', 'Mappa · ' + r.titolo, r.titolo + ': ' + r.testo + ' · ' + (r.foglie || []).join(' · '), 'mappa', n); });
    Object.keys(d.approfondimenti || {}).forEach(function (key) { var a = d.approfondimenti[key]; (a.paragrafi || []).forEach(function (p) { add('Approfondimento', 'Approfondimento · ' + a.titolo, p, a.capitolo || 0, -1); }); });
    Object.keys(d.domande || {}).forEach(function (i) { ((d.domande[i] || {}).crocette || []).forEach(function (q) { add('Domanda', 'Domanda · ' + titoloCap(c.id, +i), q.testo + ' → ' + q.opzioni[q.giusta], +i, -1); }); });
    if (!partiDi(c).dispensa) (d.argomenti || []).forEach(function (a, i) { add('Argomento', 'Argomento ' + (i + 1), a.titolo + ': ' + (a.descrizione || ''), 'top', -1); });
  });
  return out;
}
function trova(q) {
  var parole = senzaAccenti(q).split(/\s+/).filter(function (w) { return w.length > 1; }); if (!parole.length) return [];
  return indiceRicerca().map(function (x) {
    var t = senzaAccenti(x.testo), ok = parole.every(function (w) { return t.indexOf(w) >= 0; }); if (!ok) return null;
    var punti = parole.reduce(function (s, w) { return s + (t.split(w).length - 1); }, 0) + (x.tipo === 'Titolo' ? 5 : x.tipo === 'Mappa' ? 2 : 0);
    return { x: x, punti: punti };
  }).filter(Boolean).sort(function (a, b) { return b.punti - a.punti; }).slice(0, 40).map(function (r) { return r.x; });
}
function evidenzia(testo, q) {
  var parole = senzaAccenti(q).split(/\s+/).filter(function (w) { return w.length > 1; }), t = senzaAccenti(testo), primo = -1;
  parole.forEach(function (w) { var i = t.indexOf(w); if (i >= 0 && (primo < 0 || i < primo)) primo = i; });
  var da = Math.max(0, primo - 60); if (da) { var sp = testo.indexOf(' ', da); if (sp > 0 && sp < primo) da = sp + 1; }
  var pezzo = (da ? '…' : '') + testo.slice(da, da + 200) + (testo.length > da + 200 ? '…' : ''), tp = senzaAccenti(pezzo), out = '', i = 0;
  var segni = []; parole.forEach(function (w) { var j = 0; while ((j = tp.indexOf(w, j)) >= 0) { segni.push([j, j + w.length]); j += w.length; } });
  segni.sort(function (a, b) { return a[0] - b[0]; });
  segni.forEach(function (s) { if (s[0] < i) return; out += esc(pezzo.slice(i, s[0])) + '<mark>' + esc(pezzo.slice(s[0], s[1])) + '</mark>'; i = s[1]; });
  return out + esc(pezzo.slice(i));
}
function apriCerca(iniziale) {
  Promise.all(S.caricamenti.map(function (c) { return dispLocale(c.id) ? null : dispCarica(c.id).catch(function () {}); }));
  sheet('<h2 style="font-size:22px">Cerca nelle tue dispense</h2><div class="cerca-in"><span>🔍</span><input id="q" type="search" placeholder="es. elasticità, contratto, Freud…" autocomplete="off" value="' + esc(iniziale || '') + '"></div><div id="q-ris" class="q-ris"></div><button class="btn ghost" data-close style="color:var(--blu2)">Chiudi</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    var i = $('q'), mostraRis = function () {
      var q = i.value.trim(), box = $('q-ris'); if (!box) return;
      if (q.length < 2) { box.innerHTML = '<span class="note">Cerca una parola o un concetto in capitoli, mappe, approfondimenti e domande di tutte le materie.</span>'; return; }
      var ris = trova(q);
      box.innerHTML = ris.length ? '<span class="note">' + ris.length + (ris.length === 40 ? '+' : '') + ' risultati</span>' + ris.map(function (x, n) { return '<button class="q-r" data-n="' + n + '"><span class="q-dove"><b>' + esc(x.mat) + '</b> · ' + esc(x.disp) + '</span><span class="q-t">' + esc(x.dove) + ' <i>' + x.tipo + '</i></span><span class="q-s">' + evidenzia(x.testo, q) + '</span></button>'; }).join('') : '<div class="empty" style="padding:18px"><b>Nessun risultato</b><span>Prova con un\'altra parola o con meno parole.</span></div>';
      box.querySelectorAll('[data-n]').forEach(function (b) { b.onclick = function () { vaiA(ris[+b.dataset.n]); }; });
    };
    i.oninput = function () { clearTimeout(i.t); i.t = setTimeout(mostraRis, 120); };
    mostraRis(); setTimeout(function () { i.focus(); }, 150);
  });
}
function vaiA(x) {
  chiudiSheet(); mostra('dispensa', x.cid);
  setTimeout(function () {
    var el = x.cap === 'mappa' ? (document.querySelector('#v-dispensa .node[data-k="' + x.k + '"]') || document.querySelector('#v-dispensa .paper.mappa')) : x.cap === 'top' ? document.querySelector('#v-dispensa .paper') : (typeof x.k === 'number' && x.k >= 0 ? $('c' + x.cap + 'p' + x.k) : null) || $('cap' + x.cap);
    if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('lampo'); void el.offsetWidth; el.classList.add('lampo');
  }, 120);
}

// ---------- TEMA chiaro / scuro ----------
function temaScelto() { try { return localStorage.getItem('ul-tema') || 'auto'; } catch (e) { return 'auto'; } }
function applicaTema() {
  var t = temaScelto(), scuro = t === 'scuro' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('scuro', scuro);
  var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', scuro ? '#0B1530' : '#E4F2FC');
  var map = document.querySelector('#v-dispensa .map'); if (map) lineeMappa(map);
}
function impostaTema(t) { try { localStorage.setItem('ul-tema', t); } catch (e) {} applicaTema(); }
applicaTema();
if (window.matchMedia) { var mq = matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', applicaTema); }

// ---------- GRUPPI: chi pubblica cosa e quando ----------
function fa(iso) { var m = Math.round((Date.now() - new Date(iso)) / 60000); if (m < 1) return 'adesso'; if (m < 60) return m + ' min fa'; var h = Math.round(m / 60); if (h < 24) return h + (h === 1 ? ' ora fa' : ' ore fa'); var g = Math.round(h / 24); return g === 1 ? 'ieri' : g < 7 ? g + ' giorni fa' : giornoIt(iso); }
function chiediNome(poi) {
  if (S.nome) return poi(S.nome);
  sheet('<h2 style="font-size:22px">Come ti chiami nei gruppi?</h2><span style="font-size:14px">Gli altri vedranno solo questo nome accanto a quello che pubblichi. Il tuo codice resta privato.</span><div class="field"><label for="gn">Il tuo nome</label><input id="gn" maxlength="30" placeholder="es. Giulia" autocomplete="off"></div><button class="btn" id="gn-ok">Continua</button><button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet; var i = $('gn'); setTimeout(function () { if (document.body.contains(i)) i.focus(); }, 120);
    var ok = function () { var n = i.value.trim(); if (!n) return; S.nome = n; salva(); chiudiSheet(); setTimeout(function () { poi(n); }, 250); };
    $('gn-ok').onclick = ok; i.onkeydown = function (e) { if (e.key === 'Enter') ok(); };
  });
}
function ricordaGruppo(g) { if (!S.gruppi) S.gruppi = []; var x = S.gruppi.find(function (k) { return k.gid === g.gid; }); if (x) { x.nome = g.nome; x.codice = g.codice; } else S.gruppi.push({ gid: g.gid, nome: g.nome, codice: g.codice }); salva(); }
var GRUPPI = {};
function creaGruppo() {
  chiediNome(function (io) {
    sheet('<h2 style="font-size:22px">Nuovo gruppo</h2><span style="font-size:14px">Per il tuo corso o per chi prepara il tuo stesso esame. Poi mandi il codice d\'invito agli altri.</span><div class="field"><label for="gnm">Nome del gruppo</label><input id="gnm" maxlength="60" placeholder="es. Microeconomia · prof. Rossi" autocomplete="off"></div><button class="btn" id="gnm-ok">Crea il gruppo</button><button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
      r.querySelector('[data-close]').onclick = chiudiSheet; setTimeout(function () { var x = $('gnm'); if (x) x.focus(); }, 120);
      $('gnm-ok').onclick = function () { var n = $('gnm').value.trim(); if (!n) return; api('/api/gruppi', { azione: 'crea', uid: S.uid, nome: n, mioNome: io }).then(function (x) { GRUPPI[x.gruppo.gid] = x.gruppo; ricordaGruppo(x.gruppo); chiudiSheet(); mostra('gruppi', x.gruppo.gid); invita(x.gruppo); }).catch(function () { toast('Non riesco a creare il gruppo.'); }); };
    });
  });
}
function entraGruppo(codice) {
  chiediNome(function (io) {
    sheet('<h2 style="font-size:22px">Entra in un gruppo</h2><div class="field"><label for="gc">Codice d\'invito</label><input id="gc" maxlength="12" placeholder="es. K7MQ2XHP" autocomplete="off" autocapitalize="characters" value="' + esc(codice || '') + '" style="text-transform:uppercase;letter-spacing:.12em;font-weight:700"></div><button class="btn" id="gc-ok">Entra</button><button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
      r.querySelector('[data-close]').onclick = chiudiSheet;
      $('gc-ok').onclick = function () { api('/api/gruppi', { azione: 'entra', uid: S.uid, codice: $('gc').value, mioNome: io }).then(function (x) { GRUPPI[x.gruppo.gid] = x.gruppo; ricordaGruppo(x.gruppo); chiudiSheet(); toast('Sei nel gruppo ' + x.gruppo.nome); mostra('gruppi', x.gruppo.gid); }).catch(function (e) { toast(e && e.error === 'pieno' ? 'Il gruppo è pieno.' : 'Codice non valido.'); }); };
    });
  });
}
function linkInvito(g) { return location.origin + '/?g=' + g.codice; }
function copia(t, msg) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(msg || 'Copiato'); }).catch(function () { prompt('Copia questo testo:', t); }); }
function invita(g) {
  var testo = 'Entra nel gruppo «' + g.nome + '» su UniLampo: ' + linkInvito(g) + ' (codice ' + g.codice + ')';
  sheet('<span class="lab">Invita nel gruppo</span><h2 style="font-size:22px">' + esc(g.nome) + '</h2><div class="codiceg">' + esc(g.codice) + '</div><span style="font-size:14px">Manda il link o il codice a chi vuoi nel gruppo. Chi entra vede cosa pubblicate e quando.</span>' +
    (navigator.share ? '<button class="btn" id="iv-sh">Invia il link…</button>' : '') + '<button class="btn ' + (navigator.share ? 'ghost' : '') + '" id="iv-cp"' + (navigator.share ? ' style="color:var(--blu)"' : '') + '>Copia il link d\'invito</button><button class="btn ghost" data-close style="color:var(--blu2)">Chiudi</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    $('iv-cp').onclick = function () { copia(testo, 'Link d\'invito copiato'); };
    var sh = $('iv-sh'); if (sh) sh.onclick = function () { navigator.share({ title: 'UniLampo', text: testo }).catch(function () {}); };
  });
}
function caricaGruppo(gid) {
  return api('/api/gruppi?uid=' + S.uid + '&gid=' + gid).then(function (x) { GRUPPI[gid] = x.gruppo; ricordaGruppo(x.gruppo); return x.gruppo; })
    .catch(function (e) { if (e && e.status === 404) { S.gruppi = (S.gruppi || []).filter(function (k) { return k.gid !== gid; }); salva(); } throw e; });
}
function vGruppi(gid) {
  var v = $('v-gruppi');
  if (gid) return vGruppo(gid);
  var lista = S.gruppi || [], h = '<h1 class="h1">Gruppi</h1>';
  h += '<div class="hero"><span class="lab">Studiate insieme</span><h2>' + (lista.length ? 'I tuoi gruppi' : 'Crea il tuo gruppo') + '</h2><span style="color:#D6E6F5;font-size:14px">Con chi segue il tuo corso: ognuno pubblica le sue dispense, tutti vedono chi ha pubblicato cosa e quando, e le aggiungono alle proprie con un tocco.</span><div class="row"><button class="btn" data-crea>+ Crea un gruppo</button><button class="btn ghost" data-entra style="color:#fff;border-color:#fff">Ho un codice</button></div></div>';
  lista.forEach(function (g) { var x = GRUPPI[g.gid]; h += '<button class="dc grp" data-g="' + g.gid + '"><span class="gi">' + esc(g.nome.slice(0, 1).toUpperCase()) + '</span><span style="flex:1"><h3>' + esc(g.nome) + '</h3><span class="note">' + (x ? x.membri.length + (x.membri.length === 1 ? ' persona' : ' persone') + ' · ' + x.voci.length + (x.voci.length === 1 ? ' dispensa' : ' dispense') + (x.voci[0] ? ' · ultima ' + fa(x.voci[0].data) : '') : 'Tocca per aprire') + '</span></span><span class="go">›</span></button>'; });
  if (!lista.length) h += '<div class="empty"><b>Ancora nessun gruppo</b><span>Crea un gruppo e manda il codice ai compagni, oppure inserisci il codice che ti hanno dato.</span></div>';
  if (S.nome) h += '<div class="foot"><span>Nei gruppi ti chiami <b>' + esc(S.nome) + '</b></span><button type="button" data-nome>Cambia nome</button></div>';
  v.innerHTML = h;
  v.querySelector('[data-crea]').onclick = creaGruppo;
  v.querySelector('[data-entra]').onclick = function () { entraGruppo(); };
  var nm = v.querySelector('[data-nome]'); if (nm) nm.onclick = function () { var vecchio = S.nome; S.nome = ''; chiediNome(function () { rerender(); }); if (!S.nome) S.nome = vecchio; };
  v.querySelectorAll('[data-g]').forEach(function (b) { b.onclick = function () { mostra('gruppi', b.dataset.g); }; });
  lista.forEach(function (g) { if (!GRUPPI[g.gid]) caricaGruppo(g.gid).then(function () { if (cur.view === 'gruppi' && !cur.arg) vGruppi(); }).catch(function () {}); });
}
function vGruppo(gid) {
  var v = $('v-gruppi'), g = GRUPPI[gid];
  if (!g) { v.innerHTML = '<div class="card"><span class="spin"></span></div>'; caricaGruppo(gid).then(function () { if (cur.view === 'gruppi' && cur.arg === gid) vGruppo(gid); }).catch(function () { v.innerHTML = '<div class="empty"><b>Gruppo non disponibile</b><span>Forse ne sei uscita o il codice non è più valido.</span></div>'; }); return; }
  var h = '<button class="back" data-b>← Gruppi</button><h1 class="h1" style="font-size:30px">' + esc(g.nome) + '</h1>';
  h += '<div class="row" style="gap:10px;flex-wrap:wrap"><button class="btn" data-pubblica>+ Pubblica una tua dispensa</button><button class="btn ghost" data-invita style="color:var(--blu)">Invita · ' + esc(g.codice) + '</button></div>';
  h += '<div class="sez">Chi ha pubblicato cosa <small>' + g.voci.length + '</small></div>';
  if (!g.voci.length) h += '<div class="empty"><b>Ancora niente</b><span>Pubblica la prima dispensa: gli altri la vedranno qui, con il tuo nome e la data.</span></div>';
  g.voci.forEach(function (x) {
    var mia = S.caricamenti.find(function (c) { return c.condivisa === x.sid; });
    h += '<div class="dc voce"><div class="vh"><span class="gi small">' + esc((x.nome || '?').slice(0, 1).toUpperCase()) + '</span><span><b>' + esc(x.mia ? 'Tu' : x.nome) + '</b> ha pubblicato <span class="note">· ' + fa(x.data) + '</span></span></div><h3>' + esc(x.titolo) + '</h3><span class="note">' + esc(x.materia || '') + (x.capitoli ? ' · ' + x.capitoli + ' capitoli' : '') + (x.domande ? ' · ' + x.domande + ' domande' : '') + ' · ' + new Date(x.data).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) + '</span>' +
      (x.mia ? '<div class="row"><span class="tag grey">La tua</span><button class="linkap" data-revoca="' + x.sid + '" style="color:var(--kob)">Togli dal gruppo</button></div>' : '<div class="row"><button class="btn ' + (mia ? 'ghost' : 'v') + ' small" data-prendi="' + x.sid + '"' + (mia ? ' style="color:var(--blu)"' : '') + '>' + (mia ? 'Apri' : 'Aggiungi alle mie dispense') + '</button></div>') + '</div>';
  });
  h += '<div class="sez">Nel gruppo <small>' + g.membri.length + '</small></div><div class="card" style="flex-direction:row;flex-wrap:wrap;gap:8px">' + g.membri.map(function (m) { return '<span class="membro">' + esc(m.nome) + (m.io ? ' (tu)' : '') + '</span>'; }).join('') + '</div>';
  h += '<button class="linkap" data-esci style="color:var(--kob);align-self:center">Esci dal gruppo</button>';
  v.innerHTML = h;
  v.querySelector('[data-b]').onclick = function () { mostra('gruppi'); };
  v.querySelector('[data-invita]').onclick = function () { invita(g); };
  v.querySelector('[data-pubblica]').onclick = function () { scegliDaPubblicare(g); };
  v.querySelector('[data-esci]').onclick = function () { if (!confirm('Uscire dal gruppo ' + g.nome + '? Le dispense che hai aggiunto restano tue.')) return; api('/api/gruppi', { azione: 'esci', uid: S.uid, gid: gid }).catch(function () {}); S.gruppi = (S.gruppi || []).filter(function (k) { return k.gid !== gid; }); delete GRUPPI[gid]; salva(); mostra('gruppi'); };
  v.querySelectorAll('[data-prendi]').forEach(function (b) { b.onclick = function () { var x = g.voci.find(function (k) { return k.sid === b.dataset.prendi; }); prendiCondivisa(x.sid, { autore: x.nome, titolo: x.titolo, materia: x.materia, gruppo: g.nome }); }; });
  v.querySelectorAll('[data-revoca]').forEach(function (b) { b.onclick = function () { if (!confirm('Togliere la dispensa dal gruppo? Chi l\'ha aggiunta non la vedrà più.')) return; api('/api/gruppi', { azione: 'revoca', uid: S.uid, sid: b.dataset.revoca }).then(function () { S.condivisioni = (S.condivisioni || []).filter(function (k) { return k.sid !== b.dataset.revoca; }); salva(); return caricaGruppo(gid); }).then(function () { vGruppo(gid); toast('Tolta dal gruppo'); }).catch(function () { toast('Non riesco a toglierla.'); }); }; });
  if (!vGruppo.ora) vGruppo.ora = {};
  if (Date.now() - (vGruppo.ora[gid] || 0) > 8000) { vGruppo.ora[gid] = Date.now(); caricaGruppo(gid).then(function () { if (cur.view === 'gruppi' && cur.arg === gid) vGruppo(gid); }).catch(function () {}); }
}
function mieDispensePubblicabili() { return S.caricamenti.filter(function (c) { return !c.condivisa && c.stato === 'pronta'; }); }
function scegliDaPubblicare(g) {
  var lista = mieDispensePubblicabili();
  if (!lista.length) return toast('Prima prepara una dispensa in Studia.');
  sheet('<span class="lab">Pubblica in ' + esc(g.nome) + '</span><h2 style="font-size:22px">Quale dispensa?</h2><div style="display:flex;flex-direction:column;gap:8px">' + lista.map(function (c) { var m = materia(c.materiaId); return '<button class="li" data-pc="' + c.id + '"><span><b>' + esc(c.titolo) + '</b><br><span class="note">' + esc(m ? m.nome : '') + '</span></span><span class="note">Pubblica →</span></button>'; }).join('') + '</div><span class="note">Gli altri la vedono in sola lettura, con il tuo nome. Non vedono i tuoi progressi né il tuo codice. Puoi toglierla quando vuoi.</span><button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    r.querySelectorAll('[data-pc]').forEach(function (b) { b.onclick = function () { condividi(S.caricamenti.find(function (c) { return c.id === b.dataset.pc; }), g); }; });
  });
}
function condividi(c, g) {
  chiediNome(function (io) {
    var m = materia(c.materiaId);
    api('/api/gruppi', { azione: 'condividi', uid: S.uid, cid: c.id, gid: g ? g.gid : null, mioNome: io, titolo: c.titolo, materia: m ? m.nome : '' }).then(function (x) {
      if (!S.condivisioni) S.condivisioni = []; S.condivisioni.push({ sid: x.sid, cid: c.id, gid: g ? g.gid : null, gnome: g ? g.nome : '', data: new Date().toISOString() }); salva();
      chiudiSheet();
      if (g) { GRUPPI[g.gid] = x.gruppo; toast('Pubblicata in ' + g.nome); mostra('gruppi', g.gid); }
      else setTimeout(function () { mostraLink(x.sid, c); }, 250);
    }).catch(function () { toast('Non riesco a pubblicarla.'); });
  });
}
function mostraLink(sid, c) {
  var link = location.origin + '/?s=' + sid, testo = 'Ti condivido «' + c.titolo + '» su UniLampo: ' + link;
  sheet('<span class="lab">Link di sola lettura</span><h2 style="font-size:22px">' + esc(c.titolo) + '</h2><div class="orig" style="user-select:all;max-height:none">' + esc(link) + '</div><span style="font-size:14px">Chi apre il link può aggiungerla alle sue dispense. Non vede i tuoi progressi né il tuo codice. Puoi disattivarlo quando vuoi dalla dispensa.</span>' +
    (navigator.share ? '<button class="btn" id="lk-sh">Invia il link…</button>' : '') + '<button class="btn' + (navigator.share ? ' ghost" style="color:var(--blu)' : '') + '" id="lk-cp">Copia il link</button><button class="btn ghost" data-close style="color:var(--blu2)">Chiudi</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet; $('lk-cp').onclick = function () { copia(testo, 'Link copiato'); };
    var sh = $('lk-sh'); if (sh) sh.onclick = function () { navigator.share({ title: c.titolo, text: testo }).catch(function () {}); };
  });
}
function schedaCondividi(c) {
  var mie = (S.condivisioni || []).filter(function (k) { return k.cid === c.id; }), gr = S.gruppi || [];
  sheet('<span class="lab">Condividi</span><h2 style="font-size:22px">' + esc(c.titolo) + '</h2>' +
    (gr.length ? '<span class="t lab" style="margin-top:4px">Pubblica in un gruppo</span><div style="display:flex;flex-direction:column;gap:8px">' + gr.map(function (g) { var gia = mie.some(function (k) { return k.gid === g.gid; }); return '<button class="li" data-cg="' + g.gid + '"' + (gia ? ' disabled' : '') + '><span><b>' + esc(g.nome) + '</b></span><span class="note">' + (gia ? 'Già pubblicata ✓' : 'Pubblica →') + '</span></button>'; }).join('') + '</div>' : '<button class="btn ghost" data-ng style="color:var(--blu)">+ Crea un gruppo per il tuo corso</button>') +
    '<button class="btn" data-link>Crea un link di sola lettura</button>' +
    (mie.length ? '<span class="lab" style="margin-top:6px">Già condivisa</span>' + mie.map(function (k) { return '<div class="li"><span>' + (k.gid ? 'Nel gruppo <b>' + esc(k.gnome) + '</b>' : 'Con un link') + '<br><span class="note">dal ' + giornoIt(k.data) + '</span></span><span style="display:flex;gap:10px">' + (!k.gid ? '<button class="linkap" data-vl="' + k.sid + '">Link</button>' : '') + '<button class="linkap" data-rv="' + k.sid + '" style="color:var(--kob)">Disattiva</button></span></div>'; }).join('') : '') +
    '<span class="note">Chi la riceve la vede in sola lettura con il tuo nome; non vede i tuoi progressi né il tuo codice.</span><button class="btn ghost" data-close style="color:var(--blu2)">Chiudi</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    r.querySelectorAll('[data-cg]').forEach(function (b) { b.onclick = function () { var g = GRUPPI[b.dataset.cg] || gr.find(function (k) { return k.gid === b.dataset.cg; }); condividi(c, g); }; });
    var ng = r.querySelector('[data-ng]'); if (ng) ng.onclick = function () { chiudiSheet(); setTimeout(creaGruppo, 250); };
    r.querySelector('[data-link]').onclick = function () { condividi(c, null); };
    r.querySelectorAll('[data-vl]').forEach(function (b) { b.onclick = function () { mostraLink(b.dataset.vl, c); }; });
    r.querySelectorAll('[data-rv]').forEach(function (b) { b.onclick = function () { api('/api/gruppi', { azione: 'revoca', uid: S.uid, sid: b.dataset.rv }).then(function () { S.condivisioni = S.condivisioni.filter(function (k) { return k.sid !== b.dataset.rv; }); salva(); chiudiSheet(); toast('Condivisione disattivata'); }).catch(function () { toast('Non riesco a disattivarla.'); }); }; });
  });
}
// Aggiunge una dispensa condivisa tra le proprie (sola lettura): finisce nella materia con lo stesso nome, o in una nuova.
function prendiCondivisa(sid, info) {
  var gia = S.caricamenti.find(function (c) { return c.condivisa === sid; });
  if (gia) { chiudiSheet(); return mostra('dispensa', gia.id); }
  api('/api/gruppi?s=' + sid).then(function (x) {
    var nomeMat = (info && info.materia) || x.dispensa.materia || 'Condivise', m = S.materie.find(function (k) { return k.nome.toLowerCase() === nomeMat.toLowerCase(); });
    if (!m) { m = { id: nid('m'), nome: nomeMat }; S.materie.push(m); }
    var c = { id: 's' + sid, materiaId: m.id, titolo: (info && info.titolo) || x.dispensa.titolo || 'Dispensa condivisa', data: new Date().toISOString(), stato: 'pronta', condivisa: sid, autore: x.autore, gruppo: info && info.gruppo || '', parti: x.dispensa.parti || { dispensa: true } };
    S.caricamenti.push(c); S.ultimaMateria = m.id; salva(); dispSalva(c.id, x.dispensa); chiudiSheet();
    toast('Aggiunta in ' + m.nome); mostra('dispensa', c.id);
  }).catch(function (e) { toast(e && e.status === 404 ? 'L\'autore ha tolto questa condivisione.' : 'Non riesco ad aprirla.'); });
}
function apriLinkCondiviso(sid) {
  api('/api/gruppi?s=' + sid).then(function (x) {
    var d = x.dispensa, nc = Object.keys(d.capitoli || {}).length;
    sheet('<span class="lab">Dispensa condivisa</span><h2 style="font-size:22px">' + esc(d.titolo || 'Dispensa') + '</h2><span style="font-size:14.5px"><b>' + esc(x.autore) + '</b> te l\'ha condivisa' + (d.materia ? ' · ' + esc(d.materia) : '') + (nc ? ' · ' + nc + ' capitoli' : '') + '.</span><button class="btn" id="pc-ok">Aggiungi alle mie dispense</button><button class="btn ghost" data-close style="color:var(--blu2)">No, grazie</button>', function (r) {
      r.querySelector('[data-close]').onclick = chiudiSheet; $('pc-ok').onclick = function () { prendiCondivisa(sid, { autore: x.autore }); };
    });
  }).catch(function () { toast('Questo link non è più attivo.'); });
}

// ---------- FOTO degli appunti ----------
// Le foto si rimpiccioliscono sul telefono (lato lungo 1600 px), si caricano una alla volta e il server le legge in background.
function rimpicciolisci(file) {
  return new Promise(function (ok, ko) {
    var url = URL.createObjectURL(file), im = new Image();
    im.onload = function () {
      var k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.82));
    };
    im.onerror = function () { URL.revokeObjectURL(url); ko(new Error('foto')); };
    im.src = url;
  });
}
var FOTO = null;
function nuoveFoto(m, files) {
  if (!AI.accesa) return toast(PAUSA);
  if (!FOTO || FOTO.mid !== m.id) FOTO = { mid: m.id, lotto: 'f' + Math.random().toString(36).slice(2, 12), foto: [] };
  var lista = Array.prototype.slice.call(files || []).filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|heic|webp)$/i.test(f.name); });
  if (FOTO.foto.length + lista.length > 30) { toast('Massimo 30 foto per volta.'); lista = lista.slice(0, 30 - FOTO.foto.length); }
  Promise.all(lista.map(rimpicciolisci)).then(function (imgs) { imgs.forEach(function (d) { FOTO.foto.push({ dato: d, stato: 'nuova' }); }); schedaFoto(m); })
    .catch(function () { toast('Non riesco ad aprire una delle foto.'); schedaFoto(m); });
}
function schedaFoto(m) {
  var F = FOTO; if (!F) return;
  var dub = F.foto.map(function (f, i) { return f.stato === 'letta' && !f.leggibile ? i : -1; }).filter(function (i) { return i >= 0; });
  var inLettura = F.foto.some(function (f) { return f.stato === 'invio' || f.stato === 'lettura'; });
  var tutte = F.foto.length && F.foto.every(function (f) { return f.stato === 'letta'; });
  sheet('<span class="lab">Foto degli appunti · ' + esc(m.nome) + '</span><h2 style="font-size:22px">' + (tutte ? 'Ho letto ' + F.foto.length + (F.foto.length === 1 ? ' foto' : ' foto') : F.foto.length + (F.foto.length === 1 ? ' foto' : ' foto') + ' pronte da leggere') + '</h2>' +
    '<div class="thumbs">' + F.foto.map(function (f, i) { var cl = f.stato === 'letta' ? (f.leggibile ? 'ok' : 'dub') : f.stato === 'nuova' ? '' : 'w'; return '<div class="th"><img src="' + f.dato + '" alt="Foto ' + (i + 1) + '"><span class="n">' + (i + 1) + '</span>' + (cl ? '<span class="st ' + cl + '">' + (cl === 'ok' ? '✓' : cl === 'dub' ? '!' : '…') + '</span>' : '') + (f.stato === 'nuova' ? '<button class="x" data-via="' + i + '" aria-label="Togli la foto ' + (i + 1) + '">×</button>' : '') + '</div>'; }).join('') +
    (F.foto.length < 30 && !inLettura ? '<label class="th piu"><input type="file" accept="image/*" multiple id="fo-piu" hidden>+</label>' : '') + '</div>' +
    '<span class="note">Appunti a mano, quaderni, slide, pagine di libro. Una pagina per foto, dritta e con buona luce.</span>' +
    dub.map(function (i) { return '<div class="cop wa"><b>La foto ' + (i + 1) + ' si legge male</b><span>' + esc(F.foto[i].nota || 'Il testo non si legge bene') + ': rifalla più vicina e con più luce, così non perdi niente.</span><label class="btn v small" style="align-self:flex-start">Rifai la foto ' + (i + 1) + '<input type="file" accept="image/*" data-rifai="' + i + '" hidden></label></div>'; }).join('') +
    (inLettura ? '<div class="attesa"><span class="spin"></span>Leggo le foto… ' + F.foto.filter(function (f) { return f.stato === 'letta'; }).length + ' di ' + F.foto.length + '</div>' :
      tutte ? '<button class="btn" id="fo-ok">' + (dub.length ? 'Continua lo stesso' : 'Continua') + '</button>' : '<button class="btn" id="fo-leggi"' + (F.foto.length ? '' : ' disabled') + '>Leggi le ' + F.foto.length + ' foto e continua</button>') +
    '<button class="btn ghost" data-close style="color:var(--blu2)">' + (inLettura ? 'Chiudi: continuo da solo' : 'Annulla') + '</button>', function (r) {
    r.querySelector('[data-close]').onclick = function () { chiudiSheet(); if (!inLettura && !tutte) FOTO = null; };
    var piu = $('fo-piu'); if (piu) piu.onchange = function (e) { nuoveFoto(m, e.target.files); };
    r.querySelectorAll('[data-via]').forEach(function (b) { b.onclick = function () { F.foto.splice(+b.dataset.via, 1); schedaFoto(m); }; });
    r.querySelectorAll('[data-rifai]').forEach(function (inp) { inp.onchange = function (e) { var i = +inp.dataset.rifai, f = e.target.files[0]; if (!f) return; rimpicciolisci(f).then(function (d) { F.foto[i] = { dato: d, stato: 'nuova' }; leggiFoto(m, [i]); }); }; });
    var lg = $('fo-leggi'); if (lg) lg.onclick = function () { leggiFoto(m, F.foto.map(function (f, i) { return f.stato === 'letta' ? -1 : i; }).filter(function (i) { return i >= 0; })); };
    var ok = $('fo-ok'); if (ok) ok.onclick = function () {
      var testo = F.foto.map(function (f, i) { return '[[PAGINA ' + (i + 1) + ']]\n' + (f.testo || ''); }).join('\n\n'), n = F.foto.length;
      if (testo.replace(/\[\[PAGINA \d+\]\]/g, '').trim().length < 200) return toast('Nelle foto c\'è troppo poco testo.');
      var dopo = F.dopo; chiudiSheet(); FOTO = null;
      if (dopo) return dopo(testo, n);
      setTimeout(function () { scegliParti(n + (n === 1 ? ' foto' : ' foto'), function (p) { nuovoCaricamento(m, testo, '', 'Foto degli appunti (' + n + ')', p); }, n); }, 250);
    };
  });
}
function leggiFoto(m, quali) {
  var F = FOTO; if (!F || !quali.length) return;
  quali.forEach(function (i) { F.foto[i].stato = 'invio'; }); schedaFoto(m);
  // carico una foto alla volta (piccole richieste), poi il server le legge tutte insieme
  var p = Promise.resolve();
  quali.forEach(function (i) { p = p.then(function () { return api('/api/foto', { uid: S.uid, lotto: F.lotto, n: i + 1, img: F.foto[i].dato }).then(function () { F.foto[i].stato = 'lettura'; }); }); });
  p.then(function () {
    return fetch('/api/foto-leggi', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uid: S.uid, lotto: F.lotto, quali: quali.map(function (i) { return i + 1; }) }) });
  }).then(function () { seguiFoto(m, 0); })
    .catch(function (e) { quali.forEach(function (i) { if (F.foto[i].stato !== 'letta') F.foto[i].stato = 'nuova'; }); schedaFoto(m); toast(e && (e.error === 'spenta' || e.error === 'tetto') ? PAUSA : 'Non riesco a caricare le foto: controlla la connessione e riprova.'); });
}
function seguiFoto(m, giri) {
  var F = FOTO; if (!F) return;
  api('/api/foto?uid=' + S.uid + '&lotto=' + F.lotto + '&totale=' + F.foto.length).then(function (x) {
    if (FOTO !== F) return;
    var cambiato = false;
    x.pagine.forEach(function (p) { var f = F.foto[p.n - 1]; if (f && p.fatto && f.stato === 'lettura') { cambiato = true; if (p.errore === 'tetto') { f.stato = 'nuova'; toast(PAUSA); return; } f.stato = 'letta'; f.testo = p.testo; f.leggibile = p.leggibile && !p.errore; f.nota = p.nota; } });
    var aperta = document.querySelector('.sheet .thumbs');
    if (cambiato && aperta) schedaFoto(m);
    if (F.foto.some(function (f) { return f.stato === 'lettura'; }) && giri < 120) setTimeout(function () { seguiFoto(m, giri + 1); }, 2500);
    else if (!aperta) { toast('Foto lette: tocca «Foto» per continuare.'); }
  }).catch(function () { if (giri < 120) setTimeout(function () { seguiFoto(m, giri + 1); }, 4000); });
}

// ---------- ACCESSO CON GOOGLE ----------
// Attivo solo quando sul server c'è GOOGLE_CLIENT_ID. Collega l'account Google al codice dei dati.
function caricaGoogle() {
  if (!AI.google) return Promise.reject(new Error('off'));
  if (window.google && google.accounts && google.accounts.id) return Promise.resolve();
  if (caricaGoogle.p) return caricaGoogle.p;
  caricaGoogle.p = new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = function () { ok(); }; s.onerror = function () { caricaGoogle.p = null; ko(new Error('rete')); }; document.head.appendChild(s); });
  return caricaGoogle.p;
}
function schedaAccount() {
  if (S.account) {
    return sheet('<span class="lab">Il tuo account</span><h2 style="font-size:22px">Sei dentro con Google</h2><span style="font-size:14.5px"><b>' + esc(S.account.email) + '</b><br>Su un altro telefono basta «Accedi con Google» con questo account e ritrovi materie, dispense, risposte e gruppi.</span><button class="btn ghost" id="ac-esci" style="color:var(--kob)">Esci da questo telefono</button><button class="btn ghost" data-close style="color:var(--blu2)">Chiudi</button>', function (r) {
      r.querySelector('[data-close]').onclick = chiudiSheet;
      $('ac-esci').onclick = function () { if (!confirm('Uscire? Su questo telefono riparti vuota; i tuoi dati restano nel tuo account Google.')) return; try { google.accounts.id.disableAutoSelect(); } catch (e) {} usaCodiceNuovo(); };
    });
  }
  sheet('<span class="lab">Non perdere i tuoi progressi</span><h2 style="font-size:23px">Entra con Google</h2><span style="font-size:14.5px">Cambi telefono o lo perdi? Rientri con il tuo account Google e ritrovi materie, dispense, risposte e gruppi. Niente password nuove da ricordare.</span><div id="g-btn" style="display:flex;justify-content:center;min-height:44px"><span class="spin"></span></div><span class="note">Non perdi niente: quello che hai fatto su questo telefono resta e viene unito al tuo account, anche se l\'avevi già usato su un altro telefono. Il tuo codice continua a funzionare. Salviamo solo la tua email, per riconoscerti.</span><button class="btn ghost" data-close style="color:var(--blu2)">Non ora</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    caricaGoogle().then(function () {
      google.accounts.id.initialize({ client_id: AI.google, callback: accessoGoogle, auto_select: false, cancel_on_tap_outside: true, use_fedcm_for_prompt: true });
      var b = $('g-btn'); if (!b) return; b.innerHTML = '';
      google.accounts.id.renderButton(b, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', locale: 'it', width: 280 });
    }).catch(function () { var b = $('g-btn'); if (b) b.innerHTML = '<span class="note">Non riesco a caricare Google: controlla la connessione e riprova.</span>'; });
  });
}
function accessoGoogle(risp) {
  api('/api/accesso', { uid: S.uid, credential: risp.credential }).then(function (x) {
    if (!x.cambia) { S.account = { email: x.email }; if (!S.nome && x.nome) S.nome = x.nome; salva(); chiudiSheet(); var eraBenv = chiudiBenvenuto(); toast(eraBenv ? (x.nuovo ? 'Benvenuto su UniLampo!' : 'Bentornato!') : 'Fatto: i tuoi dati sono collegati a ' + x.email); rerender(); return; }
    // l'account era già collegato a un altro codice: il server ha UNITO i dati di questo telefono all'account (niente si perde)
    var vecchio = S.uid;
    api('/api/dati?uid=' + x.uid).then(function (d) {
      S = d.data || { uid: x.uid, materie: [], caricamenti: [], risposte: {}, orali: [] }; S.uid = x.uid; S.account = { email: x.email }; S.codiciPrecedenti = (S.codiciPrecedenti || []).concat([vecchio]).slice(-10);
      JOBS = {}; SEGUO = {}; salva(); chiudiSheet(); chiudiBenvenuto();
      toast(x.unito && (x.unito.dispense || x.unito.materie) ? 'Fatto: ho unito i dati di questo telefono al tuo account (' + x.unito.dispense + (x.unito.dispense === 1 ? ' dispensa' : ' dispense') + ')' : 'Fatto: ritrovi qui i tuoi dati');
      S.caricamenti.forEach(function (k) { dispCarica(k.id).then(function () { if (cur.view === 'studia') rerender(); }); }); mostra('studia');
    });
  }).catch(function () { toast('Accesso non riuscito: riprova.'); });
}

// ---------- BENVENUTO: accesso con Google obbligatorio per chi è nuovo ----------
var DOPO_BENV = [];
function gIcona() { return '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>'; }
function serveBenvenuto() { return !!AI.google && !S.account && !S.materie.length && !S.caricamenti.length; } // nessun account e niente dati: è nuovo
// Onde del benvenuto: 5 strati separati (ognuno è un livello che il telefono muove con la GPU: animazione fluida).
// [y della cresta, ampiezza, sfasamento, colore sinistra, colore destra]
var ONDE = [[215, 38, 40, '#3F73FF', '#2E5BF0'], [300, 46, 190, '#8F7CFF', '#5E86FF'], [385, 40, 90, '#B4DCFF', '#86BEFF'], [468, 50, 230, '#4F8DFF', '#3566F2'], [552, 36, 140, '#2A57E8', '#1E46D2']];
function pathOnda(y, a, f) { // onda morbida, larga molto più dello schermo: ruotandola non si vedono mai i bordi
  var L = 280, x = -560, su = true, d = 'M' + x + ' ' + (y - a);
  for (; x < 960; x += L) { var y0 = su ? y - a : y + a, y1 = su ? y + a : y - a; d += ' C' + (x + L * 0.38) + ' ' + y0 + ' ' + (x + L * 0.62) + ' ' + y1 + ' ' + (x + L) + ' ' + y1; su = !su; }
  return d + ' V1500 H-560Z';
}
function mostraBenvenuto() {
  if ($('benv')) return;
  var piano = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var d = document.createElement('div'); d.id = 'benv'; d.className = 'benv'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Benvenuto su UniLampo');
  var onde = ONDE.map(function (o, i) { var n = i + 1; return '<div class="onda-w ow' + n + '"><svg class="onda w' + n + '" viewBox="0 0 400 860" preserveAspectRatio="' + (window.innerWidth > 600 ? 'none' : 'xMidYMin slice') + '" aria-hidden="true"><defs><linearGradient id="og' + n + '" x1="0" y1="0" x2="1" y2=".35"><stop offset="0" stop-color="' + o[3] + '"/><stop offset="1" stop-color="' + o[4] + '"/></linearGradient></defs><path transform="translate(' + (-o[2]) + ' 0)" d="' + pathOnda(o[0], o[1], o[2]) + '" fill="url(#og' + n + ')"/></svg></div>'; }).join('');
  var g = '<svg width="20" height="20" viewBox="0 0 64 64" aria-hidden="true"><path d="M36 8 18 36h12l-4 20 20-30H34z" fill="#1E4FD8"/></svg>';
  d.innerHTML = '<div class="benv-cielo">' + onde + '</div>' +
    '<div class="benv-logo"><i><svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#fff"/><path d="M36 8 18 36h12l-4 20 20-30H34z" fill="#1E4FD8"/></svg></i><span>UniLampo</span></div>' +
    '<button type="button" class="benv-back" data-vai="acc" aria-label="Torna ad Accedi">← Indietro</button>' +
    '<div class="benv-tit"><div class="t-acc"><h1>Benvenuto su<br>UniLampo</h1><p>Accedi e riprendi da dove eri rimasto.</p></div>' +
    '<div class="t-reg" aria-hidden="true"><h1>Crea il tuo<br>account</h1><p>Gratis, con un tocco. Poi studi in un lampo.</p></div></div>' +
    '<div class="benv-sheet"><div class="benv-pan">' +
      '<div class="p-acc"><div class="bs-lab">Accedi</div><div class="benv-gb" id="benv-accedi"><span class="spin"></span></div>' +
        '<div class="bs-or"><span>oppure</span></div><button type="button" class="bs-cod" id="benv-cod">' + g + 'Entra con il codice UniLampo</button>' +
        '<div class="bs-foot">Non hai un account? <button type="button" data-vai="reg">Registrati</button></div></div>' +
      '<div class="p-reg" aria-hidden="true"><div class="bs-f"><div><b>📄</b>Dispense fedeli ai tuoi appunti</div><div><b>✅</b>Test e simulazione d\'esame</div><div><b>🎙️</b>Orale a voce con voto in trentesimi</div></div>' +
        '<div class="benv-gb" id="benv-reg"></div>' +
        '<div class="bs-foot">Hai già un account? <button type="button" data-vai="acc">Accedi</button></div></div>' +
    '</div><div class="benv-leg">Continuando accetti l\'<a href="/privacy" target="_blank" rel="noopener">informativa sulla privacy</a>. Salviamo solo la tua email.</div></div>';
  document.body.appendChild(d); document.body.style.overflow = 'hidden';
  $('benv-cod').onclick = schedaCodice;
  var vai = function (m) {
    d.classList.toggle('reg', m === 'reg');
    d.querySelector('.t-acc').setAttribute('aria-hidden', m === 'reg'); d.querySelector('.t-reg').setAttribute('aria-hidden', m !== 'reg');
    d.querySelector('.p-acc').setAttribute('aria-hidden', m === 'reg'); d.querySelector('.p-reg').setAttribute('aria-hidden', m !== 'reg');
  };
  d.querySelectorAll('[data-vai]').forEach(function (b) { b.onclick = function () { vai(b.dataset.vai); }; });
  // Ingresso: logo che compare, onde che entrano in diagonale, foglio che sale. Un tocco salta l'animazione.
  var fasi = function (n) { for (var i = 1; i <= n; i++) d.classList.add('f' + i); };
  if (piano) fasi(3);
  else {
    var t = [];
    requestAnimationFrame(function () { requestAnimationFrame(function () { fasi(1); }); });
    t.push(setTimeout(function () { fasi(2); }, 700), setTimeout(function () { fasi(3); }, 1250));
    d.addEventListener('pointerdown', function salta() { t.forEach(clearTimeout); fasi(3); d.removeEventListener('pointerdown', salta); }, { once: true });
  }
  caricaGoogle().then(function () {
    google.accounts.id.initialize({ client_id: AI.google, callback: accessoGoogle, auto_select: false, use_fedcm_for_prompt: true });
    var w = Math.min(360, window.innerWidth - 48);
    var a = $('benv-accedi'), r = $('benv-reg'); if (!a) return; a.innerHTML = ''; r.innerHTML = '';
    google.accounts.id.renderButton(a, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signin_with', locale: 'it', width: w });
    google.accounts.id.renderButton(r, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signup_with', locale: 'it', width: w });
  }).catch(function () { var a = $('benv-accedi'); if (a) a.innerHTML = '<div class="bs-err">Non riesco a caricare Google: controlla la connessione e <a href="/">riprova</a>.</div>'; });
}
function chiudiBenvenuto() {
  var d = $('benv'); if (!d) return false;
  d.remove(); document.body.style.overflow = ''; PRIMA_VOLTA = false;
  var f = DOPO_BENV; DOPO_BENV = []; f.forEach(function (x) { try { x(); } catch (e) {} });
  return true;
}
function dopoBenvenuto(f) { if ($('benv')) DOPO_BENV.push(f); else f(); }
// Chi usa già l'app con il codice: un invito, una volta sola. "Più tardi" non lo ripropone.
function invitoGoogle() {
  if (!AI.google || S.account || S.invitoGoogle || $('benv') || (!S.materie.length && !S.caricamenti.length)) return;
  S.invitoGoogle = Date.now(); salva(); // si mostra una volta sola, comunque venga chiuso
  var nm = S.materie.length, nd = S.caricamenti.length;
  var cosa = (nm ? nm + (nm === 1 ? ' materia' : ' materie') : '') + (nm && nd ? ' e ' : '') + (nd ? nd + (nd === 1 ? ' dispensa' : ' dispense') : '');
  sheet('<span class="lab">Novità</span><h2 style="font-size:24px">Salva i tuoi progressi con Google</h2><span style="font-size:15px">' + (nm + nd === 1 ? 'La tua ' : 'Le tue ') + cosa + (nm + nd === 1 ? ' resta qui e viene collegata' : ' restano qui e vengono collegate') + ' al tuo account. Se cambi telefono, ritrovi tutto.</span><div id="g-btn" style="display:flex;justify-content:center;min-height:44px"><span class="spin"></span></div><span class="note">Il tuo codice continua a funzionare. Salviamo solo la tua email.</span><button class="btn ghost" data-close style="color:var(--blu2)">Più tardi</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    caricaGoogle().then(function () {
      google.accounts.id.initialize({ client_id: AI.google, callback: accessoGoogle, auto_select: false, use_fedcm_for_prompt: true });
      var b = $('g-btn'); if (!b) return; b.innerHTML = '';
      google.accounts.id.renderButton(b, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'it', width: Math.min(320, window.innerWidth - 60) });
    }).catch(function () { var b = $('g-btn'); if (b) b.innerHTML = '<span class="note">Non riesco a caricare Google: riprova più tardi.</span>'; });
  });
}

// ---------- PROMEMORIA giornaliero ----------
var GIORNI_SETT = [[1, 'lun'], [2, 'mar'], [3, 'mer'], [4, 'gio'], [5, 'ven'], [6, 'sab'], [0, 'dom']];
function aggiornaRiassunto() { // cosa c'è da fare per materia: lo usa il promemoria sul server
  var r = (S.materie || []).map(function (m) { var p = piano(m); return { nome: m.nome, esame: m.esame || null, daLeggere: p.daLeggere.length, due: p.due.length }; });
  if (JSON.stringify(r) !== JSON.stringify(S.riassunto || [])) { S.riassunto = r; salva(); }
}
function schedaPromemoria() {
  var P = S.promemoria || { on: true, ora: '18:30', giorni: [1, 2, 3, 4, 5] }, ore = [];
  for (var h = 6; h <= 23; h++) for (var q = 0; q < 60; q += 15) ore.push(String(h).padStart(2, '0') + ':' + String(q).padStart(2, '0'));
  var sel = (P.giorni || []).slice();
  sheet('<span class="lab">Promemoria giornaliero</span><h2 style="font-size:22px">Ricordamelo ogni giorno</h2><span style="font-size:14px">All\'ora che scegli ti arriva una notifica con quello che hai da fare oggi: capitoli da studiare e domande da ripassare. Se non c\'è niente da fare, non arriva.</span>' +
    '<div class="field"><label for="pr-ora">Ora</label><select id="pr-ora" class="in">' + ore.map(function (o) { return '<option' + (o === P.ora ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select></div>' +
    '<span class="lab">Giorni</span><div class="chips" id="pr-g">' + GIORNI_SETT.map(function (g) { return '<button type="button" data-g="' + g[0] + '" class="' + (sel.indexOf(g[0]) >= 0 ? 'on' : '') + '">' + g[1] + '</button>'; }).join('') + '</div>' +
    '<button class="btn" id="pr-ok">' + (S.promemoria && S.promemoria.on ? 'Salva' : 'Attiva il promemoria') + '</button>' + (S.promemoria && S.promemoria.on ? '<button class="btn ghost" id="pr-off" style="color:var(--kob)">Spegni il promemoria</button>' : '') +
    '<button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    r.querySelectorAll('[data-g]').forEach(function (b) { b.onclick = function () { var g = +b.dataset.g, i = sel.indexOf(g); if (i >= 0) sel.splice(i, 1); else sel.push(g); b.classList.toggle('on', i < 0); }; });
    var off = $('pr-off'); if (off) off.onclick = function () { S.promemoria = Object.assign({}, S.promemoria, { on: false }); salva(); chiudiSheet(); toast('Promemoria spento'); rerender(); };
    $('pr-ok').onclick = function () {
      if (!sel.length) return toast('Scegli almeno un giorno.');
      var salvaP = function () { S.promemoria = { on: true, ora: $('pr-ora').value, giorni: sel }; aggiornaRiassunto(); salva(); chiudiSheet(); toast('Promemoria attivo alle ' + S.promemoria.ora); rerender(); };
      var st = statoNotifiche();
      if (st === 'attive') return salvaP();
      if (st === 'da-attivare') return Notification.requestPermission().then(function (p) { if (p !== 'granted') return toast('Senza notifiche il promemoria non può arrivare: attivale dalle impostazioni.'); return iscrivi().then(function () { S.notifiche = true; salvaP(); }); }).catch(function () { toast('Non riesco ad attivare le notifiche.'); });
      if (st === 'installa') return toast('Per ricevere il promemoria aggiungi prima UniLampo alla schermata Home.');
      toast('Le notifiche sono bloccate: attivale dalle impostazioni del telefono.');
    };
  });
}

// ---------- TRACCE D'ESAME del prof ----------
var TRACCE = {};
function caricaTracce(mid) { return api('/api/tracce?uid=' + S.uid + '&mid=' + mid).then(function (x) { TRACCE[mid] = x; return x; }); }
function boxTracce(m) {
  var x = TRACCE[m.id];
  if (!x) { caricaTracce(m.id).then(function () { if (cur.view === 'test') rerender(); }).catch(function () {}); return ''; }
  var lav = x.lavoro && !x.lavoro.fine && !x.lavoro.errore && Date.now() - (x.lavoro.inizio || 0) < 600000, h = '<div class="sez">Tracce del prof</div><div class="card" style="gap:10px">';
  if (!x.tracce.length) h += '<b style="font-size:17px;font-family:\'Bricolage Grotesque\'">Allenati sullo stile del tuo prof</b><span style="font-size:14px">Carica gli esami degli anni passati (PDF o foto): capisco come chiede il professore e preparo una simulazione nel suo stile, con domande nuove prese dalle tue dispense.</span>';
  h += x.tracce.map(function (t) { return '<div class="tr2"><span class="pdf">ESAME</span><span style="flex:1"><b style="font-size:14px">' + esc(t.titolo) + '</b><br><span class="note">caricata ' + giornoIt(t.data) + '</span></span><button class="linkap" data-tvia="' + t.id + '" style="color:var(--kob)">togli</button></div>'; }).join('');
  h += '<div class="row" style="gap:8px;flex-wrap:wrap"><label class="btn ghost small" style="color:var(--blu)">+ PDF<input type="file" accept=".pdf,application/pdf" id="tr-pdf" hidden></label><label class="btn ghost small" style="color:var(--blu)">+ Foto<input type="file" accept="image/*" multiple id="tr-foto" hidden></label></div>';
  if (x.sim) h += '<div class="box rem"><span class="t">Cosa ho capito del tuo prof</span>' + esc(x.sim.stile) + (x.sim.temi && x.sim.temi.length ? '<br><b style="font-size:13px">Chiede spesso:</b> ' + x.sim.temi.map(esc).join(' · ') : '') + '</div><button class="btn" data-prof>Simulazione stile prof · ' + x.sim.domande.length + ' domande</button>';
  if (lav) h += '<div class="attesa"><span class="spin"></span>Studio le tracce e preparo le domande… (circa 1 minuto)</div>';
  else if (x.tracce.length) h += '<button class="btn ' + (x.sim ? 'ghost small" style="color:var(--blu)' : '"') + ' data-tprep>' + (x.sim ? 'Rifai la simulazione con le tracce nuove' : 'Prepara la simulazione stile prof') + '</button>' + (x.lavoro && x.lavoro.errore ? '<span class="note" style="color:var(--kob)">L\'ultima preparazione non è riuscita: riprova.</span>' : '');
  return h + '</div>';
}
function legaTracce(v, m) {
  var pdf = v.querySelector('#tr-pdf'); if (pdf) pdf.onchange = function (e) { var f = e.target.files[0]; if (!f) return; leggiFile(f).then(function (r) { salvaTraccia(m, r.testo, f.name.replace(/\.[a-z0-9]+$/i, '')); }).catch(function () { toast('Non riesco a leggere il PDF.'); }); };
  var fo = v.querySelector('#tr-foto'); if (fo) fo.onchange = function (e) { FOTO = null; nuoveFoto(m, e.target.files); if (FOTO) FOTO.dopo = function (testo, n) { salvaTraccia(m, testo, 'Traccia da ' + n + ' foto'); }; };
  v.querySelectorAll('[data-tvia]').forEach(function (b) { b.onclick = function () { if (!confirm('Togliere questa traccia?')) return; api('/api/tracce', { azione: 'via', uid: S.uid, mid: m.id, id: b.dataset.tvia }).then(function () { return caricaTracce(m.id); }).then(rerender); }; });
  var pr = v.querySelector('[data-tprep]'); if (pr) pr.onclick = function () { preparaTracce(m); };
  var pf = v.querySelector('[data-prof]'); if (pf) pf.onclick = function () { avviaTest({ tipo: 'prof', mid: m.id }); };
}
function salvaTraccia(m, testo, titolo) {
  api('/api/tracce', { azione: 'aggiungi', uid: S.uid, mid: m.id, testo: testo, titolo: titolo }).then(function () { toast('Traccia aggiunta'); return caricaTracce(m.id); }).then(function () { mostra('test'); })
    .catch(function (e) { toast(e && e.error === 'corto' ? 'Nella traccia c\'è troppo poco testo.' : 'Non riesco a salvare la traccia.'); });
}
function preparaTracce(m) {
  if (!AI.accesa) return toast(PAUSA);
  var cids = carDi(m.id).filter(function (c) { return c.stato === 'pronta'; }).map(function (c) { return c.id; });
  if (!cids.length) return toast('Prima prepara almeno una dispensa di questa materia.');
  api('/api/tracce', { azione: 'prepara', uid: S.uid, mid: m.id, materia: m.nome, cids: cids }).then(function () {
    TRACCE[m.id].lavoro = { inizio: Date.now(), fine: false }; rerender();
    var giro = function (k) { caricaTracce(m.id).then(function (x) { if (cur.view === 'test') rerender(); if (x.lavoro && !x.lavoro.fine && !x.lavoro.errore && k < 60) setTimeout(function () { giro(k + 1); }, 4000); else if (x.sim && x.lavoro && x.lavoro.fine) toast('Simulazione stile prof pronta'); }); };
    setTimeout(function () { giro(0); }, 5000);
  }).catch(function (e) { toast(erroreAI(e)); });
}

// ---------- STUDIA ----------
function vStudia() {
  var v = $('v-studia'), m = materiaCorrente(), h = '';
  if (!m) {
    v.innerHTML = '<h1 class="h1">Cosa studi?</h1><div class="hero"><span class="lab">Primo passo</span><h2>Aggiungi una materia</h2><span style="font-size:14.5px;color:#D6E6F5">Poi carichi gli appunti: UniLampo prepara la dispensa con mappa, fonti verificate, test e orale.</span>' +
      '<div class="field"><input id="pm" maxlength="80" placeholder="es. Microeconomia" autocomplete="off" style="border-color:transparent"></div><button class="btn" id="pm-ok">Aggiungi</button></div>';
    var add = function () { var n = $('pm').value.trim(); if (!n) return; var x = { id: nid('m'), nome: n }; S.materie.push(x); S.ultimaMateria = x.id; salva(); vStudia(); };
    $('pm-ok').onclick = add; $('pm').onkeydown = function (e) { if (e.key === 'Enter') add(); };
    return;
  }
  var st = statMateria(m.id), car = carDi(m.id).slice().reverse(), nq = domandeMateria(m.id).length, due = daRipassare(m.id);
  h += barraMaterie(true);
  if (S.caricamenti.length) h += '<button type="button" class="cerca" data-cerca><span>🔍</span>Cerca in tutte le dispense</button>';
  h += '<div class="hero"><div class="flex"><span class="lab">Materia</span></div><h2>' + esc(m.nome) + '<button class="ed" type="button" data-ed aria-label="Modifica nome">' + MATITA + '</button></h2>' +
    '<div class="stat"><div><b>' + (st.pct === null ? '–' : st.pct + '%') + '</b><span>risposte giuste</span></div><div><b>' + (function (k) { return k + '</b><span>' + (k === 1 ? 'dispensa' : 'dispense'); })(car.filter(function (c) { return c.stato === 'pronta'; }).length) + '</span></div><div><b>' + nq + '</b><span>' + (nq === 1 ? 'domanda' : 'domande') + '</span></div></div></div>';
  h += boxPiano(m);
  h += '<label class="up"><input type="file" id="up-file" accept=".pdf,.txt,.md,application/pdf,text/plain"><span class="plus">+</span><span><b>Carica appunti</b><span>PDF o testo · dispensa, test o mappa: scegli tu</span></span></label>';
  h += '<label class="up foto"><input type="file" id="up-foto" accept="image/*" multiple><span class="plus">📷</span><span><b>Foto degli appunti</b><span>' + (FOTO && FOTO.mid === m.id && FOTO.foto.length ? 'Hai ' + FOTO.foto.length + ' foto in corso: tocca per continuare' : 'Quaderni, appunti a mano, slide: fino a 30 foto') + '</span></span></label>';
  h += '<button class="linkap" data-incolla style="align-self:center">oppure incolla il testo</button>';
  h += boxNotifiche();
  if (car.length) h += '<div class="sez">Dispense <small>' + car.length + '</small></div>';
  car.forEach(function (c) { h += cartaDispensa(c); });
  if (!car.length) h += '<div class="empty"><b>Nessuna dispensa per ' + esc(m.nome) + '</b><span>Carica il primo PDF di appunti: in circa un minuto hai capitoli spiegati, mappa a colori, fonti e domande.</span></div>';
  h += '<div class="foot"><span class="tema" role="group" aria-label="Tema">' + [['auto', 'Automatico'], ['chiaro', 'Chiaro'], ['scuro', 'Scuro']].map(function (t) { return '<button type="button" data-tema="' + t[0] + '" class="' + (temaScelto() === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</span>' + (AI.google ? (S.account ? '<button type="button" data-account>✓ Account Google: ' + esc(S.account.email) + '</button>' : '<button type="button" data-account class="gacc">Accedi con Google per non perdere i tuoi dati</button>') : '') + '<span>Il tuo codice: <b style="user-select:all">' + esc(S.uid) + '</b></span><button type="button" data-codice>Usa i tuoi dati su un altro telefono</button><a href="/privacy" target="_blank" rel="noopener" style="color:inherit;font-size:13px">Privacy</a></div>';
  v.innerHTML = h;
  legaMaterie(v);
  v.querySelector('[data-ed]').onclick = function () { schedaMateria(m); };
  legaPiano(v, m);
  var cb = v.querySelector('[data-cerca]'); if (cb) cb.onclick = function () { apriCerca(); };
  $('up-file').onchange = function (e) { var f = e.target.files[0]; if (f) caricaFile(m, f); e.target.value = ''; };
  $('up-foto').onchange = function (e) { nuoveFoto(m, e.target.files); e.target.value = ''; };
  if (FOTO && FOTO.mid === m.id && FOTO.foto.length) v.querySelector('.up.foto').onclick = function (e) { e.preventDefault(); schedaFoto(m); };
  v.querySelector('[data-incolla]').onclick = function () { incolla(m); };
  var nb = v.querySelector('[data-notif]'); if (nb) nb.onclick = attivaNotifiche;
  v.querySelector('[data-codice]').onclick = schedaCodice;
  var acc = v.querySelector('[data-account]'); if (acc) acc.onclick = schedaAccount;
  v.querySelectorAll('[data-tema]').forEach(function (b) { b.onclick = function () { impostaTema(b.dataset.tema); rerender(); }; });
  v.querySelectorAll('[data-apri]').forEach(function (b) { b.onclick = function () { mostra('dispensa', b.dataset.apri); }; });
  v.querySelectorAll('[data-test]').forEach(function (b) { b.onclick = function () { avviaTest({ tipo: 'verifica', cid: b.dataset.test }); }; });
  v.querySelectorAll('[data-orale]').forEach(function (b) { b.onclick = function () { S.ultimaMateria = m.id; S.oraleCid = b.dataset.orale; salva(); mostra('orale'); }; });
  v.querySelectorAll('[data-agg]').forEach(function (b) { b.onclick = function () { aggiungiParte(b.dataset.agg); }; });
  v.querySelectorAll('[data-riprendi]').forEach(function (b) { b.onclick = function () { var c = S.caricamenti.find(function (x) { return x.id === b.dataset.riprendi; }); if (c) prepara(c); }; });
}
// Elenco delle fasi con spunte: si vede sempre a che punto è e, se si ferma, dove.
function fasi(j) {
  var k = j.conta || {}, n = k.n || 0, err = !!j.errore, p = j.parti || { dispensa: true }, righe = [
    ['Argomenti', k.argomenti ? 'trovati: ' + n : '', k.argomenti ? 1 : 0, 1, true],
    ['Fonti affidabili', n ? (k.fonti || 0) + ' di ' + n : '', k.fonti || 0, n || 1, p.dispensa],
    ['Capitoli', n ? (k.capitoli || 0) + ' di ' + n : '', k.capitoli || 0, n || 1, p.dispensa],
    ['Domande', n ? (k.domande || 0) + ' di ' + n : '', k.domande || 0, n || 1, p.dispensa || p.test],
    ['Mappa', '', k.mappa || 0, 1, p.dispensa || p.mappa]].filter(function (r) { return r[4]; }), primoAperto = -1;
  righe.forEach(function (r, i) { if (primoAperto < 0 && r[2] < r[3]) primoAperto = i; });
  return '<div class="steps">' + righe.map(function (r, i) {
    var fatto = r[2] >= r[3], ora = i === primoAperto, cl = fatto ? 'fatto' : ora ? (err ? 'err' : 'ora') : '';
    return '<div class="' + cl + '"><i>' + (fatto ? '✓' : ora ? (err ? '!' : '…') : i + 1) + '</i><span><b>' + r[0] + '</b>' + (r[1] ? ' · ' + r[1] : '') + (ora && err ? ' · <b style="color:var(--kob)">si è fermato qui</b>' : '') + '</span></div>';
  }).join('') + '</div>';
}
function cartaDispensa(c) {
  var j = JOBS[c.id], d = dispLocale(c.id), nCap = d ? Object.keys(d.capitoli || {}).length : 0, nArg = d ? d.argomenti.length : 0;
  if (c.stato === 'pronta') {
    var nq = domandeDi(c.id).length, p = partiDi(c), et = etichettaParti(p), nRami = d && d.mappa ? d.mappa.rami.length : 0;
    var info = p.dispensa ? nCap + (nCap === 1 ? ' capitolo' : ' capitoli') + (d && d.pagine ? ' da ' + d.pagine + (d.tipoPagine === 'parte' ? ' parti' : ' pagine') : '') + ' · ' + nq + ' domande' : [nq ? nq + ' domande' : '', nRami ? 'mappa: ' + nRami + ' rami' : ''].filter(Boolean).join(' · ');
    var agg = p.dispensa ? '' : '<div class="row" style="gap:14px">' + (!p.test ? '<button class="linkap" data-agg="' + c.id + ':test">+ Aggiungi il test</button>' : '') + (!p.mappa ? '<button class="linkap" data-agg="' + c.id + ':mappa">+ Aggiungi la mappa</button>' : '') + '<button class="linkap" data-agg="' + c.id + ':dispensa" style="color:var(--blu2)">crea la dispensa completa</button></div>';
    if (c.condivisa) { agg = ''; info = (nCap ? nCap + (nCap === 1 ? ' capitolo' : ' capitoli') + ' · ' : '') + nq + ' domande'; }
    return '<div class="dc"><button class="tt" data-apri="' + c.id + '"><span><h3>' + esc(c.titolo) + '</h3><span class="note">' + (c.condivisa ? '<span class="tag" style="margin-right:6px">da ' + esc(c.autore || '') + '</span>' : '') + (et ? '<span class="tag grey" style="margin-right:6px">' + et + '</span>' : '') + info + '</span></span><span class="go">›</span></button>' +
      (nq ? '<div class="row"><button class="btn v small" data-test="' + c.id + '">Test</button><button class="btn ghost small" data-orale="' + c.id + '" style="color:var(--blu)">Orale</button></div>' : '') + agg + '</div>';
  }
  var pct = j ? Math.round(j.fatti / Math.max(1, j.totali) * 100) : 0, testo = j ? (j.errore ? j.errore : j.fase) : 'Preparazione interrotta';
  var eta = '';
  if (j && !j.errore && j.stimaMs != null && j.agg) { var fine = Math.max(Date.now() + 30000, j.agg + j.stimaMs), mm = Math.max(1, Math.round((fine - Date.now()) / 60000)); eta = '<div class="eta"><span>⏱️</span><span style="flex:1">Pronta verso le <b>' + oraIt(fine) + '</b><br><span class="note">mancano circa ' + mm + (mm === 1 ? ' minuto' : ' minuti') + ' · stima</span></span></div>'; }
  if (j && j.ripresa && !j.errore) eta = '<div class="cop lav" style="border-style:solid"><b>🔄 Ripresa da sola alle ' + oraIt(j.ripresa.ora) + '</b><span>Mi ero fermato' + (j.ripresa.dove ? ' («' + esc(j.ripresa.dove.replace(/…$/, '')) + '»)' : '') + '. Ho ripreso da lì: le parti già pronte non si rifanno e non costano di nuovo.</span></div>' + eta;
  if (j && j.errore && j.auto) eta = '<div class="cop lav" style="border-style:solid"><b>🔄 ' + (j.tetto ? 'Riparte da sola domani' : 'Riparte da sola entro qualche minuto') + '</b><span>' + (j.tetto ? 'Oggi è finito il budget dell\'AI: domani mattina continuo da dove mi sono fermato, senza rifare le parti pronte.' : 'Non devi fare niente: continuo da dove mi sono fermato. Se hai fretta, premi «Riprendi».') + '</span></div>';
  return '<div class="dc lav"><div class="tt"><span><h3>' + esc(c.titolo) + '</h3><span class="note">' + esc(j && j.errore ? 'Si è fermato: ' + j.errore : testo) + '</span></span>' + (j && !j.errore ? '<span class="spin"></span>' : '') + '</div>' + eta + (j ? fasi(j) : '') +
    '<div class="bar"><i style="width:' + pct + '%"></i></div>' + (j && !j.errore ? '<span class="note">Puoi anche chiudere l\'app: continuo io. Quando torni la trovi qui.</span>' : '') +
    (nCap ? '<button class="btn small" data-apri="' + c.id + '">Inizia a leggere →</button>' : '') +
    (!j || j.errore ? '<button class="btn v small" data-riprendi="' + c.id + '"' + (AI.accesa ? '' : ' disabled') + '>Riprendi da dove si è fermata</button>' + (AI.accesa ? '' : notaAI()) : '') + '</div>';
}
function aggiungiParte(x) {
  var q = x.split(':'), c = S.caricamenti.find(function (k) { return k.id === q[0]; }); if (!c) return;
  if (!AI.accesa) return toast(PAUSA);
  var o = {}; o[q[1]] = true; prepara(c, o);
  if (cur.view === 'dispensa') mostra('studia');
}
function usaCodiceNuovo(c) {
  c = c || nuovoCodice();
  S = { uid: c, materie: [], caricamenti: [], risposte: {}, orali: [], creato: new Date().toISOString() };
  JOBS = {}; SEGUO = {}; salva(); chiudiSheet(); toast('Il tuo codice ora è ' + c); mostra('studia');
}
function schedaCodice() {
  sheet('<h2 style="font-size:22px">Il tuo codice</h2><span style="font-size:14px">Con questo codice ritrovi materie, dispense e progressi su un altro telefono.</span><b style="font-family:\'Bricolage Grotesque\';font-size:22px;user-select:all">' + esc(S.uid) + '</b>' +
    '<div class="field"><label for="s-cod">Usa un altro codice</label><input id="s-cod" placeholder="u…" autocomplete="off" autocapitalize="off"></div><button class="btn" id="s-usa">Passa a questo codice</button><button class="btn ghost" id="s-nuovo" style="color:var(--blu)">Crea un codice nuovo, vuoto</button><span class="note" style="font-size:12.5px">Cambiando codice, i dati del codice di prima restano salvati: chi ha quel codice li ritrova.</span><button class="btn ghost" data-close style="color:var(--blu2)">Chiudi</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    if ($('benv')) { r.querySelector('#s-nuovo').style.display = 'none'; r.querySelector('h2').textContent = 'Entra con il codice'; var sp = r.querySelector('h2').nextElementSibling; sp.textContent = 'Scrivi il codice che trovi in fondo all\'app, sul telefono dove hai già studiato.'; sp.nextElementSibling.style.display = 'none'; r.querySelector('label[for=s-cod]').textContent = 'Il tuo codice'; r.querySelector('#s-usa').textContent = 'Entra'; r.querySelector('.note').style.display = 'none'; }
    r.querySelector('#s-nuovo').onclick = function () { if (confirm('Crei un codice nuovo e riparti da zero su questo telefono?')) usaCodiceNuovo(); };
    r.querySelector('#s-usa').onclick = function () {
      var c = $('s-cod').value.trim().toLowerCase(); if (!/^u[a-z0-9]{8,30}$/.test(c)) return toast('Codice non valido.');
      api('/api/dati?uid=' + c).then(function (x) { if (!x.data) { if ($('benv')) return toast('Nessun dato con questo codice: controlla di averlo scritto bene.'); if (confirm('Nessun dato con il codice ' + c + '. Lo uso come tuo codice nuovo, partendo da zero?')) usaCodiceNuovo(c); return; } S = x.data; S.uid = c; try { localStorage.setItem('unilampo', JSON.stringify(S)); } catch (e) {} chiudiSheet(); chiudiBenvenuto(); toast('Fatto: dati caricati'); S.caricamenti.forEach(function (k) { dispCarica(k.id).then(function () { if (cur.view === 'studia') rerender(); }); }); mostra('studia'); }).catch(function () { toast('Non riesco a controllare il codice.'); });
    };
  });
}
// Cosa preparare dal testo caricato: dispensa completa, solo test, solo mappa, test + mappa.
function partiDi(c) { return (c && c.parti) || { dispensa: true }; }
function etichettaParti(p) { return p.dispensa ? '' : p.test && p.mappa ? 'Test + mappa' : p.test ? 'Solo test' : 'Solo mappa'; }
// Tempo stimato: dai tempi medi misurati sul server (AI.tempi), stessi calcoli del server.
var TEMPI_BASE = { argomenti: 25000, ricerca: 30000, capitolo: 45000, domande: 15000, mappa: 35000, domandeT: 18000, mappaT: 25000 };
function quantoManca(P, n, c) {
  var T = AI.tempi || TEMPI_BASE, lotti = function (k, par) { return Math.ceil(Math.max(0, k) / par); }, ms = 0, N = n || 8; c = c || {};
  if (!c.argomenti) ms += T.argomenti;
  if (P.dispensa) { ms += lotti(N - (c.fonti || 0), 4) * T.ricerca + lotti(N - (c.capitoli || 0), 4) * (T.capitolo + T.domande); if (!c.mappa) ms += T.mappa; }
  else { if (P.test) ms += lotti(N - (c.domande || 0), 4) * T.domandeT; if (P.mappa && !c.mappa) ms += T.mappaT; }
  return ms;
}
function minuti(ms) { var lo = Math.max(1, Math.round(ms * 0.8 / 60000)), hi = Math.max(lo + 1, Math.round(ms * 1.3 / 60000)); return lo === 1 && hi <= 2 ? '1–2 min' : lo + '–' + hi + ' min'; }
function oraIt(t) { return new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); }
function scegliParti(nome, fatto, pagine) {
  var nArg = Math.max(2, Math.min(20, Math.round((pagine || 8) / 2.5))), durata = { dispensa: { dispensa: true }, test: { test: true }, mappa: { mappa: true }, testmappa: { test: true, mappa: true } };
  var scelte = [['dispensa', '📘', 'Dispensa completa', 'Capitoli spiegati, fonti verificate, mappa, test e orale.'], ['test', '✅', 'Solo test', 'Domande a crocette e per l\'orale, direttamente dal testo. Ideale se è già una dispensa.'], ['mappa', '🗺️', 'Solo mappa', 'Una mappa a colori dei concetti principali.'], ['testmappa', '🧩', 'Test + mappa', 'Le due cose insieme, senza riscrivere il testo.']], sel = 'dispensa';
  var disegna = function (r) {
    r.querySelector('#sp-opts').innerHTML = scelte.map(function (x) { var on = x[0] === sel; return '<button type="button" class="dc" data-sp="' + x[0] + '" style="flex-direction:row;align-items:center;gap:14px;text-align:left;border:2px solid ' + (on ? 'var(--blu)' : 'var(--soft)') + ';' + (on ? 'background:var(--card2);' : '') + 'color:var(--ink);padding:13px 14px"><span style="font-size:28px">' + x[1] + '</span><span style="flex:1"><b style="font-size:16.5px;font-family:\'Bricolage Grotesque\'">' + x[2] + '</b><br><span class="note" style="font-size:13px">' + x[3] + '</span><br><span class="note" style="font-size:12.5px;font-weight:700;color:var(--blu2)">⏱ circa ' + minuti(quantoManca(durata[x[0]], nArg, {})) + '</span></span><span style="flex:none;width:24px;height:24px;border-radius:50%;border:2px solid var(--blu);' + (on ? 'background:var(--blu);box-shadow:inset 0 0 0 4px #fff;' : '') + '"></span></button>'; }).join('');
    r.querySelectorAll('[data-sp]').forEach(function (b) { b.onclick = function () { sel = b.dataset.sp; disegna(r); }; });
  };
  sheet('<span class="lab">' + esc(nome) + '</span><h2 style="font-size:24px">Cosa ti serve?</h2><div id="sp-opts" style="display:flex;flex-direction:column;gap:9px"></div><button class="btn" id="sp-ok">Prepara</button><button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
    disegna(r); r.querySelector('[data-close]').onclick = chiudiSheet;
    r.querySelector('#sp-ok').onclick = function () { chiudiSheet(); fatto(sel === 'dispensa' ? { dispensa: true } : sel === 'test' ? { test: true } : sel === 'mappa' ? { mappa: true } : { test: true, mappa: true }); };
  });
}
function incolla(m) {
  sheet('<h2 style="font-size:22px">Incolla gli appunti</h2><textarea class="in" id="ic" rows="9" placeholder="Incolla qui il testo"></textarea><button class="btn" id="ic-ok">Avanti</button><button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    r.querySelector('#ic-ok').onclick = function () { var t = $('ic').value.trim(); if (t.length < 200) return toast('Il testo è troppo corto.'); chiudiSheet(); setTimeout(function () { scegliParti('Testo incollato', function (p) { nuovoCaricamento(m, t, '', 'Appunti incollati', p); }, Math.ceil(t.length / 2500)); }, 250); };
  });
}
function caricaFile(m, f) {
  toast('Leggo ' + f.name + '…');
  leggiFile(f).then(function (r) {
    if (r.testo.replace(/\[\[PAGINA \d+\]\]/g, '').trim().length < 200) { sheet('<h2 style="font-size:21px">Testo non trovato</h2><span style="font-size:14.5px">Questo PDF sembra una scansione (immagini, non testo). Per ora UniLampo legge solo PDF con testo selezionabile: prova a esportarlo di nuovo, oppure incolla il testo.</span><button class="btn" data-close>Ho capito</button>', function (x) { x.querySelector('[data-close]').onclick = chiudiSheet; }); return; }
    scegliParti(f.name + (r.pagine ? ' · ' + r.pagine + (r.pagine === 1 ? ' pagina' : ' pagine') : ''), function (p) { nuovoCaricamento(m, r.testo, f.name, f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 100), p); }, r.pagine);
  }).catch(function () { toast('Non riesco a leggere il file.'); });
}
function nuovoCaricamento(m, testo, file, titolo, parti) {
  if (!AI.accesa) { toast(PAUSA); }
  var cid = nid('c');
  parti = parti || { dispensa: true };
  api('/api/caricamento', { uid: S.uid, cid: cid, materia: m.nome, titolo: titolo, file: file, testo: testo, parti: parti }).then(function (r) {
    var c = { id: cid, materiaId: m.id, titolo: titolo, file: file, data: new Date().toISOString(), caratteri: r.caratteri, stato: 'nuovo', parti: parti };
    S.caricamenti.push(c); salva();
    if (r.tagliato) sheet('<h2 style="font-size:21px">File molto lungo</h2><span style="font-size:14.5px">Leggo le pagine da 1 a ' + r.pagine + ' su ' + r.pagineTotali + '. Per le pagine da ' + (r.pagine + 1) + ' in poi carica un secondo file: così ogni pagina finisce nella dispensa, senza tagli.</span><button class="btn" data-close>Ho capito</button>', function (x) { x.querySelector('[data-close]').onclick = chiudiSheet; });
    if (AI.accesa) prepara(c); else rerender();
  }).catch(function (e) { toast(e && e.error === 'corto' ? 'Il testo è troppo corto.' : 'Non riesco a salvare: controlla la connessione.'); });
}

// ---------- preparazione della dispensa, in parallelo ----------
var JOBS = {};
function aggiornaVista() { if (cur.view === 'studia' || (cur.view === 'dispensa')) rerender(); }
function aParti(lista, quanti, fn) { // esegue fn su ogni elemento, al massimo `quanti` alla volta
  var i = 0, err = null;
  return new Promise(function (ok, ko) {
    var attivi = 0;
    var avanti = function () {
      if (err) return;
      if (i >= lista.length && attivi === 0) return ok();
      while (attivi < quanti && i < lista.length) { var x = lista[i++]; attivi++; fn(x).then(function () { attivi--; avanti(); }, function (e) { err = e; ko(e); }); }
    };
    avanti();
  });
}
// Di base la dispensa la prepara il server, in background: continua anche ad app chiusa.
// Se il background non parte, la prepara il telefono (riserva).
var SEGUO = {};
function prepara(c, aggiungi) {
  if (JOBS[c.id] && !JOBS[c.id].errore) return;
  var p = partiDi(c); aggiungi = aggiungi || {};
  c.parti = { dispensa: !!(p.dispensa || aggiungi.dispensa), test: !!(p.test || aggiungi.test), mappa: !!(p.mappa || aggiungi.mappa) };
  c.stato = 'nuovo'; if (Object.keys(aggiungi).length) c.dopo = Date.now(); else delete c.dopo; salva();
  JOBS[c.id] = { fase: 'Avvio la preparazione…', fatti: 0, totali: 10, errore: '', parti: c.parti }; aggiornaVista();
  var m = materia(c.materiaId);
  fetch('/api/prepara', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ uid: S.uid, cid: c.id, materia: m ? m.nome : '', parti: c.parti }) })
    .then(function (r) { if (r.status === 202 || r.ok) setTimeout(function () { segui(c); }, 2500); else { delete JOBS[c.id]; preparaQui(c); } })
    .catch(function () { delete JOBS[c.id]; preparaQui(c); });
}
// Controlla ogni pochi secondi a che punto è il lavoro sul server.
function segui(c) {
  if (SEGUO[c.id]) return; SEGUO[c.id] = true;
  var giro = function () {
    dispCarica(c.id).then(function (d) {
      var L = d && d.lavoro;
      if (L && c.dopo && (L.inizio || 0) < c.dopo - 15000) L = null; // è il lavoro precedente: aspetto quello nuovo
      if (d && d.titolo && (c.titolo === c.file || c.titolo === String(c.file || '').replace(/\.[a-z0-9]+$/i, '') || c.titolo === 'Appunti incollati')) { c.titolo = d.titolo; salva(); }
      if (!L) { SEGUO[c.id] = (SEGUO[c.id] === true ? 1 : SEGUO[c.id] + 1); if (SEGUO[c.id] > 15) { SEGUO[c.id] = false; return; } setTimeout(giro, 3000); return; } // il server sta ancora partendo
      if (L.fine) { c.stato = 'pronta'; if (L.parti) c.parti = L.parti; delete c.dopo; salva(); delete JOBS[c.id]; SEGUO[c.id] = false; toast('Pronto: ' + c.titolo); aggiornaVista(); return; }
      var auto = L.errore !== 'spenta' && (L.riprese || 0) < 3;
      if (L.errore) { c.stato = 'parziale'; salva(); JOBS[c.id] = { fase: L.dove || L.fase, fatti: L.fatti, totali: L.totali, conta: L.conta, parti: L.parti, errore: erroreAI({ error: L.errore }), auto: auto, tetto: L.errore === 'tetto' }; SEGUO[c.id] = false; aggiornaVista(); if (auto) { SEGUO[c.id] = true; setTimeout(giro, 30000); } return; }
      if (Date.now() - (L.agg || 0) > 12 * 60000) { c.stato = 'parziale'; salva(); JOBS[c.id] = { fase: L.fase, fatti: L.fatti, totali: L.totali, conta: L.conta, parti: L.parti, errore: 'La preparazione si è interrotta.' }; SEGUO[c.id] = false; aggiornaVista(); return; }
      JOBS[c.id] = { fase: L.fase, fatti: L.fatti, totali: L.totali, conta: L.conta, parti: L.parti, errore: '', stimaMs: L.stimaMs, agg: L.agg, ripresa: L.ripresa }; aggiornaVista();
      setTimeout(giro, 4000);
    }).catch(function () { setTimeout(giro, 6000); });
  };
  giro();
}
function preparaQui(c) {
  if (JOBS[c.id] && !JOBS[c.id].errore) return;
  var j = JOBS[c.id] = { fase: 'Leggo gli argomenti…', fatti: 0, totali: 10, errore: '' };
  var ricarica = function () { return dispCarica(c.id); };
  var passo = function (nome, extra) { return genera(c.id, nome, extra).then(function (r) { j.fatti++; return r; }); };
  aggiornaVista();
  dispCarica(c.id).then(function (d) {
    d = d || { argomenti: [] };
    return (d.argomenti.length ? Promise.resolve(d) : passo('argomenti').then(function (r) { if (r.dato.titolo && (c.titolo === c.file || c.titolo === String(c.file || '').replace(/\.[a-z0-9]+$/i, '') || c.titolo === 'Appunti incollati')) c.titolo = r.dato.titolo; salva(); return ricarica(); }));
  }).then(function (d) {
    var n = d.argomenti.length, idx = d.argomenti.map(function (a, i) { return i; }), P = partiDi(c);
    j.parti = P;
    if (!P.dispensa) { // solo test e/o mappa, direttamente dal testo
      j.totali = 1 + (P.test ? n : 0) + (P.mappa ? 1 : 0); j.fatti = 1; j.fase = P.test ? 'Preparo le domande…' : 'Disegno la mappa…'; aggiornaVista();
      return (P.test ? aParti(idx.filter(function (i) { return !d.domande[i]; }), 4, function (i) { return passo('domandeT', { indice: i }).then(aggiornaVista); }) : Promise.resolve())
        .then(function () { if (!P.mappa || d.mappa) return; j.fase = 'Disegno la mappa…'; aggiornaVista(); return passo('mappaT'); }).then(ricarica);
    }
    j.totali = 1 + n * 3 + 1; j.fatti = 1 + Object.keys(d.ricerca).length + Object.keys(d.capitoli).length + Object.keys(d.domande).length + (d.mappa ? 1 : 0);
    j.fase = 'Cerco fonti affidabili per ' + n + (n === 1 ? ' argomento…' : ' argomenti…'); aggiornaVista();
    return aParti(idx.filter(function (i) { return !d.ricerca[i]; }), 4, function (i) { return passo('ricerca', { indice: i }).then(aggiornaVista); })
      .then(ricarica).then(function (d2) {
        j.fase = 'Scrivo i capitoli…'; aggiornaVista();
        var capEDom = function (i) {
          return (d2.capitoli[i] ? Promise.resolve() : passo('capitolo', { indice: i }).then(ricarica).then(function () { j.fase = 'Scrivo i capitoli · ' + Object.keys((dispLocale(c.id) || {}).capitoli || {}).length + ' di ' + n + ' pronti'; aggiornaVista(); }))
            .then(function () { return d2.domande[i] ? null : passo('domande', { indice: i }); });
        };
        // il primo capitolo da solo (prepara la memoria condivisa degli appunti), poi gli altri insieme
        return capEDom(0).then(function () { return aParti(idx.slice(1), 3, capEDom); });
      }).then(ricarica).then(function (d3) {
        if (d3.mappa) return d3;
        j.fase = 'Disegno la mappa…'; aggiornaVista();
        return passo('mappa').then(ricarica);
      });
  }).then(function () {
    c.stato = 'pronta'; salva(); delete JOBS[c.id]; toast('Pronto: ' + c.titolo); aggiornaVista();
  }).catch(function (e) {
    c.stato = 'parziale'; salva(); j.errore = erroreAI(e); ricarica().then(aggiornaVista);
  });
}

// ---------- MAPPA: centro, rami con foglie, linee colorate, collegamenti ----------
function mappaHTML(d, c, conCapitoli) {
  var M = d.mappa, rami = M.rami.slice(0, 6), n = rami.length, sopra = n >= 4 ? 2 : (n === 3 ? 1 : 0);
  var nodo = function (r, k) {
    var key = 'r' + k, gia = d.approfondimenti[key], largo = (k >= sopra && (n - sopra) % 2 === 1 && k === n - 1) || (k < sopra && sopra === 1);
    return '<div class="node c' + ((k % 6) + 1) + (largo ? ' largo' : '') + '" data-k="' + k + '"><div class="nt"><span class="nn">' + (k + 1) + '</span><b>' + esc(r.titolo) + '</b></div>' +
      '<div class="tx">' + marca(r.testo) + '</div>' + (r.foglie && r.foglie.length ? '<ul class="fo">' + r.foglie.map(function (f) { return '<li>' + marca(f) + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="nb">' + (conCapitoli && d.capitoli[r.capitolo - 1] ? '<button type="button" class="vai" data-vai="' + (r.capitolo - 1) + '">Cap. ' + r.capitolo + ' →</button>' : '') +
      '<button type="button" class="ap" data-ap="' + key + '" data-cap="' + Math.max(0, r.capitolo - 1) + '" data-txt="' + esc(r.titolo + ': ' + String(r.testo).replace(/\[\[[gcru]\|([^\]]*)\]\]/g, '$1')) + '">' + (gia ? 'Approfondito ✓' : '+ Approfondisci') + '</button></div></div>';
  };
  var h = '<div class="paper mappa"><div class="mtop"><span class="lab">Mappa · parti dal centro e segui i colori</span></div>' +
    '<div class="legend"><span><s style="background:var(--y)"></s>concetto chiave</span><span><s style="background:var(--b)"></s>definizione</span><span><s style="background:var(--r)"></s>trappola</span><span><u style="text-decoration-color:var(--u);text-decoration-thickness:2px">formula · dato</u></span></div>' +
    '<div class="map"><svg class="linee" aria-hidden="true"></svg>' + rami.slice(0, sopra).map(function (r, k) { return nodo(r, k); }).join('') +
    '<div class="core"><b>' + esc(M.centro || c.titolo) + '</b>' + (M.sottotitolo ? '<span>' + esc(M.sottotitolo) + '</span>' : '') + '</div>' +
    rami.slice(sopra).map(function (r, k) { return nodo(r, k + sopra); }).join('') + '</div>';
  if (M.collegamenti && M.collegamenti.length) h += '<div class="colleg"><span class="lab">Collegamenti tra i rami</span>' + M.collegamenti.map(function (x) {
    return '<div><span class="cp"><i class="c' + (((x.da - 1) % 6) + 1) + '">' + x.da + '</i>⟷<i class="c' + (((x.a - 1) % 6) + 1) + '">' + x.a + '</i></span><span>' + esc(x.perche) + '</span></div>'; }).join('') + '</div>';
  return h + '</div>';
}
function lineeMappa(map) {
  if (!map) return;
  var disegna = function () {
    var svg = map.querySelector('svg.linee'), core = map.querySelector('.core'); if (!svg || !core || !map.offsetWidth) return;
    var R = map.getBoundingClientRect(), C = core.getBoundingClientRect(), cx = C.left - R.left + C.width / 2, cTop = C.top - R.top, cBot = C.bottom - R.top, p = '', rr = 9;
    svg.setAttribute('viewBox', '0 0 ' + R.width + ' ' + R.height); svg.style.height = R.height + 'px';
    map.querySelectorAll('.node').forEach(function (nd) {
      var B = nd.getBoundingClientRect(), x0 = B.left - R.left, x1 = B.right - R.left, y0 = B.top - R.top, col = getComputedStyle(nd).getPropertyValue('--cb').trim(), su = B.bottom - R.top <= cTop + 1, d;
      if (nd.classList.contains('largo')) d = su ? 'M' + cx + ' ' + cTop + ' L' + cx + ' ' + (B.bottom - R.top) : 'M' + cx + ' ' + cBot + ' L' + cx + ' ' + y0;
      else {
        var sx = x1 < cx ? x1 : x0, dir = x1 < cx ? -1 : 1, y = y0 + 19, sy = su ? cTop : cBot, v = su ? 1 : -1;
        var cs = cx + dir * 3; d = 'M' + cs + ' ' + sy + ' L' + cs + ' ' + (y + v * rr) + ' Q' + cs + ' ' + y + ' ' + (cs + dir * rr) + ' ' + y + ' L' + sx + ' ' + y;
        p += '<circle cx="' + sx + '" cy="' + y + '" r="4" fill="' + col + '"/>';
      }
      p = '<path d="' + d + '" stroke="' + col + '"/>' + p;
    });
    svg.innerHTML = p + '<circle cx="' + cx + '" cy="' + cTop + '" r="3.5" fill="#0F2350"/><circle cx="' + cx + '" cy="' + cBot + '" r="3.5" fill="#0F2350"/>';
  };
  disegna(); setTimeout(disegna, 120); if (document.fonts && document.fonts.ready) document.fonts.ready.then(disegna);
  if (!lineeMappa.su) { lineeMappa.su = true; window.addEventListener('resize', function () { var m = document.querySelector('#v-dispensa .map'); if (m) lineeMappa(m); }); }
}

// Quanto del file è entrato nella dispensa: lo dice sempre, anche quando non ha finito.
function copertura(c, d, j) {
  if (!d.pagine) return '';
  var P = partiDi(c), n = d.argomenti.length, fatti = P.dispensa ? Object.keys(d.capitoli).length : Object.keys(d.domande).length, cosa = P.dispensa ? 'capitoli' : 'gruppi di domande';
  var unita = d.tipoPagine === 'parte' ? 'parti' : 'pagine', h = '';
  if (d.tagliato) h += '<div class="cop ko"><b>File troppo lungo: ho letto ' + unita + ' 1–' + d.pagine + ' su ' + d.pagineTotali + '.</b><span>Per il resto carica un secondo file: così nessuna pagina resta fuori.</span></div>';
  if (!n || (!P.dispensa && !P.test)) return h;
  var manc = d.argomenti.filter(function (a, i) { return P.dispensa ? !d.capitoli[i] : !d.domande[i]; });
  var range = function (l) { var r = []; l.forEach(function (a) { var u = r[r.length - 1]; if (u && a.da <= u[1] + 1) u[1] = Math.max(u[1], a.a); else r.push([a.da, a.a]); }); return r.map(function (x) { return x[0] + (x[1] > x[0] ? '–' + x[1] : ''); }).join(', '); };
  var pl = function (k, uno, tanti) { return k + ' ' + (k === 1 ? uno : tanti); };
  if (!manc.length) h += '<div class="cop ok"><b>✓ Copertura completa</b><span>' + (d.tipoPagine === 'parte' ? pl(d.pagine, 'parte letta', 'parti lette') : pl(d.pagine, 'pagina letta', 'pagine lette')) + ' → ' + (P.dispensa ? pl(n, 'capitolo', 'capitoli') : pl(n, 'argomento con le sue domande', 'argomenti con le loro domande')) + '. Ogni ' + (P.dispensa ? 'capitolo' : 'argomento') + ' indica da dove viene: tocca le pagine per vedere il testo originale.</span></div>';
  else if (j && !j.errore) h += '<div class="cop lav"><b>In scrittura: ' + fatti + ' di ' + n + ' ' + cosa + '</b><span>Mancano ancora le ' + unita + ' ' + range(manc) + '.</span></div>';
  else h += '<div class="cop wa"><b>Non ho finito: ' + fatti + ' di ' + n + ' ' + cosa + '</b><span>Mancano le ' + unita + ' ' + range(manc) + '. Il resto è già qui sotto.</span><button class="btn v small" data-riprendi="' + c.id + '">Completa le parti mancanti</button></div>';
  return h;
}
function mostraPagina(c, d, n) {
  var nome = d.tipoPagine === 'parte' ? 'Parte ' + n : 'Pagina ' + n;
  sheet('<span class="lab">Dai tuoi appunti · ' + esc(c.file || 'testo incollato') + '</span><h2 style="font-size:22px">' + nome + '</h2><div id="pg-t" class="orig"><span class="spin"></span></div><button class="btn ghost" data-close style="color:var(--blu2)">Chiudi</button>', function (r) {
    r.querySelector('[data-close]').onclick = chiudiSheet;
    api(c.condivisa ? '/api/gruppi?s=' + c.condivisa + '&pagina=' + n : '/api/caricamento?uid=' + S.uid + '&cid=' + c.id + '&pagina=' + n).then(function (x) { var e = $('pg-t'); if (e) e.textContent = x.testo || '(pagina vuota)'; }).catch(function () { var e = $('pg-t'); if (e) e.textContent = 'Non riesco a caricare la pagina.'; });
  });
}

// ---------- DISPENSA ----------
function vDispensa(cid) {
  var v = $('v-dispensa'), c = S.caricamenti.find(function (x) { return x.id === cid; }); if (!c) return mostra('studia');
  var d = dispLocale(cid);
  if (!d) { v.innerHTML = '<div class="card"><span class="spin"></span></div>'; dispCarica(cid).then(function (x) { if (x && cur.view === 'dispensa') vDispensa(cid); else if (!x) v.innerHTML = '<div class="empty">Dispensa non trovata.</div>'; }); return; }
  FONTI_VIS = { fonti: d.fonti || [], tipo: d.tipoPagine || 'pagina' };
  var j = JOBS[cid], m = materia(c.materiaId), h = '<button class="back" data-b>← ' + esc(m ? m.nome : 'Studia') + '</button><h1 class="h1" style="font-size:28px">' + esc(c.titolo || d.titolo) + '</h1>';
  if (c.condivisa) h += '<div class="cop lav"><b>Condivisa da ' + esc(c.autore || 'un compagno') + (c.gruppo ? ' · gruppo ' + esc(c.gruppo) : '') + '</b><span>' + (c.tolta ? 'L\'autore ha tolto la condivisione: vedi l\'ultima versione salvata.' : 'Sola lettura: test, orale, ricerca e ripasso funzionano come per le tue.') + '</span></div>';
  h += c.condivisa ? '' : copertura(c, d, j);
  if (j && !(j.errore && d.pagine)) h += '<div class="dc lav"><div class="attesa">' + (j.errore ? '<b style="color:var(--kob)">Si è fermato: ' + esc(j.errore) + '</b>' : '<span class="spin"></span>' + esc(j.fase)) + '</div>' + fasi(j) + '<div class="bar"><i style="width:' + Math.round(j.fatti / Math.max(1, j.totali) * 100) + '%"></i></div></div>';
  if (d.mappa && d.mappa.rami && d.mappa.rami.length) h += mappaHTML(d, c, partiDi(c).dispensa);
  var pp = partiDi(c);
  if (!pp.dispensa && d.argomenti.length) {
    h += '<div class="paper"><span class="lab">Argomenti del testo</span>' + d.argomenti.map(function (a, i) { var nd = ((d.domande[i] || {}).crocette || []).length; return '<p style="margin:8px 0"><span class="n" style="display:inline-grid;place-items:center;width:24px;height:24px;border-radius:7px;background:var(--blu);color:#fff;font-weight:700;font-size:13px;margin-right:8px">' + (i + 1) + '</span><b>' + esc(a.titolo) + '</b>' + (a.da ? ' <button type="button" class="pp" data-pag="' + a.da + '">pp. ' + a.da + (a.a > a.da ? '–' + a.a : '') + '</button>' : '') + (nd ? ' <span class="note">· ' + nd + ' domande</span>' : '') + '<br><span class="note">' + esc(a.descrizione || '') + '</span></p>'; }).join('') + '</div>';
    if (!j) h += '<div class="row" style="gap:10px;flex-wrap:wrap">' + (!pp.test ? '<button class="btn small" data-agg="' + cid + ':test">+ Crea il test</button>' : '') + (!pp.mappa ? '<button class="btn small" data-agg="' + cid + ':mappa">+ Crea la mappa</button>' : '') + '<button class="btn ghost small" data-agg="' + cid + ':dispensa" style="color:var(--blu)">Crea la dispensa completa</button></div>';
  }
  if (pp.dispensa) d.argomenti.forEach(function (a, i) {
    var cp = d.capitoli[i];
    if (!cp) { h += '<div class="paper c' + ((i % 6) + 1) + '" style="opacity:.75"><h3><span class="n">' + (i + 1) + '</span>' + esc(a.titolo) + '</h3>' + (a.da ? '<span class="note">pp. ' + a.da + (a.a > a.da ? '–' + a.a : '') + '</span>' : '') + '<div class="attesa">' + (j && !j.errore ? '<span class="spin"></span>In scrittura…' : 'Non ancora scritto') + '</div></div>'; return; }
    h += '<div class="paper c' + ((i % 6) + 1) + '" id="cap' + i + '"><h3><span class="n">' + (i + 1) + '</span>' + esc(cp.titolo) + '</h3>' + (a.da ? '<button type="button" class="pp" data-pag="' + a.da + '">' + (d.tipoPagine === 'parte' ? 'Dalle parti ' : 'Dalle pagine ') + a.da + (a.a > a.da ? '–' + a.a : '') + ' dei tuoi appunti</button>' : '');
    cp.paragrafi.forEach(function (p, k) {
      var key = 'c' + i + 'p' + k, ap = d.approfondimenti[key];
      h += '<p id="c' + i + 'p' + k + '">' + marca(p) + ' <button type="button" class="linkap' + (ap ? ' salvato' : '') + '" data-ap="' + key + '" data-cap="' + i + '" data-txt="' + esc(p.replace(/\[\[[gcru]\|([^\]]*)\]\]/g, '$1')) + '">' + (ap ? '✓ Approfondito' : '+ Approfondisci') + '</button></p>';
      if (ap) h += boxApp(ap);
    });
    if (cp.esempio) h += '<div class="box es"><span class="t">Esempio</span>' + marca(cp.esempio) + '</div>';
    if (cp.trappola) h += '<div class="box tr"><span class="t">Trappola</span>' + marca(cp.trappola) + '</div>';
    if (cp.ricorda) h += '<div class="box rem"><span class="t">Da ricordare</span>' + marca(cp.ricorda) + '</div>';
    if (cp.confronto && cp.confronto.length) h += '<span class="lab">I tuoi appunti a confronto con le fonti</span><div class="cmp">' + cp.confronto.map(function (x) {
      var ic = x.tipo === 'ok' ? '<i class="ic i-ok">✓</i>' : x.tipo === 'incompleto' ? '<i class="ic i-w">!</i>' : '<i class="ic i-no">≠</i>';
      return '<div>' + ic + '<span>' + (x.tipo === 'incompleto' ? '<b>Incompleto:</b> ' : x.tipo === 'diverso' ? '<b>Diverso:</b> ' : '') + marca(x.testo) + '</span></div>';
    }).join('') + '</div>';
    h += '<button type="button" class="studiato' + (letto(cid, i) ? ' si' : '') + '" data-letto="' + i + '">' + (letto(cid, i) ? '✓ Studiato' : 'Segna come studiato') + '</button>';
    var mie = (d.ricerca[i] && d.ricerca[i].nums) || [];
    h += '<div class="srcs"><span class="t">Fonti</span>' + (mie.length ? mie.map(function (n) { var f = (d.fonti || []).find(function (x) { return x.n === n; }); return f ? '<span>[' + n + '] <a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.titolo) + '</a>' + (f.sito ? ' · ' + esc(f.sito) : '') + '</span>' : ''; }).join('') : '<span>Nessuna fonte affidabile trovata: il capitolo si basa sui tuoi appunti.</span>') + '</div></div>';
  });
  var nq = domandeDi(cid).length;
  if (nq) h += '<button class="btn v" data-ver>Fai il test · ' + nq + ' domande</button>';
  if (!c.condivisa && c.stato === 'pronta') h += '<button class="btn" data-condividi>Condividi con i compagni</button>';
  if (pp.dispensa && Object.keys(d.capitoli).length) h += '<button class="btn ghost" data-stampa style="color:var(--blu)">⤓ Scarica in PDF o stampa</button>';
  h += '<button class="linkap" data-del style="color:var(--kob);align-self:center">' + (c.condivisa ? 'Togli dalle mie dispense' : 'Elimina' + (pp.dispensa ? ' questa dispensa' : '')) + '</button>';
  v.innerHTML = h;
  lineeMappa(v.querySelector('.map'));
  v.querySelectorAll('[data-vai]').forEach(function (b) { b.onclick = function () { var x = $('cap' + b.dataset.vai); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
  v.querySelector('[data-b]').onclick = function () { mostra('studia'); };
  v.querySelectorAll('[data-ap]').forEach(function (b) { b.onclick = function () { approfondisci(c, d, b.dataset.ap, +b.dataset.cap, b.dataset.txt); }; });
  v.querySelectorAll('[data-fonte]').forEach(function (b) { b.onclick = function () { mostraFonte(d, +b.dataset.fonte); }; });
  v.querySelectorAll('[data-letto]').forEach(function (b) { b.onclick = function () { segnaLetto(cid, +b.dataset.letto); var on = letto(cid, +b.dataset.letto); b.classList.toggle('si', on); b.textContent = on ? '✓ Studiato' : 'Segna come studiato'; if (on) toast('Segnato: ottimo lavoro'); }; });
  var stp = v.querySelector('[data-stampa]'); if (stp) stp.onclick = function () { document.title = (c.titolo || 'Dispensa') + ' · UniLampo'; window.print(); setTimeout(function () { document.title = 'UniLampo'; }, 1500); };
  v.querySelectorAll('[data-pag]').forEach(function (b) { b.onclick = function () { mostraPagina(c, d, +b.dataset.pag); }; });
  v.querySelectorAll('[data-riprendi]').forEach(function (b) { b.onclick = function () { if (!AI.accesa) return toast(PAUSA); delete JOBS[cid]; prepara(c); vDispensa(cid); }; });
  v.querySelectorAll('[data-agg]').forEach(function (b) { b.onclick = function () { aggiungiParte(b.dataset.agg); }; });
  var ver = v.querySelector('[data-ver]'); if (ver) ver.onclick = function () { avviaTest({ tipo: 'verifica', cid: cid }); };
  var cnd = v.querySelector('[data-condividi]'); if (cnd) cnd.onclick = function () { schedaCondividi(c); };
  v.querySelector('[data-del]').onclick = function () {
    if (!confirm(c.condivisa ? 'Togliere questa dispensa condivisa dalle tue? Puoi riaggiungerla dal gruppo.' : 'Eliminare questa dispensa?')) return;
    if (!c.condivisa) api('/api/caricamento?uid=' + S.uid + '&cid=' + cid, null, 'DELETE').catch(function () {}); try { localStorage.removeItem('ul-d-' + cid); } catch (e) {}
    S.caricamenti = S.caricamenti.filter(function (x) { return x.id !== cid; }); salva(); mostra('studia');
  };
}


// ---------- calcoli di studio ----------
function materia(id) { return S.materie.find(function (m) { return m.id === id; }); }
function carDi(mid) { return S.caricamenti.filter(function (c) { return c.materiaId === mid; }); }
function domandeDi(cid) {
  var d = dispLocale(cid), out = []; if (!d) return out;
  Object.keys(d.domande || {}).forEach(function (i) { ((d.domande[i] || {}).crocette || []).forEach(function (q, n) { out.push({ qid: cid + ':' + i + ':' + n, q: q, cid: cid, cap: +i }); }); });
  Object.keys(d.approfondimenti || {}).forEach(function (k) { var a = d.approfondimenti[k]; (a.crocette || []).forEach(function (q, n) { out.push({ qid: cid + ':a' + k + ':' + n, q: q, cid: cid, cap: a.capitolo || 0, app: true }); }); });
  return out;
}
function domandeMateria(mid) { var o = []; carDi(mid).forEach(function (c) { o = o.concat(domandeDi(c.id)); }); return o; }
function oraliMateria(mid) {
  var o = []; carDi(mid).forEach(function (c) { var d = dispLocale(c.id); if (!d) return; Object.keys(d.domande || {}).forEach(function (i) { ((d.domande[i] || {}).orali || []).forEach(function (x) { o.push({ cid: c.id, cap: +i, domanda: x.domanda, punti: x.punti }); }); }); });
  return o;
}
function statMateria(mid) {
  var ok = 0, tot = 0, pref = carDi(mid).map(function (c) { return c.id + ':'; });
  Object.keys(S.risposte).forEach(function (q) { if (pref.some(function (p) { return q.indexOf(p) === 0; })) { var r = S.risposte[q]; ok += r.ok; tot += r.ok + r.ko; } });
  return { ok: ok, tot: tot, pct: tot ? Math.round(ok / tot * 100) : null };
}
function daRipassare(mid) {
  var oggiS = giorno(), qs = mid ? domandeMateria(mid) : [].concat.apply([], S.materie.map(function (m) { return domandeMateria(m.id); }));
  return qs.filter(function (x) { var r = S.risposte[x.qid]; return r && r.ko > 0 && r.prossima <= oggiS; });
}
function inArrivo() { var oggiS = giorno(), n = 0; Object.keys(S.risposte).forEach(function (q) { var r = S.risposte[q]; if (r.prossima > oggiS && r.box < 4) n++; }); return n; }
var INTERVALLI = [1, 2, 4, 8, 16];
function registraRisposta(qid, giusta) {
  var r = S.risposte[qid] || { ok: 0, ko: 0, box: 0 };
  if (giusta) { r.ok++; r.box = Math.min(4, r.box + 1); } else { r.ko++; r.box = 0; }
  r.ultima = giorno(); r.prossima = giusta ? traGiorni(INTERVALLI[r.box]) : giorno(); // le sbagliate entrano subito nel ripasso
  S.risposte[qid] = r; salva();
}
function argomentiDeboli() {
  var m = {};
  Object.keys(S.risposte).forEach(function (q) {
    var p = q.split(':'), cid = p[0], cap = p[1].charAt(0) === 'a' ? null : +p[1], r = S.risposte[q];
    var d = dispLocale(cid); if (!d) return;
    if (cap === null) { var ap = d.approfondimenti[p[1].slice(1)]; cap = ap ? ap.capitolo || 0 : 0; }
    var k = cid + ':' + cap; if (!m[k]) m[k] = { cid: cid, cap: cap, ok: 0, ko: 0 };
    m[k].ok += r.ok; m[k].ko += r.ko;
  });
  return Object.keys(m).map(function (k) { return m[k]; }).filter(function (x) { return x.ok + x.ko >= 3 && x.ko > 0; })
    .map(function (x) { x.pct = Math.round(x.ok / (x.ok + x.ko) * 100); return x; }).sort(function (a, b) { return a.pct - b.pct; });
}
function titoloCap(cid, cap) { var d = dispLocale(cid); return d && d.capitoli[cap] ? d.capitoli[cap].titolo : (d && d.argomenti[cap] ? d.argomenti[cap].titolo : 'Argomento'); }

function giornoIt(d) { return d ? new Date(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : ''; }

var pdfjs = null;
function leggiFile(f) {
  if (!/pdf$/i.test(f.name) && f.type !== 'application/pdf') return f.text().then(function (t) { return { testo: t }; });
  var carica = pdfjs ? Promise.resolve(pdfjs) : import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs'; pdfjs = m; return m; });
  return Promise.all([carica, f.arrayBuffer()]).then(function (x) {
    return x[0].getDocument({ data: x[1] }).promise.then(function (doc) {
      var pagine = [], p = Promise.resolve();
      for (var i = 1; i <= doc.numPages; i++) (function (n) { p = p.then(function () { return doc.getPage(n).then(function (pg) { return pg.getTextContent(); }).then(function (tc) { pagine.push(tc.items.map(function (it) { return it.str + (it.hasEOL ? '\n' : ' '); }).join('')); }); }); })(i);
      return p.then(function () { return { testo: pagine.map(function (t, k) { return '[[PAGINA ' + (k + 1) + ']]\n' + t; }).join('\n\n').replace(/[ \t]+/g, ' '), pagine: doc.numPages }; });
    });
  });
}
function notaAI() { return AI.accesa ? '' : '<div class="box tr"><span class="t">In pausa</span>' + PAUSA + '</div>'; }

function boxApp(ap) {
  return '<div class="box app"><span class="t">Approfondimento · ' + esc(ap.titolo) + '</span>' + ap.paragrafi.map(function (p) { return '<p style="margin:0 0 6px">' + marca(p) + '</p>'; }).join('') +
    ap.esempi.map(function (e) { return '<div class="box es" style="margin-top:6px"><span class="t">Esempio in più</span>' + marca(e) + '</div>'; }).join('') +
    (ap.collegamenti.length ? '<div style="margin-top:6px"><span class="t" style="color:var(--muto)">Collegamenti</span><div class="chips">' + ap.collegamenti.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('') + '</div></div>' : '') + '</div>';
}
function mostraFonte(d, n) {
  var f = (d.fonti || []).find(function (x) { return x.n === n; }); if (!f) return;
  sheet('<span class="lab">Fonte [' + n + ']</span><h2 style="font-size:20px">' + esc(f.titolo) + '</h2>' + (f.sito ? '<span class="note">' + esc(f.sito) + (f.tipo ? ' · ' + esc(f.tipo) : '') + '</span>' : '') +
    (f.punti && f.punti.length ? '<div class="srcs"><span class="t">Cosa dice di utile</span>' + f.punti.map(function (p) { return '<span>• ' + esc(p) + '</span>'; }).join('') + '</div>' : '') +
    '<span class="note">Trovata con la ricerca web' + (function () { var caps = d.argomenti.map(function (x, i) { return d.ricerca[i] && (d.ricerca[i].nums || []).indexOf(n) >= 0 ? 'cap. ' + (i + 1) : null; }).filter(Boolean); return caps.length ? ' · citata in ' + caps.join(', ') : ''; })() + '. Indirizzo controllato: è uno di quelli restituiti davvero dalla ricerca.</span>' +
    '<a class="btn" href="' + esc(f.url) + '" target="_blank" rel="noopener" style="text-decoration:none">Apri la fonte</a><button class="btn ghost" data-close style="color:var(--blu2)">Chiudi</button>', function (r) { r.querySelector('[data-close]').onclick = chiudiSheet; });
}
function approfondisci(c, d, key, cap, testo) {
  if (c.condivisa) return toast('È una dispensa condivisa: gli approfondimenti li aggiunge chi l\'ha pubblicata.');
  var gia = d.approfondimenti[key];
  if (gia) return sheet('<div class="flex"><span class="lab">Approfondimento</span><span class="tag dark">Nella dispensa ✓</span></div>' + corpoApp(d, gia) + '<span class="note">Salvato nella dispensa il ' + giornoIt(gia.data) + '.</span><button class="btn v" data-close>Chiudi</button>', function (r) { legaSheet(r, d); });
  sheet('<span class="lab">Approfondisci</span><div style="font-family:\'Bricolage Grotesque\';font-size:17px;line-height:1.3">“' + esc(testo.slice(0, 110)) + (testo.length > 110 ? '…' : '') + '”</div>' +
    '<span class="note">Spiegazione più profonda, esempi, collegamenti con gli altri argomenti di ' + esc((materia(c.materiaId) || {}).nome || 'questa materia') + ', fonti e 3 domande nuove per i test. Si genera una volta e si salva nella dispensa.</span>' +
    notaAI() +
    '<button class="btn" id="ap-go"' + (AI.accesa ? '' : ' disabled') + '>Genera approfondimento</button><button class="btn ghost" data-close style="color:var(--blu2)">Annulla</button>', function (r) {
      r.querySelector('[data-close]').onclick = chiudiSheet;
      var b = r.querySelector('#ap-go'); if (!b) return;
      b.onclick = function () {
        b.disabled = true; b.innerHTML = '<span class="spin"></span> Sto approfondendo…';
        var altri = []; carDi(c.materiaId).forEach(function (x) { var dd = dispLocale(x.id); if (dd) dd.argomenti.forEach(function (a) { altri.push(a.titolo); }); });
        genera(c.id, 'approfondisci', { chiave: key, capitolo: cap, parte: testo, altri: altri.slice(0, 40) }).then(function (res) {
          d.approfondimenti[key] = res.dato; if (res.fonti) d.fonti = res.fonti; dispSalva(c.id, d);
          var y = window.scrollY; vDispensa(c.id); window.scrollTo(0, y);
          approfondisci(c, d, key, cap, testo); toast('Salvato nella dispensa');
        }).catch(function (e) { b.disabled = false; b.textContent = 'Genera approfondimento'; toast(erroreAI(e)); });
      };
    });
}
function corpoApp(d, ap) {
  return '<h2 style="font-size:21px">' + esc(ap.titolo) + '</h2>' + ap.paragrafi.map(function (p) { return '<p style="margin:0;font-size:15px;line-height:1.55">' + marca(p) + '</p>'; }).join('') +
    ap.esempi.map(function (e) { return '<div class="box es"><span class="t">Esempio in più</span>' + marca(e) + '</div>'; }).join('') +
    (ap.collegamenti.length ? '<span class="lab">Collegamenti nella materia</span><div class="chips">' + ap.collegamenti.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('') + '</div>' : '') +
    fontiCitate(d, [ap.paragrafi.join(' '), ap.esempi.join(' ')].join(' '));
}
function fontiCitate(d, testo) {
  var nums = []; String(testo).replace(/\[(\d{1,2})\]/g, function (m, x) { x = +x; if (nums.indexOf(x) < 0) nums.push(x); });
  var fs = nums.map(function (n) { return (d.fonti || []).find(function (f) { return f.n === n; }); }).filter(Boolean);
  return fs.length ? '<div class="srcs"><span class="t">Fonti</span>' + fs.map(function (f) { return '<span>[' + f.n + '] <a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.titolo) + '</a></span>'; }).join('') + '</div>' : '<div class="srcs"><span class="t">Fonti</span><span>Basato sui tuoi appunti e sulla dispensa: nessuna fonte esterna citata.</span></div>';
}
function legaSheet(r, d) { r.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = chiudiSheet; }); r.querySelectorAll('[data-fonte]').forEach(function (b) { b.onclick = function () { mostraFonte(d, +b.dataset.fonte); }; }); }


// ---------- TEST ----------
var T = null;
function mescola(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function avviaTest(o) {
  var pool;
  if (o.tipo === 'verifica') pool = domandeDi(o.cid);
  else if (o.tipo === 'ripasso') pool = daRipassare(o.mid);
  else if (o.tipo === 'simulazione') pool = mescola(domandeMateria(o.mid)).slice(0, 30);
  else if (o.tipo === 'prof') pool = ((TRACCE[o.mid] && TRACCE[o.mid].sim && TRACCE[o.mid].sim.domande) || []).map(function (q, i) { return { qid: 'p-' + o.mid + '-' + i + '-' + (TRACCE[o.mid].sim.data || '').slice(0, 10), cid: null, q: q }; });
  else pool = mescola(domandeMateria(o.mid)).sort(function (a, b) { var ra = S.risposte[a.qid], rb = S.risposte[b.qid]; return (ra ? ra.box : -1) - (rb ? rb.box : -1); }).slice(0, 15);
  var visti = {}; pool = pool.filter(function (x) { var k = String(x.q.testo).toLowerCase().replace(/\s+/g, ' ').trim(); if (visti[k]) return false; visti[k] = 1; return true; });
  if (!pool.length) { toast('Nessuna domanda da fare qui.'); return; }
  T = { o: o, lista: mescola(pool).map(function (x) { var ord = mescola([0, 1, 2, 3]); return { qid: x.qid, cid: x.cid, q: x.q, ord: ord }; }), i: 0, ok: 0, risposto: false, inizio: Date.now(), sim: o.tipo === 'simulazione' || o.tipo === 'prof', risposte: [] };
  if (T.sim) T.fine = Date.now() + Math.round(T.lista.length * 1.5) * 60000;
  mostra('test', { inCorso: true });
}
function disegnaDomanda() {
  var v = $('v-test'), x = T.lista[T.i];
  if (!x) return fineTest();
  if (T.sim) return domandaSim();
  var q = x.q, c = S.caricamenti.find(function (k) { return k.id === x.cid; }) || {};
  var h = '<div class="flex"><button class="back" data-esci>← Esci</button><span class="tag">' + esc((materia(c.materiaId) || {}).nome || '') + '</span></div><div class="card">' +
    '<div class="qtop"><span>Domanda ' + (T.i + 1) + ' di ' + T.lista.length + '</span><span class="pill">' + T.ok + ' giuste</span></div><div class="bar"><i style="width:' + Math.round(T.i / T.lista.length * 100) + '%"></i></div>' +
    '<p class="qtxt">' + esc(q.testo) + '</p><div class="opts">' + x.ord.map(function (k, pos) { return '<button class="opt" data-k="' + k + '">' + esc(q.opzioni[k]) + '</button>'; }).join('') + '</div><div id="t-exp"></div></div>';
  v.innerHTML = h;
  v.querySelector('[data-esci]').onclick = function () { T = null; mostra('test'); };
  v.querySelectorAll('.opt').forEach(function (b) {
    b.onclick = function () {
      if (T.risposto) return; T.risposto = true;
      var k = +b.dataset.k, giusta = k === q.giusta;
      v.querySelectorAll('.opt').forEach(function (o) { o.disabled = true; if (+o.dataset.k === q.giusta) o.classList.add('ok'); });
      if (!giusta) b.classList.add('ko'); else T.ok++;
      registraRisposta(x.qid, giusta);
      var d = dispLocale(x.cid), fonte = /^\[\d+\]$/.test(q.fonte) && d ? (d.fonti || []).find(function (f) { return '[' + f.n + ']' === q.fonte; }) : null;
      $('t-exp').innerHTML = '<div class="exp"><b>' + (giusta ? 'Giusto' : 'Perché “' + esc(q.opzioni[q.giusta]) + '”') + '</b><span>' + esc(q.spiegazione) + '</span><span class="src">Da: ' + esc(titoloCap(x.cid, +x.qid.split(':')[1] || 0)) + (fonte ? ' · fonte [' + fonte.n + '] ' + esc(fonte.titolo) : ' · appunti') + '</span></div>' +
        '<div class="row" style="margin-top:8px"><button class="btn v small" id="t-next">' + (T.i + 1 < T.lista.length ? 'Avanti →' : 'Vedi il risultato') + '</button></div>';
      $('t-next').onclick = function () { T.i++; T.risposto = false; disegnaDomanda(); window.scrollTo(0, 0); };
    };
  });
}
// Simulazione: a tempo, senza spiegazioni durante; alla fine voto in trentesimi e correzione.
function domandaSim() {
  var v = $('v-test'), x = T.lista[T.i], q = x.q;
  v.innerHTML = '<div class="flex"><button class="back" data-esci>← Esci</button><span class="timer" id="t-tempo"></span></div><div class="card"><div class="qtop"><span>Simulazione · domanda ' + (T.i + 1) + ' di ' + T.lista.length + '</span><span class="pill">senza aiuti</span></div><div class="bar"><i style="width:' + Math.round(T.i / T.lista.length * 100) + '%"></i></div>' +
    '<p class="qtxt">' + esc(q.testo) + '</p><div class="opts">' + x.ord.map(function (k) { return '<button class="opt" data-k="' + k + '">' + esc(q.opzioni[k]) + '</button>'; }).join('') + '</div><button class="linkap" data-salta style="align-self:center">Salta (vale come non data)</button></div>';
  var tick = function () { var e = $('t-tempo'); if (!e || !T || !T.sim) return clearInterval(T && T.tk); var r = Math.max(0, T.fine - Date.now()); e.textContent = '⏱ ' + Math.floor(r / 60000) + ':' + String(Math.floor(r / 1000) % 60).padStart(2, '0'); e.classList.toggle('poco', r < 120000); if (!r) { clearInterval(T.tk); T.i = T.lista.length; fineTest(); } };
  clearInterval(T.tk); T.tk = setInterval(tick, 1000); tick();
  v.querySelector('[data-esci]').onclick = function () { if (!confirm('Uscire dalla simulazione? Il voto non verrà calcolato.')) return; clearInterval(T.tk); T = null; mostra('test'); };
  var avanti = function (k) { var giusta = k === q.giusta; if (giusta) T.ok++; T.risposte.push({ x: x, k: k }); if (k !== null) registraRisposta(x.qid, giusta); T.i++; window.scrollTo(0, 0); disegnaDomanda(); };
  v.querySelectorAll('.opt').forEach(function (b) { b.onclick = function () { avanti(+b.dataset.k); }; });
  v.querySelector('[data-salta]').onclick = function () { avanti(null); };
}
function fineSim() {
  clearInterval(T.tk);
  var v = $('v-test'), n = T.lista.length, voto = Math.round(T.ok / n * 30), min = Math.max(1, Math.round((Date.now() - T.inizio) / 60000)), sbagliate = T.risposte.filter(function (r) { return r.k !== r.x.q.giusta; });
  var nonDate = n - T.risposte.length;
  S.simulazioni = (S.simulazioni || []).concat([{ mid: T.o.mid, data: giorno(), voto: voto, ok: T.ok, n: n }]).slice(-30); salva();
  var h = '<div class="card" style="align-items:flex-start"><span class="lab">Simulazione d\'esame · risultato</span><div class="score">' + voto + '<span style="font-size:22px">/30</span></div><span>' + T.ok + ' giuste su ' + n + (nonDate ? ' (' + nonDate + ' non date)' : '') + ' in ' + min + (min === 1 ? ' minuto. ' : ' minuti. ') + (voto >= 18 ? 'Sufficiente.' : 'Sotto il 18: ripassa le sbagliate e riprova.') + '</span><span class="note">Calcolo: 1 punto per risposta giusta, nessuna penalità, riportato in trentesimi. Il tuo esame può avere regole diverse.</span>' +
    '<div class="row" style="width:100%"><button class="btn v" id="t-ancora">Nuova simulazione</button><button class="btn ghost" id="t-rip" style="color:var(--blu)">Torna ai test</button></div></div>';
  if (sbagliate.length) h += '<div class="sez">Correzione · ' + sbagliate.length + (sbagliate.length === 1 ? ' errore' : ' errori') + '</div>' + sbagliate.map(function (r) { var q = r.x.q; return '<div class="card" style="gap:6px"><b style="font-size:15px">' + esc(q.testo) + '</b>' + (r.k === null ? '<span class="note">Non data</span>' : '<span style="color:var(--kob);text-decoration:line-through">' + esc(q.opzioni[r.k]) + '</span>') + '<span style="color:var(--okt);font-weight:700">✓ ' + esc(q.opzioni[q.giusta]) + '</span><span class="note">' + esc(q.spiegazione) + '</span></div>'; }).join('');
  v.innerHTML = h;
  var o = T.o; $('t-ancora').onclick = function () { avviaTest(o); };
  $('t-rip').onclick = function () { T = null; mostra('test'); };
}
function fineTest() {
  if (T.sim) return fineSim();
  var v = $('v-test'), n = T.lista.length, pct = Math.round(T.ok / n * 100);
  v.innerHTML = '<div class="card" style="align-items:flex-start"><span class="lab">Risultato</span><div class="score">' + T.ok + '<span style="font-size:22px">/' + n + '</span></div><span>' + pct + '% di risposte giuste. ' + (n - T.ok ? (n - T.ok === 1 ? 'La sbagliata è già nel ripasso.' : 'Le ' + (n - T.ok) + ' sbagliate sono già nel ripasso.') : 'Nessun errore: queste domande torneranno tra qualche giorno per fissarle.') + '</span>' +
    '<div class="row" style="width:100%"><button class="btn v" id="t-ancora">Rifai un test</button><button class="btn ghost" id="t-rip" style="color:var(--blu)">Torna ai test</button></div></div>';
  $('t-ancora').onclick = function () { var o = T.o; avviaTest(o.tipo === 'ripasso' ? { tipo: 'materia', mid: S.materie[0] && S.materie[0].id } : o); };
  $('t-rip').onclick = function () { T = null; mostra('test'); };
}


// ---------- ORALE ----------
var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null, O = null;
function vocePiuBella() {
  var vs = ('speechSynthesis' in window ? speechSynthesis.getVoices() : []).filter(function (x) { return /^it/i.test(x.lang); });
  var rank = function (v) { var n = v.name; return /enhanced|premium|natural|neural/i.test(n) ? 0 : /alice|federica|paola|emma|luca/i.test(n) ? 1 : /google/i.test(n) ? 2 : 3; };
  return vs.sort(function (a, b) { return rank(a) - rank(b); })[0] || null;
}
if ('speechSynthesis' in window) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = function () {}; }
// Voce della commissione (sintesi vocale del telefono, gratis). Su iPhone: niente cancel() prima di parlare,
// frasi corte una alla volta (le lunghe a volte si interrompono) e prima frase dentro il tocco dell'utente.
var IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
var usaSR = !!SR && !IOS; // su iPhone la dettatura della tastiera è più affidabile e scrive mentre parli
// Voce vera dal server (OpenAI) quando c'è la chiave: su iPhone è l'unica affidabile. Un solo lettore audio,
// sbloccato al tocco che avvia l'orale (su iPhone l'audio parte solo così).
var player = new Audio(); player.setAttribute('playsinline', ''); player.preload = 'auto';
function sbloccaAudio() { try { player.src = 'data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQxAADB8AhSmxhIIEVCSiJrDCQBTcu3UrAIwUdkRgQbFAZC1CQEwTJ9mjRvBA4UOLD8nKVOWfh+UlK3z/177OXrfOdKl7pyn3Xf//WreyTRUoAWgBgkOAGbZHBgG1OF6zM82DWbZaUmMBptgQhGjsyYqc9ae9XFz280948NMBWInljyzsNRFLPWdnZGWrddDsjK1unuSrVN9jJsK8KuQtQCtMBjCEtImISdNKJOopIpBFpNSMbIHCSRpRR5iakjTiyzLhchUUBwCgyKiweBv/7UsQbg8isVNoMPMjAAAA0gAAABEVFGmgqK////9bP/6XCykxBTUUzLjEwMKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq'; player.play().catch(function () {}); } catch (e) {} }
var voceServer = true;
function parlaVoce(t) {
  if (!AI.voce || !voceServer) return parla(t);
  return fetch('/api/voce', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ testo: t, uid: S.uid }) })
    .then(function (r) { if (!r.ok) throw r.status; return r.blob(); })
    .then(function (b) { return new Promise(function (res) { var fine = false, ok = function () { if (!fine) { fine = true; res(); } }; player.onended = ok; player.onerror = ok; player.src = URL.createObjectURL(b); player.play().catch(ok); setTimeout(ok, 90000); }); })
    .catch(function () { voceServer = false; return parla(t); });
}
function parla(t) {
  return new Promise(function (res) {
    if (!('speechSynthesis' in window)) return res();
    var parti = String(t).match(/[^.!?;:]+[.!?;:]*/g) || [String(t)], i = 0, chiuso = false, tm;
    var fine = function () { if (!chiuso) { chiuso = true; clearTimeout(tm); res(); } };
    tm = setTimeout(fine, Math.min(45000, 3000 + String(t).length * 95));
    var avanti = function () {
      if (i >= parti.length) return fine();
      var u = new SpeechSynthesisUtterance(parti[i++].trim()); u.lang = 'it-IT'; u.rate = 1; u.volume = 1;
      var vv = vocePiuBella(); if (vv) u.voice = vv;
      u.onend = avanti; u.onerror = avanti;
      try { speechSynthesis.speak(u); if (speechSynthesis.paused) speechSynthesis.resume(); } catch (e) { fine(); }
    };
    try { if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel(); } catch (e) {}
    avanti();
  });
}
function waveOn(on) { var w = document.querySelector('#o-box .wave'); if (!w) return; clearInterval(waveOn.t); if (on) waveOn.t = setInterval(function () { w.querySelectorAll('i').forEach(function (i) { i.style.height = (6 + Math.random() * 28) + 'px'; }); }, 140); else w.querySelectorAll('i').forEach(function (i) { i.style.height = '6px'; }); }
function chiParla(k) { [0, 1, 2].forEach(function (i) { var m = $('m' + i); if (m) m.classList.toggle('talk', i === k); }); }
function iniziaOrale(mid, q) {
  sbloccaAudio();
  var AC = window.AudioContext || window.webkitAudioContext;
  O = { mid: mid, q: q, storia: [], on: true, rec: null, ultima: q.domanda, libero: !!(AI.voce && window.MediaRecorder && navigator.mediaDevices && AC), ctx: AC ? new AC() : null };
  if (O.ctx && O.ctx.resume) O.ctx.resume();
  var box = $('o-box');
  box.innerHTML = '<span class="lab">Domanda</span><div class="big" style="font-size:19px">“' + esc(q.domanda) + '”</div>' +
    '<div class="flex"><div class="wave" style="flex:1">' + '<i></i>'.repeat(9) + '</div><button class="btn ghost small" id="o-ria" style="color:var(--blu)">🔊 Riascolta</button></div>' +
    '<span class="note" id="o-vol">Non senti la voce? Togli il silenzioso e alza il volume.</span>' +
    '<div class="chat" id="o-chat"></div>' +
    '<div id="o-ascolto" class="hide" style="display:flex;flex-direction:column;gap:10px;width:100%;align-items:center"><div class="ascpill"><b>● Ti ascolto</b><span class="timer2" id="o-tempo">0:00</span><span class="note">/ 6:00</span></div><div class="live" id="o-live"></div><div class="pz" id="o-pz"></div></div><div id="o-salva" style="width:100%"></div>' +
    '<div id="o-stato" class="note" style="text-align:center;font-size:14px"></div>' +
    '<button class="mic hide" id="o-mic" aria-label="Rispondi a voce"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg></button>' +
    '<div id="o-scrivi" class="hide"><label for="o-txt" id="o-lab" style="font-weight:700;font-size:14.5px;display:block;margin-bottom:6px"></label><textarea class="in" id="o-txt" rows="5"></textarea><button class="btn" id="o-invia" style="margin-top:8px;width:100%">Invia risposta</button></div>' +
    '<button class="btn hide" id="o-fatto" style="width:100%">Ho finito di parlare</button><button class="linkap hide" id="o-scrivo" style="align-self:center">preferisco scrivere</button>' +
    '<button class="btn ghost small" id="o-stop" style="color:var(--kob)">Interrompi</button>';
  $('o-stop').onclick = function () { fermaOrale(); vOrale(); };
  $('o-ria').onclick = function () { if (!O) return; waveOn(true); parlaVoce(O.ultima).then(function () { waveOn(false); }); };
  $('o-fatto').onclick = function () { if (O && O.A && !O.A.finito) O.A.fine(); else if (O && O.reg && O.reg.state === 'recording') O.reg.stop(); };
  $('o-scrivo').onclick = function () { if (!O) return; O.libero = false; cdNascondi(); var A = O.A; if (A && !A.consegnato) { var gia = A.segs.filter(function (s) { return s.stato === 'ok'; }).map(function (s) { return s.testo; }).join(' ').trim(); O.annulla = true; A.consegnato = true; if (A.reg && A.reg.state === 'recording') A.reg.stop(); $('o-ascolto').classList.add('hide'); $('o-salva').innerHTML = ''; pronto(); if (gia) $('o-txt').value = gia; return; } if (O.reg && O.reg.state === 'recording') { O.annulla = true; O.reg.stop(); } pronto(); };
  $('o-invia').onclick = function () { if (O && O.ascolto) { O.fermato = true; try { O.rec.stop(); } catch (e) {} return; } var t = $('o-txt').value.trim(); if (!t) return; $('o-txt').value = ''; rispostaOrale(t); };
  $('o-mic').onclick = function () { if (O && O.ascolto) { O.fermato = true; try { O.rec.stop(); } catch (e) {} } else ascolta(); };
  commissione(q.domanda, 0).then(pronto); // parte dentro il tocco: su iPhone la voce si sblocca così
}
function statoO(t) { var e = $('o-stato'); if (e) e.textContent = t; }
function bolla(chi, t) { var c = $('o-chat'); if (!c) return; var b = document.createElement('div'); b.className = 'bub ' + (chi === 'studente' ? 's' : 'c'); b.textContent = t; c.appendChild(b); }
function commissione(t, chi) { if (!O || !O.on) return Promise.resolve(); if (O.storia.length) bolla('commissione', t); O.storia.push({ chi: 'commissione', testo: t }); O.ultima = t; chiParla(chi || 0); statoO('Parla la commissione…'); waveOn(true); return parlaVoce(t).then(function () { waveOn(false); chiParla(-1); }); }
function pronto() {
  if (!O || !O.on) return;
  if (O.libero) return ascoltaLibero(); // colloquio a voce, a ruota libera
  $('o-fatto').classList.add('hide'); $('o-scrivo').classList.add('hide');
  $('o-scrivi').classList.remove('hide');
  if (usaSR) {
    $('o-mic').classList.remove('hide'); $('o-lab').textContent = 'Quello che dici compare qui mentre parli';
    $('o-txt').placeholder = 'Tocca il microfono e parla…';
    statoO('Tocca il microfono e rispondi. Toccalo di nuovo quando hai finito.');
  } else {
    $('o-lab').textContent = 'Tocca qui sotto, poi il 🎤 della tastiera, e parla: il testo compare mentre parli.';
    $('o-txt').placeholder = 'La tua risposta…';
    statoO('');
  }
}
// Colloquio libero: registra finché parli; quando taci per 3 secondi (o tocchi "Ho finito") trascrive,
// la commissione risponde a voce e poi ti riascolta da sola. Il microfono si spegne mentre parla la commissione.
// Colloquio a voce: la risposta si registra a pezzi di circa 25 secondi e ogni pezzo si trascrive mentre si parla.
// Così una risposta lunga non scade sul server; i pezzi restano in memoria finché non sono trascritti, e si riprovano da soli.
var ORALE_PAUSA = 6000, ORALE_AVVISO = 3000, ORALE_MAX = 360000, ORALE_PEZZO = 22000, ORALE_PEZZO_MAX = 32000;
function mmss(ms) { var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function ascoltaLibero() {
  if (!O || !O.on) return;
  $('o-scrivi').classList.add('hide'); $('o-mic').classList.add('hide');
  $('o-fatto').classList.remove('hide'); $('o-scrivo').classList.remove('hide');
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
    if (!O || !O.on) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
    var mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/aac'].filter(function (m) { return window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m); })[0] || '';
    var A = { segs: [], inizio: Date.now(), finito: false, parlato: false, ultimaVoce: Date.now(), stream: stream, mime: mime, reg: null, segInizio: 0, tregua: 0 };
    O.A = A; O.annulla = false;
    var an = null, src = null, data = null;
    if (O.ctx) { try { O.ctx.resume && O.ctx.resume(); an = O.ctx.createAnalyser(); an.fftSize = 1024; src = O.ctx.createMediaStreamSource(stream); src.connect(an); data = new Uint8Array(an.fftSize); } catch (e) { an = null; } }
    $('o-ascolto').classList.remove('hide'); var pl0 = document.querySelector('#o-ascolto .ascpill b'); if (pl0) pl0.textContent = '● Ti ascolto'; disegnaLive();
    var nuovoPezzo = function () {
      var parti = [], reg = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream), inizio = Date.now();
      A.reg = reg; O.reg = reg; A.segInizio = inizio;
      reg.ondataavailable = function (e) { if (e.data && e.data.size) parti.push(e.data); };
      reg.onstop = function () {
        if (!O || !O.on || O.annulla) { chiudi(); return; }
        var blob = new Blob(parti, { type: reg.mimeType || mime || 'audio/mp4' }), seg = { i: A.segs.length, blob: blob, da: inizio - A.inizio, sec: Math.max(1, Math.round((Date.now() - inizio) / 1000)), testo: null, stato: 'attesa', tentativi: 0 };
        if (blob.size > 800) { A.segs.push(seg); trascriviPezzo(seg); }
        if (A.finito) { chiudi(); attendiPezzi(); } else nuovoPezzo();
      };
      reg.start(1000);
    };
    var chiudi = function () { clearInterval(A.tick); try { if (src) src.disconnect(); } catch (e) {} stream.getTracks().forEach(function (t) { t.stop(); }); cdNascondi(); };
    A.fine = function () { if (A.finito) return; A.finito = true; cdNascondi(); var pl = document.querySelector('#o-ascolto .ascpill b'); if (pl) pl.textContent = '✓ Risposta registrata'; $('o-fatto').classList.add('hide'); if (A.reg && A.reg.state === 'recording') A.reg.stop(); };
    A.tick = setInterval(function () {
      if (!O || !O.on) return;
      var now = Date.now();
      if (an) { an.getByteTimeDomainData(data); var sum = 0; for (var i = 0; i < data.length; i++) { var v = (data[i] - 128) / 128; sum += v * v; } if (Math.sqrt(sum / data.length) > 0.03) { A.parlato = true; A.ultimaVoce = now; } }
      else { A.parlato = true; A.ultimaVoce = now; }
      var w = document.querySelectorAll('#o-box .wave i'); w.forEach(function (x) { x.style.height = (6 + (now - A.ultimaVoce < 300 ? Math.random() * 28 : 0)) + 'px'; });
      var t = $('o-tempo'); if (t) t.textContent = mmss(now - A.inizio);
      if (A.finito) return;
      if (!A.parlato && now - A.inizio > 15000) { A.finito = true; O.annulla = true; if (A.reg.state === 'recording') A.reg.stop(); chiudi(); statoO('Non ti ho sentita. Riprovo ad ascoltarti…'); return setTimeout(function () { if (O && O.on) ascoltaLibero(); }, 800); }
      if (now - A.inizio > ORALE_MAX) return A.fine();
      var zitto = now - A.ultimaVoce;
      if (A.parlato && zitto >= ORALE_PAUSA && now > A.tregua) return A.fine();
      if (A.parlato && zitto >= ORALE_AVVISO && now > A.tregua) cdMostra(Math.ceil((ORALE_PAUSA - zitto) / 1000)); else cdNascondi();
      // nuovo pezzo: dopo ~22 secondi, appena c'è un attimo di silenzio (o comunque entro 32)
      var lung = now - A.segInizio;
      if (A.reg && A.reg.state === 'recording' && ((lung > ORALE_PEZZO && zitto > 250) || lung > ORALE_PEZZO_MAX)) A.reg.stop();
    }, 120);
    nuovoPezzo();
    statoO('Ti ascolto: parla liberamente. Se ti fermi a pensare, ti chiedo se hai finito prima di rispondere.');
  }).catch(function () { statoO('Il microfono è bloccato: consenti l\'accesso nelle impostazioni, oppure rispondi scrivendo.'); O.libero = false; pronto(); });
}
function trascriviPezzo(seg) {
  var A = O && O.A; if (!A) return;
  seg.stato = 'attesa'; seg.tentativi++; disegnaLive();
  fetch('/api/trascrivi?uid=' + S.uid + '&sec=' + seg.sec, { method: 'POST', headers: { 'content-type': seg.blob.type }, body: seg.blob })
    .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; return j; }); })
    .then(function (j) { seg.testo = j.text || ''; seg.stato = 'ok'; disegnaLive(); if (A.finito) attendiPezzi(); })
    .catch(function (e) {
      if (O && O.A !== A) return;
      if (e && (e.error === 'tetto' || e.error === 'spenta')) { seg.stato = 'ko'; A.bloccato = true; disegnaLive(); if (A.finito) attendiPezzi(); return; }
      seg.stato = 'ko'; disegnaLive();
      if (seg.tentativi < 3) setTimeout(function () { if (O && O.A === A) trascriviPezzo(seg); }, seg.tentativi * 3000); else if (A.finito) attendiPezzi();
    });
}
function attendiPezzi() {
  var A = O && O.A; if (!A || !A.finito || A.consegnato) return;
  var attesa = A.segs.filter(function (s) { return s.stato === 'attesa'; }), ko = A.segs.filter(function (s) { return s.stato === 'ko'; });
  if (attesa.length) { statoO('Sto capendo cosa hai detto…'); return; }
  if (A.bloccato) { statoO(PAUSA); O.libero = false; return pronto(); }
  if (ko.length) {
    var box = $('o-salva'), durata = A.segs.length ? A.segs[A.segs.length - 1].da + A.segs[A.segs.length - 1].sec * 1000 : 0;
    box.innerHTML = '<div class="cop wa" style="text-align:left"><b>La tua risposta è salvata (' + mmss(durata) + ')</b><span>' + (ko.length === 1 ? 'Un pezzo non è stato trascritto' : ko.length + ' pezzi non sono stati trascritti') + ' per un problema di rete. Non devi ripetere niente: riprovo solo ' + (ko.length === 1 ? 'quel pezzo' : 'quei pezzi') + '.</span><button class="btn v small" id="o-riprova">Riprova adesso</button></div>';
    $('o-riprova').onclick = function () { box.innerHTML = ''; ko.forEach(function (s) { s.tentativi = 0; trascriviPezzo(s); }); };
    statoO('Riprovo da solo tra qualche secondo.');
    clearTimeout(A.auto); A.auto = setTimeout(function () { if (O && O.A === A && !A.consegnato && $('o-riprova')) $('o-riprova').click(); }, 12000);
    return;
  }
  A.consegnato = true; clearTimeout(A.auto); $('o-salva').innerHTML = '';
  var testo = A.segs.map(function (s) { return s.testo; }).join(' ').replace(/\s+/g, ' ').trim();
  $('o-ascolto').classList.add('hide');
  if (!testo) { statoO('Non ho capito bene. Ripeti pure…'); return setTimeout(function () { if (O && O.on) ascoltaLibero(); }, 800); }
  rispostaOrale(testo);
}
function disegnaLive() {
  var A = O && O.A, l = $('o-live'), pz = $('o-pz'); if (!A || !l) return;
  var fatti = A.segs.filter(function (s) { return s.stato === 'ok'; }).map(function (s) { return esc(s.testo); }).join(' '), inCorso = A.segs.some(function (s) { return s.stato === 'attesa'; });
  l.innerHTML = (fatti ? '<span class="ok">' + fatti + '</span> ' : '') + (inCorso ? '<span class="in">sto trascrivendo…</span>' : !fatti ? '<span class="in">Qui compare quello che dici, man mano.</span>' : '');
  pz.innerHTML = A.segs.map(function (s) { return '<span class="' + (s.stato === 'ok' ? '' : s.stato === 'ko' ? 'k' : 'w') + '">' + (s.stato === 'ok' ? '✓ ' : s.stato === 'ko' ? '! ' : '… ') + mmss(s.da) + '–' + mmss(s.da + s.sec * 1000) + '</span>'; }).join('');
}
function cdMostra(n) {
  var c = $('o-cd');
  if (!c) {
    document.body.insertAdjacentHTML('beforeend', '<div class="cd" id="o-cd"><div class="cdb"><span class="lab">Ti sei fermata un momento</span><div class="num" id="o-cdn"></div><b style="font-size:17px" id="o-cdt"></b><span class="note">Se stai solo pensando, tocca qui sotto e continua a parlare: non perdi niente.</span><button class="btn" id="o-cdc" style="width:100%">Continuo a parlare</button><button class="btn ghost" id="o-cdf" style="color:var(--blu)">Ho finito, rispondete</button></div></div>');
    c = $('o-cd');
    $('o-cdc').onclick = function () { var A = O && O.A; if (A) { A.ultimaVoce = Date.now(); A.tregua = Date.now() + 8000; } cdNascondi(); };
    $('o-cdf').onclick = function () { var A = O && O.A; cdNascondi(); if (A) A.fine(); };
  }
  $('o-cdn').textContent = n; $('o-cdt').textContent = 'Hai finito? La commissione risponde tra ' + n + (n === 1 ? ' secondo.' : ' secondi.');
  c.classList.add('on');
}
function cdNascondi() { var c = $('o-cd'); if (c) c.classList.remove('on'); }
function ascolta() {
  var finale = '', mic = $('o-mic');
  O.ascolto = true; O.fermato = false; mic.classList.add('rec'); waveOn(true);
  statoO('Ti ascolto… tocca di nuovo il microfono quando hai finito.');
  var giro = function () {
    var r = new SR(); O.rec = r;
    r.lang = 'it-IT'; r.continuous = true; r.interimResults = true;
    r.onresult = function (e) { var temp = ''; for (var i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) finale += ' ' + e.results[i][0].transcript; else temp += e.results[i][0].transcript; } $('o-txt').value = (finale + ' ' + temp).replace(/\s+/g, ' ').trim(); };
    r.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { O.fermato = true; statoO('Il microfono è bloccato: consenti l\'accesso, oppure scrivi la risposta.'); } };
    r.onend = function () {
      if (O && O.on && !O.fermato) { try { giro(); } catch (x) {} return; } // pausa: riparte da solo
      if (!O) return;
      O.ascolto = false; mic.classList.remove('rec'); waveOn(false);
      var t = $('o-txt').value.trim();
      if (t) { $('o-txt').value = ''; rispostaOrale(t); } else statoO('Non ho sentito nulla: riprova o scrivi la risposta.');
    };
    try { r.start(); } catch (e) { O.ascolto = false; mic.classList.remove('rec'); waveOn(false); statoO('Il riconoscimento vocale non parte: scrivi la risposta.'); }
  };
  giro();
}
function rispostaOrale(t) {
  if (!O || !O.on) return;
  bolla('studente', t); O.storia.push({ chi: 'studente', testo: t });
  $('o-mic').classList.add('hide'); $('o-scrivi').classList.add('hide'); $('o-fatto').classList.add('hide'); $('o-scrivo').classList.add('hide'); statoO('La commissione sta valutando…');
  genera(O.q.cid, 'orale', { domanda: O.q.domanda, punti: O.q.punti, storia: O.storia }).then(function (r) {
    var x = r.dato, chi = O.storia.filter(function (m) { return m.chi === 'studente'; }).length % 3;
    return commissione(x.battuta || 'Grazie.', x.fine ? 0 : chi).then(function () { if (x.fine) esitoOrale(x); else pronto(); });
  }).catch(function (e) { statoO(erroreAI(e)); $('o-scrivi').classList.remove('hide'); });
}
function esitoOrale(x) {
  var q = O.q; O.on = false;
  S.orali.push({ mid: O.mid, cid: q.cid, domanda: q.domanda, voto: x.voto, lode: x.lode, data: new Date().toISOString() }); salva();
  var box = $('o-box'), sup = x.voto >= 18;
  box.insertAdjacentHTML('beforeend', '<div class="card" style="background:var(--bg);padding:14px"><div class="flex"><div><span class="lab">Voto della commissione</span><div class="score">' + (sup ? x.voto + (x.lode ? '<span style="font-size:22px"> e lode</span>' : '<span style="font-size:22px">/30</span>') : '<span style="font-size:30px">Non superato</span>') + '</div></div><span class="tag dark">Deciso dal sistema</span></div>' +
    q.punti.map(function (p, i) { var ok = x.punti[i] === true; return '<div class="pt"><i class="ic ' + (ok ? 'i-ok">✓' : 'i-no">✗') + '</i><span>' + esc(p) + '</span></div>'; }).join('') +
    (x.bene.length ? '<div><b style="font-size:13px">Bene</b><br><span style="font-size:13.5px">' + x.bene.map(esc).join(' · ') + '</span></div>' : '') +
    (x.manca.length ? '<div><b style="font-size:13px">Manca</b><br><span style="font-size:13.5px">' + x.manca.map(esc).join(' · ') + '</span></div>' : '') +
    (x.consiglio ? '<div class="note" style="font-size:13.5px">' + esc(x.consiglio) + '</div>' : '') + '<button class="btn" id="o-again">Un\'altra domanda</button></div>');
  var st = $('o-stop'); if (st) st.remove(); statoO('');
  $('o-again').onclick = function () { vOrale(); };
}
function fermaOrale() { if (!O) return; O.on = false; O.annulla = true; cdNascondi(); try { if (O.A) { clearInterval(O.A.tick); clearTimeout(O.A.auto); O.A.stream.getTracks().forEach(function (t) { t.stop(); }); } } catch (e) {} try { if (O.reg && O.reg.state === 'recording') O.reg.stop(); } catch (e) {} try { player.pause(); } catch (e) {} try { if (O.ctx) O.ctx.close(); } catch (e) {} try { if (O.rec) O.rec.abort(); } catch (e) {} try { speechSynthesis.cancel(); } catch (e) {} waveOn(false); O = null; }


function vTest(arg) {
  var v = $('v-test');
  if (T && arg && arg.inCorso) return disegnaDomanda();
  T = null;
  var m = materiaCorrente(), h = '<h1 class="h1">Test</h1>', dueTutte = daRipassare();
  if (dueTutte.length) h += '<button class="giallo" data-rip><span>Rifai le ' + dueTutte.length + (dueTutte.length === 1 ? ' domanda sbagliata' : ' domande sbagliate') + '</span><span class="fr">→</span></button>';
  if (!m) { v.innerHTML = h + '<div class="empty"><b>Nessuna materia</b><span>Aggiungi una materia e carica gli appunti dalla sezione Studia.</span></div>'; return; }
  h += barraMaterie(false);
  var nq = domandeMateria(m.id).length, st = statMateria(m.id), deb = argomentiDeboli().filter(function (x) { var c = S.caricamenti.find(function (k) { return k.id === x.cid; }); return c && c.materiaId === m.id && x.pct < 85; });
  if (!nq) h += '<div class="empty"><b>Ancora nessuna domanda per ' + esc(m.nome) + '</b><span>Le domande nascono con ogni dispensa: circa 8 per argomento, più 3 per ogni approfondimento.</span></div>';
  else {
    var sims = (S.simulazioni || []).filter(function (x) { return x.mid === m.id; });
    h += '<div class="hero"><span class="lab">' + esc(m.nome) + '</span><h2>' + (st.pct === null ? 'Mettiti alla prova' : st.pct + '% giuste') + '</h2><span style="color:#D6E6F5;font-size:14px">' + nq + ' domande dalle tue dispense e dagli approfondimenti. Dopo ogni risposta trovi la spiegazione.</span><button class="btn" data-go>Test veloce · ' + Math.min(15, nq) + ' domande</button></div>';
    if (nq >= 10) h += '<button class="giallo" data-sim><span>⏱️ Simulazione d\'esame · ' + Math.min(30, nq) + ' domande in ' + Math.round(Math.min(30, nq) * 1.5) + ' minuti, voto in trentesimi' + (sims.length ? '<br><small style="font-weight:600">Ultimi voti: ' + sims.slice(-4).map(function (x) { return x.voto; }).join(' · ') + '</small>' : '') + '</span><span class="fr">→</span></button>';
    if (deb.length) h += '<div class="sez">Da rinforzare</div><div class="card" style="gap:8px">' + deb.slice(0, 4).map(function (x) { return '<button class="li" data-cap="' + x.cid + ':' + x.cap + '"><span><b>' + esc(titoloCap(x.cid, x.cap)) + '</b><br><span class="note">' + x.ko + ' errori su ' + (x.ok + x.ko) + ' · tocca per rileggere</span></span><span class="tag ' + (x.pct < 60 ? 'red' : 'grey') + '">' + x.pct + '%</span></button>'; }).join('') + '</div>';
    h += boxTracce(m);
    var car = carDi(m.id).filter(function (c) { return domandeDi(c.id).length; });
    if (car.length > 1) h += '<div class="sez">Per dispensa</div><div class="card" style="gap:8px">' + car.map(function (c) { return '<button class="li" data-v="' + c.id + '"><span><b>' + esc(c.titolo) + '</b></span><span class="note">' + domandeDi(c.id).length + ' →</span></button>'; }).join('') + '</div>';
  }
  v.innerHTML = h;
  legaMaterie(v);
  var r = v.querySelector('[data-rip]'); if (r) r.onclick = function () { avviaTest({ tipo: 'ripasso' }); };
  var g = v.querySelector('[data-go]'); if (g) g.onclick = function () { avviaTest({ tipo: 'materia', mid: m.id }); };
  var sm = v.querySelector('[data-sim]'); if (sm) sm.onclick = function () { avviaTest({ tipo: 'simulazione', mid: m.id }); };
  legaTracce(v, m);
  v.querySelectorAll('[data-v]').forEach(function (b) { b.onclick = function () { avviaTest({ tipo: 'verifica', cid: b.dataset.v }); }; });
  v.querySelectorAll('[data-cap]').forEach(function (b) { b.onclick = function () { var p = b.dataset.cap.split(':'); mostra('dispensa', p[0]); setTimeout(function () { var e = $('cap' + p[1]); if (e) e.scrollIntoView({ block: 'start' }); }, 60); }; });
}
function vOrale() {
  var v = $('v-orale'), m = materiaCorrente(), h = '<h1 class="h1">Orale</h1>';
  if (!m) { v.innerHTML = h + '<div class="empty"><b>Nessuna materia</b><span>Aggiungi una materia e carica gli appunti dalla sezione Studia.</span></div>'; return; }
  var dom = oraliMateria(m.id), ult = S.orali.filter(function (o) { return o.mid === m.id; }).slice(-3).reverse();
  if (S.oraleCid) { var solo = dom.filter(function (x) { return x.cid === S.oraleCid; }); if (solo.length) dom = solo; }
  h += barraMaterie(false) + '<div class="comm"><div class="mem" id="m0"><div class="av">P</div>Presidente</div><div class="mem" id="m1"><div class="av">C1</div>Commissario</div><div class="mem" id="m2"><div class="av">C2</div>Assistente</div></div>';
  if (!dom.length) h += '<div class="empty"><b>Ancora nessuna domanda d\'orale per ' + esc(m.nome) + '</b><span>Ogni dispensa prepara 2 domande d\'orale per argomento, con i punti che la commissione controlla.</span></div>';
  else {
    var c = S.oraleCid && S.caricamenti.find(function (k) { return k.id === S.oraleCid; });
    h += '<div class="card" id="o-box" style="align-items:center;text-align:center;gap:12px;padding:24px 16px"><button class="mic" id="o-go" aria-label="Inizia l\'orale"' + (AI.accesa ? '' : ' disabled') + '><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg></button>' +
      '<b style="font-family:\'Bricolage Grotesque\';font-size:22px">Inizia l\'orale</b><span class="note" style="font-size:14px">Una domanda a caso su ' + esc(c ? c.titolo : m.nome) + '. Rispondi a voce: il voto lo decide la commissione.</span>' +
      (c ? '<button class="linkap" id="o-tutte">usa tutta la materia</button>' : '') + notaAI() + (AI.voce ? '<span class="note">Colloquio a voce: parli liberamente, la commissione ti ascolta e ti risponde.</span>' : usaSR ? '' : '<span class="note">Rispondi a voce con il 🎤 della tastiera: il testo compare mentre parli.</span>') + '</div>';
  }
  if (ult.length) h += '<div class="sez">Ultimi orali</div><div class="card" style="gap:8px">' + ult.map(function (o) { return '<div class="li"><span>' + esc(o.domanda.slice(0, 70)) + (o.domanda.length > 70 ? '…' : '') + '<br><span class="note">' + giornoIt(o.data) + '</span></span><b>' + (o.voto >= 18 ? o.voto + (o.lode ? 'L' : '') + '/30' : 'Non sup.') + '</b></div>'; }).join('') + '</div>';
  v.innerHTML = h;
  v.querySelectorAll('[data-mat]').forEach(function (b) { b.onclick = function () { S.ultimaMateria = b.dataset.mat; S.oraleCid = null; salva(); vOrale(); }; });
  var t = $('o-tutte'); if (t) t.onclick = function () { S.oraleCid = null; salva(); vOrale(); };
  var g = $('o-go'); if (g) g.onclick = function () { $('o-box').style.cssText = ''; iniziaOrale(m.id, dom[Math.floor(Math.random() * dom.length)]); };
}

// ---------- notifiche (app aggiunta alla schermata Home) ----------
function inHome() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
function statoNotifiche() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return inHome() ? 'no' : 'installa';
  if (!AI.vapid) return 'no';
  if (Notification.permission === 'granted') return S.notifiche ? 'attive' : 'da-attivare';
  if (Notification.permission === 'denied') return 'negate';
  return 'da-attivare';
}
function chiaveB64(b) { var p = '='.repeat((4 - b.length % 4) % 4), r = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')), o = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o; }
function iscrivi() {
  return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription().then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiaveB64(AI.vapid) }); }); })
    .then(function (sub) { return api('/api/notifiche', { uid: S.uid, sub: sub.toJSON() }); });
}
function attivaNotifiche() {
  Notification.requestPermission().then(function (p) {
    if (p !== 'granted') { toast('Notifiche non attivate: puoi riattivarle dalle impostazioni del telefono.'); rerender(); return; }
    return iscrivi().then(function () { S.notifiche = true; salva(); toast('Fatto: ti avviso quando una dispensa è pronta'); rerender(); });
  }).catch(function () { toast('Non riesco ad attivare le notifiche.'); });
}
function boxNotifiche() {
  var st = statoNotifiche();
  if (st === 'da-attivare') return '<button class="dc" data-notif style="flex-direction:row;align-items:center;gap:12px;text-align:left;border:2px solid var(--navy);cursor:pointer;color:var(--ink)"><span style="font-size:24px">🔔</span><span><b style="font-size:15px">Avvisami quando la dispensa è pronta</b><br><span class="note">Una notifica sul telefono, anche ad app chiusa</span></span></button>';
  if (st === 'installa') return '<div class="note" style="text-align:center">Per ricevere una notifica quando la dispensa è pronta, aggiungi UniLampo alla schermata Home.</div>';
  if (st === 'negate') return '<div class="note" style="text-align:center">Le notifiche sono bloccate: attivale dalle impostazioni del telefono per essere avvisata.</div>';
  return '';
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});

// ---------- avvio ----------
leggiStato().then(function () {
  rerender();
  if (serveBenvenuto()) mostraBenvenuto(); else setTimeout(invitoGoogle, 1500);
  if (S.notifiche && 'Notification' in window && Notification.permission === 'granted' && AI.vapid) iscrivi().catch(function () {});
});
var daGruppo = (location.search.match(/[?&]g=([A-Za-z0-9]{6,12})/) || [])[1], daLink = (location.search.match(/[?&]s=([a-z2-9]{10,20})/) || [])[1], aGruppo = (location.search.match(/[?&]gr=([a-z2-9]{8,16})/) || [])[1];
if (daGruppo || daLink || aGruppo) { history.replaceState(null, '', '/'); setTimeout(function () { dopoBenvenuto(function () { if (aGruppo) mostra('gruppi', aGruppo); else if (daGruppo) { mostra('gruppi'); entraGruppo(daGruppo.toUpperCase()); } else apriLinkCondiviso(daLink); }); }, 700); }
var daNotifica = (location.search.match(/[?&]d=([a-z0-9-]{4,60})/) || [])[1];
if (daNotifica) { history.replaceState(null, '', '/'); setTimeout(function () { if (S.caricamenti.some(function (c) { return c.id === daNotifica; })) mostra('dispensa', daNotifica); }, 300); }
// Al rientro nell'app ricarica in silenzio le dispense dal server (servono a test, orale e ripasso).
S.caricamenti.forEach(function (c) {
  dispCarica(c.id).then(function (d) {
    var L = d && d.lavoro;
    if (c.stato !== 'pronta' && L && (L.fine || (!L.errore && Date.now() - (L.agg || 0) < 5 * 60000))) segui(c); // lavoro sul server: lo seguo
    if (cur.view !== 'orale' && !T) rerender();
  });
});
mostra('studia');
