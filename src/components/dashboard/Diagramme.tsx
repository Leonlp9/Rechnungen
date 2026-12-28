// Alle Diagramme der Eigenen Tafel, gebaut aus BalkenVerlauf und LinienVerlauf.

import { useMemo } from 'react';
import { format, getDaysInMonth, subDays } from 'date-fns';
import { de } from 'date-fns/locale';
import type { Invoice } from '@/types';
import { detectPatterns, forecastCurrentMonth, laeuftNoch } from '@/lib/patternDetection';
import { begonneneMonate, rohMonate } from '@/hooks/useJahresverlauf';
import { SummenZeile } from './bausteine';
import { useDashboardContext } from './DashboardContext';
import { afaJeJahr } from './Kennzahlen';
import {
  AlleKnopf, Baustein, BalkenVerlauf, EIN_AUS, FARBE_AUS, Legende, LinienVerlauf, MONATE, MONATE_KURZ, summen, useGeld,
  type Gruppe, type Punkt,
} from './bausteine';

const TAG = 86_400_000;

/** Einnahmen und Ausgaben für jeden der genannten Tage. */
function tagesgruppen(invoices: Invoice[], tage: Date[], kurz: string): Gruppe[] {
  const jeTag = new Map<string, Invoice[]>();
  for (const i of invoices) {
    const t = i.date.slice(0, 10);
    const liste = jeTag.get(t);
    if (liste) liste.push(i); else jeTag.set(t, [i]);
  }
  return tage.map((tag) => {
    const s = summen(jeTag.get(format(tag, 'yyyy-MM-dd')) ?? []);
    return { name: format(tag, 'd. MMMM', { locale: de }), kurz: format(tag, kurz, { locale: de }), werte: [s.ein, s.aus] };
  });
}

/** Ohne Zeigen steht der letzte Tag mit Belegen in der Ablesezeile. */
const letzterMitWert = (g: Gruppe[]) => g.reduce((m, x, i) => (x.werte.some((w) => w > 0) ? i : m), 0);
const leer = (g: Gruppe[]) => g.every((x) => x.werte.every((w) => w === 0));

export function MonatsverlaufBaustein() {
  const { loading, yearInvoices, selectedYear, selectedMonth, setSelectedMonth } = useDashboardContext();
  const geld = useGeld();
  const gruppen = rohMonate(yearInvoices).map((m, i) => ({ name: MONATE[i], kurz: MONATE_KURZ[i], werte: [m.einnahmen, m.ausgaben] }));
  return (
    <Baustein titel="Monatsverlauf" aktion={<Legende reihen={EIN_AUS} />} laden={loading} leer={leer(gruppen) && `In ${selectedYear} gibt es noch keine Belege.`}>
      <BalkenVerlauf
        gruppen={gruppen} geld={geld} uebrig aktiv={selectedMonth - 1} onWaehlen={(i) => setSelectedMonth(i + 1)}
        knopf={<AlleKnopf ziel={`/invoices?fyear=${selectedYear}&fmonth=${selectedMonth}`} text={`Belege im ${MONATE[selectedMonth - 1]}`} />}
      />
    </Baustein>
  );
}

export function Letzte28TageBaustein() {
  const { loading, invoices } = useDashboardContext();
  const geld = useGeld();
  const gruppen = useMemo(() => {
    const heute = new Date();
    return tagesgruppen(invoices, Array.from({ length: 28 }, (_, i) => subDays(heute, 27 - i)), 'd. MMM');
  }, [invoices]);
  return (
    <Baustein titel="Letzte 28 Tage" aktion={<Legende reihen={EIN_AUS} />} laden={loading} leer={leer(gruppen) && 'In den letzten 28 Tagen gibt es keine Belege.'}>
      <BalkenVerlauf gruppen={gruppen} geld={geld} uebrig aktiv={letzterMitWert(gruppen)} />
    </Baustein>
  );
}

