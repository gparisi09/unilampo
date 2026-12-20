# UniLampo — istruzioni per Claude Code

App di studio universitario (PWA) di Giovanni Parisi. Lo studente carica appunti (PDF, testo, foto) e UniLampo prepara dispense fedeli, mappe, test a crocette, simulazioni d'esame e un orale a voce con voto in trentesimi.
Progetto **separato da Bandolampo**: il codice è stato copiato, non è condiviso. Non toccare Bandolampo lavorando qui.

- Sito: https://unilampo.netlify.app (Netlify, team Personal, site id `1bf586e8-62e5-48ad-9549-3103b836068b`)
- Repo: GitHub `gparisi09/unilampo`. Netlify pubblica il ramo **`main`**; il ramo di lavoro è `lavoro`. Dopo ogni modifica: push su `main` (e su `lavoro`) e controlla che il deploy sia "ready".
- Lingua: tutto in **italiano** (interfaccia, commenti, messaggi di commit).

## Come lavorare con Giovanni (regole sue, da rispettare)

1. **Prima una proposta grafica, poi il codice.** Per ogni funzione nuova o schermata nuova: mostra uno screenshot o un mockup, aspetta il suo ok.
2. **Manda sempre gli screenshot** di quello che hai cambiato (telefono 390×844, e desktop se cambia).
3. **Se qualcosa non è chiaro, chiedi prima di partire** ("non partire come un razzo").
4. **Niente numeri inventati**: costi, tempi e statistiche solo se misurati o con fonte.
5. Istruzioni tecniche (Netlify, Google Cloud, console Anthropic) **un passo alla volta**, aspettando il suo "fatto".
6. Può pubblicare tutto quando è pronto e provato (ha detto "pubblica tutto").
7. **Costi**: non attivare servizi a pagamento, non aggiungere nuove chiavi API (niente nuove chiavi OpenAI o altro). Solo la sua chiave Anthropic, con limite mensile nella console. **Le chiavi le inserisce lui su Netlify, mai in chat né nel codice.**
8. I tester (studenti) **non devono mai vedere** interruttore AI, costi o spiegazioni sull'AI: quelli stanno solo nel pannello `/pannello`.
9. Chi usa l'app con il solo codice **non deve mai perdere i dati** (vedi "Account e dati").

## Struttura

```
public/                 l'app (HTML+CSS in index.html, tutto il JS in app.js, niente framework, niente build)
  index.html            markup + CSS (variabili colore in :root, tema scuro con html.scuro)
  app.js                tutta l'interfaccia: viste Studia / Test / Orale / Gruppi, benvenuto, schede (sheet)
  pannello.html/.js     pannello del titolare (PIN): interruttore AI, tetto di spesa, statistiche d'uso
  privacy.html          informativa privacy (/privacy), serve anche per Google e per gli store
  sw.js                 service worker (PWA, notifiche push)
netlify/functions/      funzioni Netlify v2 (export default async (req) + config.path)
netlify/lib/            codice comune
  regole.mjs            TUTTE le regole di costo: modelli, listino, tetto giornaliero, limiti fonti
  claude.mjs            chiamate dirette all'API Anthropic (con ripetizioni su 408/409/429/5xx/529)
  dispensa.mjs, passi.mjs   preparazione della dispensa a passi (argomenti, ricerca, capitoli, domande, mappa)
  statistiche.mjs       contatori d'uso anonimi (uid cifrato) e tempi medi per le stime
  unisci.mjs            unione dei dati di due codici quando si entra con Google
  avvisi.mjs            notifiche push (VAPID)
```

### Funzioni (API)

