// Belege fürs private Auto: Tanken, TÜV, Werkstatt. Mit der Kilometerpauschale
// sind sie abgegolten und werden nie zusätzlich abgezogen. Wohin ein Beleg
// gehört, weiß aber nur der Nutzer, deshalb gibt es je Beleg eine Auswahl.

import type { Invoice } from '@/types';

/** `privat` steht nicht hier: Das ist eine eigene Kategorie am Beleg. */
export type AutoWahl = 'pauschale' | 'erstattet';

const TAG = 86_400_000;

/**
 * Die eigene Rechnung, auf der dieser Beleg als Auslage steht. Gesucht wird
 * eine Zeile mit „Auslage" oder „Erstattung" und genau diesem Betrag.
 */
export function erstattungsRechnung(beleg: Invoice, alle: Invoice[]): Invoice | null {
  if (beleg.type !== 'ausgabe' || beleg.brutto <= 0) return null;
  const betrag = beleg.brutto.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, '\\.');
  const zahl = new RegExp(`(?<![\\d.,])${betrag}(?!\\d|\\s*%)`);
  return alle.find((r) => {
    if (r.type !== 'einnahme' || r.storno_of || r.brutto + 0.001 < beleg.brutto) return false;
    if (alle.some((s) => s.storno_of === r.id)) return false;
    const tage = (Date.parse(r.date) - Date.parse(beleg.date)) / TAG;
    if (tage < 0 || tage > 366) return false;
    return (r.pdf_text ?? '').split(/(?=auslage|erstattung|verauslagt)/i).slice(1).some((zeile) => zahl.test(zeile.slice(0, 200)));
  }) ?? null;
}