export function TageBaustein() {
  const { loading, invoices, selectedMonth, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const gruppen = useMemo(() => tagesgruppen(
    invoices,
    Array.from({ length: getDaysInMonth(new Date(selectedYear, selectedMonth - 1, 1)) }, (_, i) => new Date(selectedYear, selectedMonth - 1, i + 1)),
    'd.',
  ), [invoices, selectedMonth, selectedYear]);
  const monat = MONATE[selectedMonth - 1];
  return (
    <Baustein titel={`Tage im ${monat}`} aktion={<Legende reihen={EIN_AUS} />} laden={loading} leer={leer(gruppen) && `Im ${monat} ${selectedYear} gibt es keine Belege.`}>
      <BalkenVerlauf
        gruppen={gruppen} geld={geld} uebrig aktiv={letzterMitWert(gruppen)}
        knopf={<AlleKnopf ziel={`/invoices?fyear=${selectedYear}&fmonth=${selectedMonth}`} text={`Belege im ${monat}`} />}
      />
    </Baustein>
  );
}

export function JahreBaustein() {
  const { loading, gesamtByYear } = useDashboardContext();
  const geld = useGeld();
  const gruppen = gesamtByYear.map((j) => ({ name: String(j.year), kurz: String(j.year), werte: [j.einnahmen, j.ausgaben] }));
  return (
    <Baustein titel="Einnahmen und Ausgaben je Jahr" aktion={<Legende reihen={EIN_AUS} />} laden={loading} leer={gruppen.length === 0 && 'Noch keine Belege.'}>
      <BalkenVerlauf gruppen={gruppen} geld={geld} uebrig aktiv={gruppen.length - 1} />
    </Baustein>
  );
}

const stand = (reihe: number[]) => { let s = 0; return reihe.map((v) => (s += v)); };

export function StandImJahrBaustein() {
  const { loading, yearInvoices, prevYearInvoices, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const bis = begonneneMonate(selectedYear);
  const jetzt = stand(rohMonate(yearInvoices).map((m) => m.gewinn));
  const vorher = stand(rohMonate(prevYearInvoices).map((m) => m.gewinn));
  const mitVorjahr = prevYearInvoices.length > 0;
  const punkte: Punkt[] = MONATE.map((name, i) => ({
    name: `Ende ${name}`, kurz: MONATE_KURZ[i], wert: i < bis ? jetzt[i] : null, vorher: mitVorjahr ? vorher[i] : undefined,
  }));
  return (
    <Baustein
      titel="Übrig übers Jahr"
      info="Einnahmen minus alle Ausgaben seit Januar, Monat für Monat zusammengezählt. Private Belege zählen mit."
      aktion={mitVorjahr ? <Legende reihen={[{ name: String(selectedYear), farbe: 'var(--foreground)' }, { name: String(selectedYear - 1), farbe: FARBE_AUS }]} /> : undefined}
      laden={loading}
      leer={yearInvoices.length === 0 && `In ${selectedYear} gibt es noch keine Belege.`}
    >
      <LinienVerlauf punkte={punkte} geld={geld} wertName={String(selectedYear)} vorherName={mitVorjahr ? String(selectedYear - 1) : undefined} />
    </Baustein>
  );
}

export function StandGesamtBaustein() {
  const { loading, invoices } = useDashboardContext();
  const geld = useGeld();
  const punkte = useMemo<Punkt[]>(() => {
    if (invoices.length === 0) return [];
    // Auch Monate ohne Belege zählen, sonst wäre die Zeitachse gestaucht.
    const jeMonat = new Map<number, number>();
    for (const i of invoices) {
      if (i.type === 'info') continue;
      const k = i.year * 12 + i.month - 1;
      jeMonat.set(k, (jeMonat.get(k) ?? 0) + (i.type === 'einnahme' ? i.brutto : -i.brutto));
    }
    if (jeMonat.size === 0) return [];
    const von = Math.min(...jeMonat.keys());
    const bis = Math.max(...jeMonat.keys());
    let s = 0;
    return Array.from({ length: bis - von + 1 }, (_, i) => {
      const k = von + i;
      s += jeMonat.get(k) ?? 0;
      const jahr = Math.floor(k / 12);
      return { name: `Ende ${MONATE[k % 12]} ${jahr}`, kurz: `${MONATE_KURZ[k % 12]} ${String(jahr).slice(2)}`, wert: s };
    });
  }, [invoices]);
  return (
    <Baustein titel="Übrig über alle Jahre" info="Alle Einnahmen minus alle Ausgaben seit dem ersten Beleg, Monat für Monat zusammengezählt." laden={loading} leer={punkte.length === 0 && 'Noch keine Belege.'}>
      <LinienVerlauf punkte={punkte} geld={geld} />
    </Baustein>
  );
}

const SCHRITT = { quarterly: 91, yearly: 365 } as const;

export function JahresprognoseBaustein() {
  const { loading, invoices, yearInvoices, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const { punkte, ende } = useMemo(() => {
    const heute = new Date();
    const bis = begonneneMonate(selectedYear);
    const ist = rohMonate(yearInvoices).map((m) => m.gewinn);
    const erwartet = Array.from({ length: 12 }, () => 0);
    let restMonat = 0;
    if (selectedYear === heute.getFullYear()) {
      const muster = detectPatterns(invoices).filter((p) => laeuftNoch(p, heute));
      const vz = (t: string) => (t === 'einnahme' ? 1 : -1);
      restMonat = forecastCurrentMonth(muster, selectedYear, bis).reduce((s, f) => s + vz(f.pattern.type) * f.expectedBrutto, 0);
      for (const p of muster) {
        const betrag = vz(p.type) * p.avgBrutto;
        if (p.interval === 'monthly' || p.interval === 'weekly') {
          for (let m = bis; m < 12; m++) erwartet[m] += betrag * (p.interval === 'weekly' ? 4 : 1);
          continue;
        }
        let d = new Date(p.nextExpectedDate);
        while (d.getFullYear() <= selectedYear) {
          if (d.getFullYear() === selectedYear && d.getMonth() >= bis) erwartet[d.getMonth()] += betrag;
          d = new Date(d.getTime() + SCHRITT[p.interval] * TAG);
        }
      }
    }
    let s = 0;
    const reihe: Punkt[] = MONATE.map((name, i) => {
      s += i < bis ? ist[i] : erwartet[i] + (i === bis ? restMonat : 0);
      return { name: `Ende ${name}`, kurz: MONATE_KURZ[i], wert: s, erwartet: i >= bis };
    });
    return { punkte: reihe, ende: bis === 12 ? s + restMonat : s };
  }, [invoices, yearInvoices, selectedYear]);
  return (
    <Baustein
      titel={`Ausblick bis Dezember ${selectedYear}`}
      info="Durchgezogen: was bisher übrig ist. Gestrichelt: wie es weitergeht, wenn nur die regelmäßigen Einnahmen und Ausgaben dazukommen. Einzelne Aufträge kennt die App nicht im Voraus."
      laden={loading}
      leer={yearInvoices.length === 0 && `In ${selectedYear} gibt es noch keine Belege.`}
    >
      <LinienVerlauf punkte={punkte} geld={geld} wertName="Übrig" />
      <div className="px-4 pb-3.5 md:px-5"><SummenZeile name="Voraussichtlich übrig am Jahresende" wert={geld(ende)} /></div>
    </Baustein>
  );
}

export function AbschreibungJahreBaustein() {
  const { loading, afaItems, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const jahre = afaJeJahr(afaItems);
  const aktiv = jahre.findIndex((j) => j.jahr === selectedYear);
  return (
    <Baustein
      titel="Abschreibung je Jahr"
      info="Wie viel deiner bisherigen Anschaffungen in jedem Jahr als Ausgabe zählt, auch in den kommenden."
      laden={loading} leer={jahre.length === 0 && 'Noch keine Anschaffungen.'}
    >
      <BalkenVerlauf
        reihen={[{ name: 'Abschreibung', farbe: FARBE_AUS }]} geld={geld} aktiv={aktiv < 0 ? jahre.length - 1 : aktiv}
        gruppen={jahre.map((j) => ({ name: String(j.jahr), kurz: String(j.jahr), werte: [j.betrag] }))}
      />
    </Baustein>
  );
}
