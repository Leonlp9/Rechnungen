// Gewinn, Einnahmen und Ausgaben übers Jahr und das Vorjahr zum selben
// Kalendertag. Überblick und Eigene Tafel zeigen daraus dieselben Zahlen.

import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { useAppStore } from '@/store';
import type { DashboardData } from '@/hooks/useDashboardData';
import type { Invoice } from '@/types';
import { fahrtenbuch, type Fahrt } from '@/lib/db';
import { vorjahrBisHeute } from '@/lib/ueberblick';
import { berechneAnlagegueter } from '@/lib/steuer/anlagen';
import { berechneEuer, monatsGewinne } from '@/lib/steuer/gewinn';

/** Alle Belege je Monat, so wie das Geld geflossen ist. */
export function rohMonate(belege: Invoice[]) {
  const monate = Array.from({ length: 12 }, () => ({ einnahmen: 0, ausgaben: 0, gewinn: 0 }));
  for (const b of belege) {
    const m = monate[b.month - 1];
    if (!m) continue;
    if (b.type === 'einnahme') m.einnahmen += b.brutto;
    else if (b.type === 'ausgabe') m.ausgaben += b.brutto;
    m.gewinn = m.einnahmen - m.ausgaben;
  }
  return monate;
}

/** Aus Monatswerten wird der Stand am Ende jedes Monats, beginnend bei null. */
export function aufgelaufen(monate: { einnahmen: number; ausgaben: number; gewinn: number }[], bis: number) {
  const reihe = (feld: 'einnahmen' | 'ausgaben' | 'gewinn') => {
    let stand = 0;
    return [0, ...monate.slice(0, bis).map((m) => (stand += m[feld]))];
  };
  return { linieEin: reihe('einnahmen'), linieAus: reihe('ausgaben'), linieGewinn: reihe('gewinn') };
}

/** Wie viele Monate des Jahres schon begonnen haben. */
export function begonneneMonate(jahr: number): number {
  const heute = new Date();
  return jahr === heute.getFullYear() ? heute.getMonth() + 1 : 12;
}

export function useJahresverlauf(data: Pick<DashboardData, 'invoices' | 'yearInvoices' | 'euer' | 'selectedYear'>) {
  const { invoices, yearInvoices, euer, selectedYear } = data;
  const steuerregelung = useAppStore((s) => s.steuerregelung);
  const angestellt = useAppStore((s) => s.rechtsform === 'angestellt');
  const kmPauschale = useAppStore((s) => s.kmPauschale);
  const fahrzeugImBetriebsvermoegen = useAppStore((s) => s.fahrzeugImBetriebsvermoegen);
  const dataVersion = useAppStore((s) => s.dataVersion);

  // Was nicht im Speicher liegt: die Fahrten des Vorjahres
  const [fahrtenVorjahr, setFahrtenVorjahr] = useState<Fahrt[]>([]);
  useEffect(() => {
    let aktuell = true;
    fahrtenbuch.getJahresauswertung(selectedYear - 1, kmPauschale)
      .then((f) => { if (aktuell) setFahrtenVorjahr(f.fahrten); })
      .catch(console.error);
    return () => { aktuell = false; };
  }, [selectedYear, kmPauschale, dataVersion]);

  const vorjahr = useMemo(() => {
    const heute = new Date();
    const belege = vorjahrBisHeute(invoices, selectedYear, heute);
    if (belege.length === 0) return null;
    if (angestellt) {
      const summe = (t: string) => belege.filter((i) => i.type === t).reduce((s, i) => s + i.brutto, 0);
      const ein = summe('einnahme');
      const aus = summe('ausgabe');
      return { ein, aus, gewinn: ein - aus, ...aufgelaufen(rohMonate(belege), 12) };
    }
    const jahr = selectedYear - 1;
    // Güter aus früheren Jahren schreiben weiter ab, deshalb gehören sie dazu.
    const gueter = berechneAnlagegueter([...invoices.filter((i) => i.year < jahr), ...belege], jahr, steuerregelung);
    const stichtag = format(heute, 'MM-dd');
    const dienstKm = fahrtenVorjahr
      .filter((f) => f.art === 'dienst' && (selectedYear !== heute.getFullYear() || f.datum.slice(5, 10) <= stichtag))
      .reduce((s, f) => s + f.km, 0);
    const profil = { steuerregelung, kmPauschale, fahrzeugImBetriebsvermoegen };
    const e = berechneEuer({ invoices: belege, jahr, profil, dienstKm, afaJahresbetrag: gueter.reduce((s, g) => s + g.jahresAfa, 0) });
    // Die Vergleichslinie zeigt das ganze Vorjahr, damit man sieht, wohin es lief.
    const reihe = monatsGewinne(invoices, jahr, profil, e.afaJahresbetrag, e.kmPauschaleBetrag);
    return { ein: e.betriebseinnahmen, aus: e.betriebsausgaben, gewinn: e.gewinn, ...aufgelaufen(reihe, 12) };
  }, [invoices, selectedYear, angestellt, steuerregelung, kmPauschale, fahrzeugImBetriebsvermoegen, fahrtenVorjahr]);

  const linien = useMemo(() => {
    const bis = begonneneMonate(selectedYear);
    if (angestellt) return aufgelaufen(rohMonate(yearInvoices), bis);
    return aufgelaufen(monatsGewinne(
      invoices, selectedYear, { steuerregelung, kmPauschale, fahrzeugImBetriebsvermoegen },
      euer.afaJahresbetrag, euer.kmPauschaleBetrag + euer.verpflegungsmehraufwand,
    ), bis);
  }, [invoices, yearInvoices, euer, selectedYear, angestellt, steuerregelung, kmPauschale, fahrzeugImBetriebsvermoegen]);

  return { vorjahr, linien };
}
