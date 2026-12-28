/** „V AT" und „T AX": PDFs reißen Wörter gern auseinander */
const BEGRIFF = /(?<![a-zäöü])(?:v ?a ?t|t ?a ?x|gst|u ?st|m ?w ?s ?t|umsatzsteuer|mehrwertsteuer)(?![a-zäöü])\.?/gi;
/** Dahinter steht eine Nummer, kein Betrag */
const NUMMER = /^[\s.:-]*(id|nr|no\b|number|registration|reg|identifikation|point|file)/i;
const BETRAG = /(?<![\d.,])\d{1,3}(?:[.,\s]?\d{3})*[.,]\s?\d{2}(?![\d%]|\s*%)/g;
const SAETZE = [19, 7, 20, 21, 22, 23, 24, 25, 17, 18, 27];

function zahl(s: string): number {
  const t = s.replace(/\s/g, '');
  return Number(`${t.slice(0, -3).replace(/[.,]/g, '')}.${t.slice(-2)}`);
}

/**
 * Die Steuer, die auf der Rechnung selbst steht. `null` heißt: keine
 * Steuerzeile gefunden. Ein Betrag zählt nur, wenn er rechnerisch zu einem
 * Steuersatz passt, sonst würde der Nettobetrag daneben als Steuer gelesen.
 */
export function steuerLautRechnung(text: string | undefined, brutto: number): number | null {
  const t = (text ?? '').replace(/\s+/g, ' ');
  let null0 = false;
  for (const m of t.matchAll(BEGRIFF)) {
    const danach = t.slice(m.index + m[0].length, m.index + m[0].length + 60);
    if (NUMMER.test(danach)) continue;
    const betraege = [...danach.matchAll(BETRAG)];
    for (const b of betraege) {
      const w = zahl(b[0]);
      if (w > 0 && SAETZE.some((s) => Math.abs((brutto * s) / (100 + s) - w) < 0.02)) return w;
    }
    // Nur Satzzeichen, Währung oder ein Prozentsatz dazwischen: gehört zur Steuer
    if (betraege[0] && zahl(betraege[0][0]) === 0 && /^[\s.:()$€£]*(?:\d+(?:[.,]\d+)?\s*%[\s():]*)?(?:usd|eur|gbp)?[\s$€£]*$/i.test(danach.slice(0, betraege[0].index))) null0 = true;
  }
  return null0 ? 0 : null;
}