| Percorso | File | Cosa fa |
|---|---|---|
| `/api/stato` | stato.mjs | stato AI, tetto, tempi medi, `google` (client id) per l'app |
| `/api/dati` | dati.mjs | legge/salva i dati dello studente (store `utenti`), promemoria |
| `/api/caricamento` | caricamento.mjs | riceve il testo degli appunti (i PDF si leggono sul telefono con pdf.js) |
| `/api/prepara` | prepara-background.mjs | **background** (fino a 15 min): prepara dispensa / test / mappa |
| — (ogni 5 min) | controllore.mjs | riprende da solo le preparazioni ferme (max 3 riprese) |
| `/api/genera` | genera.mjs | approfondimenti, orale (domande e voto) |
| `/api/foto`, `/api/foto-leggi` | foto.mjs, foto-background.mjs | foto degli appunti → testo (Haiku vision), foto cancellate dopo la lettura |
| `/api/tracce`, `/api/tracce-prepara` | tracce.mjs, tracce-background.mjs | tracce d'esame del prof → simulazione nel suo stile |
| `/api/trascrivi`, `/api/voce` | trascrivi.mjs, voce.mjs | trascrizione e voce dell'orale (OpenAI tramite AI Gateway di Netlify, tetto 0,50 $/giorno) |
| `/api/gruppi` | gruppi.mjs | gruppi di studio e link di condivisione |
| `/api/notifiche` | notifiche.mjs | iscrizione alle notifiche push |
| — (ogni 15 min) | promemoria.mjs | promemoria giornaliero all'ora scelta (fuso Europe/Rome) |
| `/api/accesso` | accesso.mjs | accesso con Google: verifica il token, collega/unisce i dati |
| `/api/pannello` | pannello.mjs | pannello del titolare (PIN `UNILAMPO_PIN`) |

Dati: Netlify Blobs (store `utenti`, `dispense`, `testi`, `pezzi`, `lavori`, `foto`, `tracce`, `gruppi`, `notifiche`, `promemoria`, `account`, `statistiche`, `spesa`, `config`, `cache`, `voce`), sempre con consistenza forte.

## Variabili d'ambiente su Netlify

| Variabile | Note |
|---|---|
| `ANTHROPIC_API_KEY` | chiave di Giovanni, la mette lui |
| `UNILAMPO_PIN` | PIN del pannello; dopo averlo cambiato serve un nuovo deploy |
| `GOOGLE_CLIENT_ID` | `304295580721-0mkld9ofjvnfsfbvnrhim1mfnnd1kqam.apps.googleusercontent.com` (pubblico). Senza, l'accesso Google è nascosto |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | notifiche push |
| `OPENAI_*` | messe da Netlify AI Gateway, non da Giovanni |

## Costi (non cambiarli senza chiedere)

- AI **spenta di default**, si accende dal pannello. Tetto di spesa giornaliero in `regole.mjs` (`puoSpendere`, `registraSpesa`).
- Modello economico `claude-haiku-5-5` dove basta; `claude-sonnet-5-5` solo per scrivere dispensa e mappa.
- Thinking: Haiku `{type:"disabled"}` (salvo ricerca web, allora max_tokens ≥ 8000), Sonnet `{type:"between_tools"}`.
- Ogni contenuto si genera **una volta** e si riusa. Una ripresa non deve costare più della creazione.

## Account e dati (importante)

- Ogni studente ha un codice casuale (`S.uid`, salvato in localStorage `unilampo` e sul server).
- **Benvenuto** (`mostraBenvenuto` in app.js): chi non ha account e non ha dati deve entrare con Google (oppure con un codice esistente). Animazione: logo → onde in diagonale → foglio che sale; "Registrati" sposta le onde e cambia i testi. Solo `transform`/`opacity` per restare fluida su iPhone.
- Chi ha già dati con il codice **non viene bloccato**: vede una volta l'invito a collegare Google (`invitoGoogle`).
- Entrando con Google su un telefono che ha già dati, il server **unisce** (copia) quei dati nell'account (`netlify/lib/unisci.mjs`): il vecchio codice resta intatto e funzionante. Non cambiare questo comportamento.

## Prove in locale

Il cartellone di prova non è nel repo (vedi la cartella `test/` dello zip, se presente): un server finto `server.mjs` che imita Anthropic, OpenAI e Google, e flussi Playwright (`fA`…`fH`). Avvio: `node server.mjs` (porta 8899), poi `python3 fH.py`. Controlla sempre che non ci siano errori JS (`ERR []`).

## Cose da ricordare

- Lo stile: sfondo celeste tenue `#E4F2FC`, blu `#1E4FD8`, navy `#0F2350`, blocchi grandi e contrasti forti, niente schermate una dentro l'altra. Font: Bricolage Grotesque (titoli) e Inter.
- L'orale deve funzionare su iPhone (registrazione a pezzi da ~22 s trascritti in parallelo, pausa di 6 s con conto alla rovescia, massimo 6 minuti).
- Store: pubblicazione a nome personale di Giovanni. Google Play via TWA (PWABuilder); App Store più avanti (servono funzioni native).
