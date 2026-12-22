/* UniLampo · pannello del titolare */
'use strict';
var $ = function (id) { return document.getElementById(id); };
function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function dollari(x) { x = Number(x) || 0; if (x > 0 && x < 0.001) return 'meno di $0,001'; return '$' + (x < 0.1 ? x.toFixed(3) : x.toFixed(2)).replace('.', ','); }
function toast(t) { var e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('on'); }, 2600); }
var PIN = ''; try { PIN = sessionStorage.getItem('ul-pin') || ''; } catch (e) {}
function chiama(extra) {
  return fetch('/api/pannello', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ pin: PIN, azione: 'stato' }, extra || {})) })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { j.status = r.status; throw j; } return j; }); });
}
function accesso(msg) {
  $('v').innerHTML = '<div class="card" style="margin-top:30px"><span class="lab">Pannello di UniLampo</span><h2 style="font-size:24px">Inserisci il PIN</h2>' +
    (msg ? '<div class="box tr"><span class="t">Attenzione</span>' + esc(msg) + '</div>' : '') +
    '<div class="field"><label for="pin">PIN</label><input id="pin" type="password" inputmode="numeric" autocomplete="current-password"></div><button class="btn" id="entra">Entra</button><span class="note">Dopo 8 tentativi sbagliati si blocca fino a domani.</span></div>';
  var i = $('pin'); i.focus();
  var vai = function () { PIN = i.value.trim(); if (!PIN) return; carica(); };
  $('entra').onclick = vai; i.onkeydown = function (e) { if (e.key === 'Enter') vai(); };
}
function errore(e) {
  if (e && e.error === 'pin') return 'PIN sbagliato.';
  if (e && e.error === 'troppi') return 'Troppi tentativi sbagliati: il pannello è bloccato fino a domani.';
  if (e && e.error === 'nopin') return 'Su Netlify manca la variabile UNILAMPO_PIN.';
  return 'Il pannello non risponde: controlla la connessione.';
}
// Novità del pannello, le più recenti in cima. A ogni modifica dell'app aggiungi un gruppo con la data di oggi:
// dopo il PIN la pagina si apre da sola una volta su ogni telefono o computer, poi si riapre dal tasto "Novità".
// vai: la scheda del pannello da mostrare ('spesa' o 'tester'); nota: la riga che compare in cima a quella scheda.
// Senza vai la voce è "solo da sapere".
var NOVITA = [
  { data: '2026-12-22', voci: [
    { t: 'Tetto per ogni studente: 1,50 $ al giorno', d: 'Un solo studente non può più consumare il tetto di tutti. Se lo raggiunge, riprende domani.', vai: 'spesa', nota: 'ogni studente ha anche un suo tetto di 1,50 $ al giorno, dentro questo. Se alzi il tetto di oggi, si alza anche il suo.' },
    { t: 'Spese contate tutte', d: 'Con tante richieste insieme alcune spese si perdevano nel conto. Ora il totale di oggi è giusto.', vai: 'spesa', nota: 'ogni spesa è salvata da sola, quindi il totale di oggi è giusto anche con tante richieste insieme.' },
    { t: 'Voce dell\'orale pagata sul consumo vero', d: 'La trascrizione si conta su quanto usa davvero, non su una stima.', vai: 'spesa', nota: 'nella riga "Voce e ascolto dell\'orale" la trascrizione si conta su quanto usa davvero.' },
    { t: 'Tester: solo l\'inizio del codice', d: 'Il codice intero apre i dati dello studente: qui ne vedi solo i primi 5 caratteri.', vai: 'tester', nota: 'qui vedi solo i primi 5 caratteri del codice.' },
    { t: 'Codici nuovi più sicuri', d: 'I nuovi studenti hanno un codice più difficile da indovinare. I vecchi funzionano ancora.', vai: 'tester', nota: 'i codici nuovi sono più lunghi e difficili da indovinare; quelli vecchi funzionano ancora.' },
    { t: 'PIN del pannello protetto', d: 'Dopo 8 PIN sbagliati dallo stesso posto, o 50 in tutto, il pannello si blocca fino a domani, anche per te.' }
  ] }
];
var ULTIMO = null, NOV_VISTE = false;
function novitaDaVedere() {
  if (NOV_VISTE || !NOVITA.length) return false;
  var v = ''; try { v = localStorage.getItem('ul-novita') || ''; } catch (e) {}
  return NOVITA[0].data > v;
}
function segnaViste() { NOV_VISTE = true; try { localStorage.setItem('ul-novita', NOVITA[0].data); } catch (e) {} }
function mostraNovita() {
  var h = '';
  NOVITA.forEach(function (n, gi) {
    h += '<div class="card"><span class="lab">Novità · ' + new Date(n.data + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) + '</span>' +
      (gi === 0 ? '<h2 style="font-size:24px">Cosa è cambiato</h2>' : '') +
      n.voci.map(function (v, vi) {
        return '<div class="nov"><b>' + esc(v.t) + '</b><span class="d">' + esc(v.d) + '</span>' +
          (v.vai ? '<button class="btn ghost small" data-nov="' + gi + '-' + vi + '" style="color:var(--blu)">' + (v.vai === 'tester' ? 'Vai ai tester' : 'Vai alla spesa di oggi') + ' →</button>' : '<span class="tag grey">Solo da sapere</span>') + '</div>';
      }).join('') + '</div>';
  });
  $('v').innerHTML = h + '<button class="btn" id="nov-ok">Ho visto, vai al pannello</button>';
  window.scrollTo(0, 0);
  $('nov-ok').onclick = function () { segnaViste(); disegna(ULTIMO); window.scrollTo(0, 0); };
  document.querySelectorAll('[data-nov]').forEach(function (b) {
    b.onclick = function () { var k = b.dataset.nov.split('-'); segnaViste(); disegna(ULTIMO, NOVITA[+k[0]].voci[+k[1]]); };
  });
}
// Dopo "Vai": la scheda giusta, con la riga della novità in cima e il bordo blu per qualche secondo.
function evidenzia(v) {
  var c = $('c-' + v.vai); if (!c) return;
  c.insertAdjacentHTML('afterbegin', '<div class="nov-nota"><b>Novità:</b> ' + esc(v.nota) + '</div>');
  c.insertAdjacentHTML('beforebegin', '<button class="back" id="nov-torna">← Torna alle novità</button>');
  $('nov-torna').onclick = mostraNovita;
  c.classList.add('evid'); $('nov-torna').scrollIntoView({ block: 'start' });
  setTimeout(function () { c.classList.add('via'); }, 3500);
}
function carica(extra) {
  return chiama(extra).then(function (d) { try { sessionStorage.setItem('ul-pin', PIN); } catch (e) {} ULTIMO = d; if (novitaDaVedere()) mostraNovita(); else disegna(d); return d; })
    .catch(function (e) { if (e && (e.error === 'pin' || e.error === 'troppi' || e.error === 'nopin')) { try { sessionStorage.removeItem('ul-pin'); } catch (x) {} PIN = ''; accesso(errore(e)); } else if (e && e.error === 'nochiave') toast('Manca la chiave Anthropic su Netlify.'); else if (e && e.error === 'maxextra') toast('Oggi il tetto è già al massimo.'); else toast(errore(e)); });
}
var GRUPPI = [
  { nome: 'Dispense e mappe', nota: 'modello avanzato', voci: ['capitolo', 'mappa'] },
  { nome: 'Ricerca fonti', nota: 'modello economico + ricerca web', voci: ['ricerca'] },
  { nome: 'Argomenti, domande, approfondimenti, orale', nota: 'modello economico', voci: ['argomenti', 'domande', 'approfondisci', 'orale', 'domandeT', 'mappaT'] },
  { nome: 'Foto degli appunti e tracce d\'esame', nota: 'modello economico', voci: ['foto', 'tracce'] },
  { nome: 'Voce e ascolto dell\'orale', nota: 'OpenAI', voci: ['voce', 'trascrizione'] },
];
function quando(ms) {
  if (!ms) return '–';
  var d = new Date(ms), oggi = new Date(), ieri = new Date(Date.now() - 864e5);
  if (d.toDateString() === oggi.toDateString()) return 'oggi ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === ieri.toDateString()) return 'ieri';
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}
var PERIODO = 7;
var EVENTI = [['caricamenti', 'File caricati'], ['dispensaPronta', 'Dispense completate'], ['testMappaPronti', 'Solo test / mappa pronti'], ['foto', 'Foto lette'], ['orale', 'Orali finiti'], ['trascrizioni', 'Risposte a voce trascritte']];
var ERRORI = [['trascrizioneKo', 'Orale · trascrizione non riuscita'], ['ripresa', 'Dispensa · ripresa automatica'], ['fermaErrore', 'Dispensa · ferma per errore'], ['incompleta', 'Dispensa · capitoli mancanti'], ['fermaTetto', 'Dispensa · ferma per il tetto']];
function cardUso(u) {
  if (!u) return '';
  var g = u.giorni.slice(-PERIODO), max = Math.max(1, Math.max.apply(null, g.map(function (x) { return x.attivi; }))), ev = PERIODO === 7 ? u.eventi7 : u.eventi30;
  var diff = u.oggi - u.ieri;
  var h = '<div class="card"><div class="flex"><span class="lab">Chi usa UniLampo</span><span class="per"><button data-per="7" class="' + (PERIODO === 7 ? 'on' : '') + '">7 giorni</button><button data-per="30" class="' + (PERIODO === 30 ? 'on' : '') + '">30 giorni</button></span></div>' +
    '<div class="kp"><div><b>' + u.oggi + '</b><span>persone attive oggi</span>' + (diff ? '<em class="' + (diff < 0 ? 'giu' : '') + '">' + (diff > 0 ? '▲ ' : '▼ ') + Math.abs(diff) + ' rispetto a ieri</em>' : '') + '</div>' +
    '<div><b>' + (PERIODO === 7 ? u.sette : u.trenta) + '</b><span>attive in ' + PERIODO + ' giorni</span><em>' + (function (k) { return k + (k === 1 ? ' nuova' : ' nuove'); })(PERIODO === 7 ? u.nuovi7 : u.nuovi30) + '</em></div>' +
    '<div><b>' + ((ev.dispensaPronta || 0) + (ev.testMappaPronti || 0)) + '</b><span>dispense e test pronti</span></div><div><b>' + (ev.orale || 0) + '</b><span>orali finiti</span></div></div>' +
    '<span class="lab">Persone attive al giorno</span><div class="chart">' + g.map(function (x, i) { return '<div class="' + (i === g.length - 1 ? 'oggi' : '') + '" title="' + x.giorno + ': ' + x.attivi + '"><span>' + (x.attivi || '') + '</span><i style="height:' + Math.round(x.attivi / max * 80) + 'px"></i>' + (PERIODO === 7 ? new Date(x.giorno + 'T12:00').toLocaleDateString('it-IT', { weekday: 'short' }) : (i % 5 === 4 ? x.giorno.slice(8) : '')) + '</div>'; }).join('') + '</div>' +
    '<table class="est">' + EVENTI.map(function (e) { return '<tr><td>' + e[1] + '</td><td>' + (ev[e[0]] || 0) + '</td></tr>'; }).join('') + '</table>' +
    '<span class="lab">Problemi negli ultimi ' + PERIODO + ' giorni</span><table class="est">' + ERRORI.map(function (e) { return '<tr><td>' + e[1] + '</td><td>' + (ev[e[0]] || 0) + '</td></tr>'; }).join('') + '</table>' +
    '<span class="note">Si conta da oggi in poi. Una persona = un codice: chi usa due telefoni con due codici conta due volte. Solo numeri, mai appunti o nomi.</span></div>';
  return h;
}
function disegna(d, evid) {
  var o = d.oggi || { usd: 0, voci: {} }, pct = Math.min(100, Math.round((o.usd / d.tetto) * 100)), h = '';
  h += cardUso(d.uso);
  h += '<div class="card" id="c-spesa"><div class="flex"><div><span class="lab">Generatore AI</span><br><b style="font-size:19px">' + (d.accesa ? 'Acceso' : 'Spento') + '</b></div><span class="sw' + (d.accesa ? ' on' : '') + '"></span></div>' +
    '<button class="btn' + (d.accesa ? ' v' : '') + '" id="sw">' + (d.accesa ? 'Spegni il generatore' : 'Accendi il generatore') + '</button>' +
    '<span class="note">Spento: chi usa l\'app vede “in pausa”, ma dispense già pronte, test e ripasso funzionano.</span>' +
    '<div class="flex" style="margin-top:6px"><span class="lab">Oggi</span><b>' + dollari(o.usd) + ' di ' + dollari(d.tetto) + '</b></div><div class="bar"><i class="' + (pct >= 80 ? 'low' : '') + '" style="width:' + pct + '%"></i></div>' +
    (pct >= 80 ? '<div class="box tr"><span class="t">Tetto quasi raggiunto</span>Arrivati al tetto la preparazione delle dispense si ferma fino a domani.</div>' : '') +
    (d.tetto < d.tettoBase + d.extraMax ? '<button class="btn ghost small" id="piu" style="color:var(--blu)">Alza il tetto di 1 dollaro, solo per oggi</button>' : '<span class="note">Tetto di oggi già alzato al massimo.</span>') +
    (d.tetto > d.tettoBase ? '<span class="note">Tetto normale ' + dollari(d.tettoBase) + ', oggi alzato a ' + dollari(d.tetto) + '. Domani torna normale.</span>' : '') + '<table class="est">';
  GRUPPI.forEach(function (g) {
    var usd = 0, ch = 0, ric = 0;
    g.voci.forEach(function (v) { var x = o.voci[v]; if (x) { usd += x.usd; ch += x.chiamate; ric += x.ricerche || 0; } });
    h += '<tr><td>' + g.nome + '<br><span class="note">' + g.nota + ' · ' + ch + (ch === 1 ? ' chiamata' : ' chiamate') + (ric ? ' · ' + ric + (ric === 1 ? ' ricerca web' : ' ricerche web') : '') + '</span></td><td>' + dollari(usd) + '</td></tr>';
  });
  h += '</table></div>';
  var max = Math.max.apply(null, d.giorni.map(function (g) { return g.usd; }).concat([0.01])), tot = d.giorni.reduce(function (a, g) { return a + g.usd; }, 0);
  h += '<div class="card"><span class="lab">Ultimi 7 giorni</span><div class="chart">' + d.giorni.map(function (g, i) {
    var gg = new Date(g.giorno + 'T12:00:00');
    return '<div class="' + (i === d.giorni.length - 1 ? 'oggi' : '') + '" title="' + dollari(g.usd) + '"><span>' + (g.usd ? dollari(g.usd) : '') + '</span><i style="height:' + Math.round((g.usd / max) * 70) + 'px"></i>' + gg.toLocaleDateString('it-IT', { weekday: 'short' }) + '</div>';
  }).join('') + '</div><span class="note">Totale settimana ' + dollari(tot) + '. Il limite mensile è quello impostato nella console Anthropic.</span></div>';
  h += '<div class="card" id="c-tester"><span class="lab">Tester · ' + d.tester.length + '</span>';
  if (!d.tester.length) h += '<span class="note" style="font-size:14px">Ancora nessuno ha usato l\'app.</span>';
  d.tester.forEach(function (t) {
    var attiva = t.agg && Date.now() - t.agg < 3 * 864e5;
    h += '<div class="li"><span><b>' + esc(t.codice) + '</b><br><span class="note">' + t.materie + (t.materie === 1 ? ' materia' : ' materie') + ' · ' + t.dispense + (t.dispense === 1 ? ' dispensa' : ' dispense') + ' · ' + t.risposte + ' risposte · ' + t.orali + (t.orali === 1 ? ' orale · ' : ' orali · ') + quando(t.agg) + '</span></span><span class="tag' + (attiva ? '' : ' grey') + '">' + (attiva ? 'attiva' : 'ferma') + '</span></div>';
  });
  h += '<span class="note">Vedi solo i numeri, mai gli appunti o le dispense.</span></div>';
  var R = d.regole, pe = R.PREZZI[R.ECONOMICO], pc = R.PREZZI[R.COSTOSO];
  if (d.ultimoErrore) h += '<div class="box tr"><span class="t">Ultimo errore · ' + esc(quando(Date.parse(d.ultimoErrore.quando))) + '</span><b>' + esc(d.ultimoErrore.motivo) + '</b> (codice ' + esc(d.ultimoErrore.status) + ', passo ' + esc(d.ultimoErrore.passo) + ')<br><span class="note">' + esc(d.ultimoErrore.dettaglio) + '</span></div>';
  h += '<div class="card"><span class="lab">Chiave e regole di costo</span><div class="li"><span>Chiave Anthropic su Netlify</span><span class="tag' + (d.chiave ? '' : ' red') + '">' + (d.chiave ? 'presente' : 'manca') + '</span></div>' +
    '<div class="li"><span>Voce dell\'orale</span><span class="tag' + (d.chiaveVoce ? '' : ' grey') + '">' + (d.voceGateway ? 'attiva · crediti Netlify' : d.chiaveVoce ? 'attiva · chiave OpenAI' : 'voce del telefono') + '</span></div>' +
    '<table class="est"><tr><td>Tetto giornaliero (nel codice)</td><td>' + dollari(d.tetto) + '</td></tr>' +
    '<tr><td>Modello economico<br><span class="note">' + esc(R.ECONOMICO) + ' · per milione di token</span></td><td>' + dollari(pe.in) + ' in · ' + dollari(pe.out) + ' out</td></tr>' +
    '<tr><td>Modello avanzato (solo dispense)<br><span class="note">' + esc(R.COSTOSO) + ' · per milione di token</span></td><td>' + dollari(pc.in) + ' in · ' + dollari(pc.out) + ' out</td></tr>' +
    '<tr><td>Ricerca web</td><td>' + dollari(R.PREZZO_RICERCA) + ' a ricerca</td></tr>' +
    '<tr><td>Per ogni argomento</td><td>max ' + R.RICERCHE_PER_ARGOMENTO + ' ricerche, ' + R.MAX_FONTI_PER_ARGOMENTO + ' fonti</td></tr></table>' +
    '<span class="note">Ogni dispensa, ricerca e approfondimento si genera una volta e poi si riusa gratis. Prezzi in dollari: Anthropic fattura in dollari.</span></div>';
  h += '<div class="row"><button class="btn ghost small" id="agg" style="color:var(--blu)">Aggiorna</button><button class="btn ghost small" id="nov" style="color:var(--blu)">Novità</button><button class="btn ghost small" id="esci" style="color:var(--kob)">Esci</button></div>';
  $('v').innerHTML = h;
  document.querySelectorAll('[data-per]').forEach(function (b) { b.onclick = function () { PERIODO = +b.dataset.per; disegna(d); }; });
  $('sw').onclick = function () { this.disabled = true; carica({ azione: 'interruttore', accesa: !d.accesa }).then(function (x) { if (x) toast(x.accesa ? 'Generatore acceso' : 'Generatore spento'); }); };
  $('agg').onclick = function () { carica(); };
  $('nov').onclick = mostraNovita;
  var piu = $('piu'); if (piu) piu.onclick = function () { piu.disabled = true; carica({ azione: 'tetto+' }).then(function (x) { if (x) toast('Tetto di oggi: ' + dollari(x.tetto)); }); };
  $('esci').onclick = function () { try { sessionStorage.removeItem('ul-pin'); } catch (e) {} PIN = ''; accesso(); };
  if (evid) evidenzia(evid);
}
if (PIN) carica(); else accesso();
