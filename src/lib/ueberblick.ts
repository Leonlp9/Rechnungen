// Rechnungen, die nur die Startseite braucht: Vergleich mit dem Vorjahr,
// wiederkehrende Belege und die nächsten Steuertermine.

import type { Invoice } from '@/types';
import { laeuftNoch, type DetectedPattern } from '@/lib/patternDetection';

const TAG = 24 * 60 * 60 * 1000;

/**
 * Belege des Vorjahres bis zum selben Kalendertag. Ein laufendes Jahr gegen
 * ein ganzes zu halten sähe bis Dezember immer nach Rückgang aus.
 */
export function vorjahrBisHeute(invoices: Invoice[], jahr: number, heute: Date): Invoice[] {
  const belege = invoices.filter((i) => i.year === jahr - 1);
  if (jahr !== heute.getFullYear()) return belege;
  const stichtag = `${String(heute.getMonth() + 1).padStart(2, '0')}-${String(heute.getDate()).padStart(2, '0')}`;
  return belege.filter((i) => i.date.slice(5, 10) <= stichtag);
}

/** Monatliche Ausgaben, die noch laufen. Beendete Abos zählen nicht mit. */
export function laufendeKosten(muster: DetectedPattern[], heute: Date): number {
  return muster
    .filter((p) => p.type === 'ausgabe' && p.interval === 'monthly' && laeuftNoch(p, heute))
    .reduce((s, p) => s + p.avgBrutto, 0);
}

/** Regelmäßige Ausgaben, deren nächster Beleg seit über einer Woche fehlt. */
export function fehlendeBelege(muster: DetectedPattern[], heute: Date): DetectedPattern[] {
  return muster.filter((p) =>
    p.type === 'ausgabe'
    && p.interval === 'monthly'
    && p.occurrences >= 3
    && p.confidence >= 0.5
    && laeuftNoch(p, heute)
    && heute.getTime() - p.nextExpectedDate.getTime() > 7 * TAG);
}

/** Fällt eine Frist aufs Wochenende, endet sie am Montag (§ 108 Abs. 3 AO). */
function werktag(d: Date): Date {
  const tag = d.getDay();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (tag === 6 ? 2 : tag === 0 ? 1 : 0));
}

export interface Termin {
  titel: string;
  text: string;
  datum: Date;
}

export function steuertermine({
  heute, voranmeldung, erklaerung,
}: {
  heute: Date;
  /** Fällt für das Quartal Umsatzsteuer an? */
  voranmeldung: (jahr: number, quartal: number) => boolean;
  /** Gibt es für das Jahr überhaupt etwas zu erklären? */
  erklaerung: (jahr: number) => boolean;
}): Termin[] {
  const start = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate());
  const inTagen = (d: Date) => Math.round((d.getTime() - start.getTime()) / TAG);
  const termine: Termin[] = [];

  // Voranmeldung: am 10. nach Quartalsende. Geprüft werden das laufende und
  // das gerade beendete Quartal; gezeigt wird erst, was in 30 Tagen fällig ist.
  const q = Math.floor(start.getMonth() / 3) + 1;
  const quartale = [
    q === 1 ? { jahr: start.getFullYear() - 1, quartal: 4 } : { jahr: start.getFullYear(), quartal: q - 1 },
    { jahr: start.getFullYear(), quartal: q },
  ];
  for (const { jahr, quartal } of quartale) {
    const datum = werktag(new Date(jahr, quartal * 3, 10));
    const tage = inTagen(datum);
    if (tage >= 0 && tage <= 30 && voranmeldung(jahr, quartal)) {
      termine.push({
        titel: `Umsatzsteuer für das ${quartal}. Quartal`,
        text: 'Voranmeldung bei vierteljährlicher Abgabe.',
        datum,
      });
    }
  }

  // Steuererklärung ohne Steuerberatung: 31. Juli des Folgejahres.
  const jahr = start.getFullYear() - 1;
  const datum = werktag(new Date(start.getFullYear(), 6, 31));
  const tage = inTagen(datum);
  if (tage >= 0 && tage <= 90 && erklaerung(jahr)) {
    termine.push({ titel: `Steuererklärung ${jahr}`, text: 'Frist ohne Steuerberatung.', datum });
  }
  return termine.sort((a, b) => a.datum.getTime() - b.datum.getTime());
}
