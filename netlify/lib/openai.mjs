import { oggi, spesaDel } from "./base.mjs";

// Voce e ascolto dell'orale. Due strade, senza chiavi nuove:
// - AI Gateway di Netlify (come Bandolampo): Netlify mette da sé OPENAI_API_KEY e OPENAI_BASE_URL
//   e il costo si paga in crediti Netlify (180 crediti ogni dollaro di uso);
// - oppure una chiave OpenAI propria, se un giorno la si aggiunge.
export const viaGateway = () => /netlify/i.test(process.env.OPENAI_BASE_URL || "");
export const chiaveOpenAI = () => !!process.env.OPENAI_API_KEY;
export const urlOpenAI = () => (viaGateway() ? process.env.OPENAI_BASE_URL : "https://api.openai.com/v1").replace(/\/+$/, "");

// Tetto a parte per la voce pagata in crediti Netlify (team Personal, crediti in comune con Bandolampo).
export const TETTO_VOCE_GATEWAY_GIORNO = 0.5; // dollari al giorno, circa 90 crediti Netlify: una decina di orali
// La spesa della voce si legge dalle voci "voce" e "trascrizione" del conto del giorno (base.mjs), che non si
// perdono anche con più trascrizioni in parallelo. Il vecchio blob gateway/<giorno> non serve più: le stesse
// spese stanno anche nel vecchio blob del giorno, che spesaDel somma ancora.
export async function voceGatewayOk(usd) {
  if (!viaGateway()) return true;
  try {
    const v = (await spesaDel(oggi())).voci, speso = ((v.voce && v.voce.usd) || 0) + ((v.trascrizione && v.trascrizione.usd) || 0);
    return speso + usd <= TETTO_VOCE_GATEWAY_GIORNO;
  } catch (e) { console.error("spesa voce non leggibile", e.message); return false; }
}
