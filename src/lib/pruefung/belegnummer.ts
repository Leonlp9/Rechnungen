// Vergleicht zwei Belege im Detail. Gleicher Betrag am gleichen Tag heißt noch
// nichts: Wer dreimal dasselbe kauft, hat drei Belege. Erst die Nummer auf dem
// Beleg oder der Text der PDF zeigt, ob es wirklich derselbe ist.

import type { Invoice } from '@/types';

// Manche PDFs zerreißen Wörter („Inv oi ce number"), deshalb darf zwischen den
// Buchstaben ein Leerzeichen stehen.
const locker = (wort: string) => [...wort].join('\\s?');
const WERT = '[\\s:#.]*([a-z0-9][a-z0-9\\-/_]{3,})';
const NUMMER = [
  new RegExp(`(?:${['rechnungs', 'beleg', 'quittungs', 'gutschrift'].map(locker).join('|')})s?[\\s-]*(?:${locker('nummer')}|nr\\.?|no\\.?)${WERT}`, 'gi'),
  new RegExp(`(?:${['invoice', 'receipt', 'document'].map(locker).join('|')})[\\s-]*(?:${locker('number')}|no\\.?|nr\\.?|id|#)${WERT}`, 'gi'),
  new RegExp(`(?:transaction id|transaktionscode)${WERT}`, 'gi'),
];

/** Die Nummer, die auf dem Beleg steht, oder leer. */
export function belegnummer(inv: Invoice): string {
  // Stripe-Rechnungen (Suno, Anthropic, vidIQ) liefern statt des Bindestrichs
  // ein Nullzeichen. Ohne Ersatz bliebe nur die Kundenkennung übrig, und jede
  // Rechnung sähe gleich aus.
  // eslint-disable-next-line no-control-regex
  const text = (inv.pdf_text ?? '').replace(/[\u0000\u2010-\u2015\u2212\u00ad]/g, '-');
  for (const muster of NUMMER) {
    for (const treffer of text.matchAll(muster)) {
      const nr = treffer[1].replace(/[-/_]+$/, '').toUpperCase();
      // Ein Datum oder ein Wort ist keine Nummer
      if (/\d{3,}/.test(nr) && !/^\d{4}-\d{2}-\d{2}$/.test(nr)) return nr;
    }
  }
  return '';
}

const lesbar = (inv: Invoice) => {
  const t = (inv.pdf_text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  return t.length >= 80 ? t : '';
};

export type Vergleich =
  /** Nummer, Datei oder Text stimmen überein */
  | 'derselbe'
  /** Nummer oder Text unterscheiden sich */
  | 'verschieden'
  /** Es gibt nichts, woran man es erkennen könnte */
  | 'unklar';

export function vergleiche(a: Invoice, b: Invoice): Vergleich {
  if (a.pdf_sha256 && a.pdf_sha256 === b.pdf_sha256) return 'derselbe';
  if (a.pdf_path && a.pdf_path === b.pdf_path) return 'derselbe';
  const na = belegnummer(a);
  const nb = belegnummer(b);
  if (na && nb) {
    if (na !== nb) return 'verschieden';
    // Dieselbe Nummer mit Monaten dazwischen ist eher eine Kundennummer
    return Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 45 * 86_400_000 ? 'derselbe' : 'unklar';
  }
  const ta = lesbar(a);
  const tb = lesbar(b);
  if (ta && tb) return ta === tb ? 'derselbe' : 'unklar';
  return 'unklar';
}

/** Fortlaufende Nummer je Kunde, wie Stripe sie vergibt: `ABCD1234-0027`. */
export function laufnummer(inv: Invoice): { reihe: string; nr: number } | null {
  const t = belegnummer(inv).match(/^([A-Z0-9]{8})-(\d{4})$/);
  return t ? { reihe: t[1], nr: Number(t[2]) } : null;
}
