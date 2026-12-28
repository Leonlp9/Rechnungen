// Alle Kennzahlen der Eigenen Tafel. Jede nennt neben der Zahl einen Bezug:
// den früheren Zeitraum, einen Anteil oder woraus sie sich zusammensetzt.

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ElementType } from '@/types/dashboard';
import type { Invoice } from '@/types';
import { useAppStore } from '@/store';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { aufgelaufen, begonneneMonate, rohMonate, useJahresverlauf } from '@/hooks/useJahresverlauf';
import { useIsMobile } from '@/hooks/useIsMobile';
import type { AfaItem } from '@/hooks/useDashboardData';
import { detectPatterns, laeuftNoch } from '@/lib/patternDetection';
import { vorjahrBisHeute } from '@/lib/ueberblick';
import { istBetriebsausgabe } from '@/lib/steuer/kategorien';
import { werteFuer } from '@/lib/steuer/jahreswerte';
import { paragraph13b } from '@/lib/steuer/gewinn';
import { useDashboardContext } from './DashboardContext';
import { BetriebsergebnisDialog } from './BetriebsergebnisDialog';
import {
  FARBE_AUS, FARBE_EIN, FARBE_STAND, KpiKarte, Linie, MeterFuss, MiniBalken, MONATE, MONATE_KURZ, Vergleich, ZweiWerte, summen, useGeld,
} from './bausteine';

const info = (text: string) => <InfoTooltip text={text} side="top" />;
const km = (n: number) => `${Math.round(n).toLocaleString('de-DE')} km`;
const prozent = (n: number) => `${Math.round(n).toLocaleString('de-DE')} %`;

type Feld = 'ein' | 'aus' | 'uebrig';
const FARBE: Record<Feld, string> = { ein: FARBE_EIN, aus: FARBE_AUS, uebrig: FARBE_STAND };
const NAME: Record<Feld, string> = { ein: 'Einnahmen', aus: 'Ausgaben', uebrig: 'Übrig' };
const MONATSFELD = { ein: 'einnahmen', aus: 'ausgaben', uebrig: 'gewinn' } as const;
const LINIE = { ein: 'linieEin', aus: 'linieAus', uebrig: 'linieGewinn' } as const;

/** Was an Geld betrieblich floss: Anschaffungen mit dem vollen Kaufpreis. */
const betrieblich = (belege: Invoice[]) => belege.filter((i) => i.type === 'einnahme' || (i.type === 'ausgabe' && istBetriebsausgabe(i.category)));

/** Abschreibung je Jahr über alle Anschaffungen, Sofortabzüge im Kaufjahr. */
export function afaJeJahr(items: AfaItem[]) {
  const jahre = new Map<number, number>();
  const plus = (jahr: number, betrag: number) => jahre.set(jahr, (jahre.get(jahr) ?? 0) + betrag);
  for (const item of items) {
    if (item.proRata) for (const z of item.proRata.jahresplan) plus(z.jahr, z.betrag);
    else plus(item.invoice.year, item.bemessung);
  }
  return [...jahre.entries()].sort((a, b) => a[0] - b[0]).map(([jahr, betrag]) => ({ jahr, betrag }));
}

function JahrKarte({ feld }: { feld: Feld }) {
  const { loading, invoices, yearInvoices, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const navigate = useNavigate();
  const wert = summen(yearInvoices)[feld];
  const frueher = vorjahrBisHeute(invoices, selectedYear, new Date());
  const linie = aufgelaufen(rohMonate(yearInvoices), begonneneMonate(selectedYear))[LINIE[feld]];
  const linieVorher = frueher.length ? aufgelaufen(rohMonate(invoices.filter((i) => i.year === selectedYear - 1)), 12)[LINIE[feld]] : undefined;
  const typ = feld === 'uebrig' ? '' : `&type=${feld === 'ein' ? 'einnahme' : 'ausgabe'}`;
  return (
    <KpiKarte
      laden={loading}
      label={`${NAME[feld]} ${selectedYear}`}
      wert={geld(wert)}
      negativ={wert < 0}
      info={info(feld === 'ein'
        ? 'Alle Einnahmen des Jahres, so wie sie auf den Belegen stehen.'
        : feld === 'aus'
          ? 'Alle Ausgaben des Jahres, auch private Belege, Krankenkasse und Anschaffungen mit dem vollen Kaufpreis.'
          : 'Einnahmen minus alle Ausgaben, auch die privaten. Das ist nicht der Gewinn für die Steuer.')}
      hinweis={<Vergleich jetzt={wert} vorher={frueher.length ? summen(frueher)[feld] : undefined} zu={String(selectedYear - 1)} geld={geld} mehrIstGut={feld !== 'aus'} />}
      onClick={() => navigate(`/invoices?fyear=${selectedYear}${typ}`)}
    >
      <Linie jetzt={linie} vorher={linieVorher} jahr={selectedYear} farbe={FARBE[feld]} />
    </KpiKarte>
  );
}

function MonatKarte({ feld }: { feld: Feld }) {
  const schmal = useIsMobile();
  const { loading, invoices, yearInvoices, selectedYear, selectedMonth } = useDashboardContext();
  const geld = useGeld();
  const navigate = useNavigate();
  const heute = new Date();
  const laeuft = selectedYear === heute.getFullYear() && selectedMonth === heute.getMonth() + 1;
  const vorMonat = selectedMonth === 1 ? 12 : selectedMonth - 1;
  const vorJahr = selectedMonth === 1 ? selectedYear - 1 : selectedYear;
  // Ein angefangener Monat wird nur mit denselben Tagen davor verglichen.
  const frueher = invoices.filter((i) => i.year === vorJahr && i.month === vorMonat && (!laeuft || Number(i.date.slice(8, 10)) <= heute.getDate()));
  const wert = summen(yearInvoices.filter((i) => i.month === selectedMonth))[feld];
  const typ = feld === 'uebrig' ? '' : `&type=${feld === 'ein' ? 'einnahme' : 'ausgabe'}`;
  return (
    <KpiKarte
      laden={loading}
      label={`${NAME[feld]} im ${(schmal ? MONATE_KURZ : MONATE)[selectedMonth - 1]}`}
      wert={geld(wert)}
      negativ={wert < 0}
      hinweis={
        <Vergleich
          jetzt={wert} vorher={summen(frueher)[feld]} zu={`im ${MONATE[vorMonat - 1]}`} geld={geld} mehrIstGut={feld !== 'aus'}
          genau={laeuft ? `${MONATE[vorMonat - 1]} bis zum ${heute.getDate()}.` : `Ganzer ${MONATE[vorMonat - 1]}`}
        />
      }
      onClick={() => navigate(`/invoices?fyear=${selectedYear}&fmonth=${selectedMonth}${typ}`)}
    >
      <MiniBalken werte={rohMonate(yearInvoices).map((m) => m[MONATSFELD[feld]])} aktiv={selectedMonth - 1} farbe={FARBE[feld]} titel={`${NAME[feld]} je Monat ${selectedYear}`} />
    </KpiKarte>
  );
}

function DurchschnittKarte({ feld }: { feld: 'ein' | 'aus' }) {
  const { loading, invoices, yearInvoices, selectedYear } = useDashboardContext();
  const geld = useGeld();
  // Im laufenden Jahr nur durch die begonnenen Monate teilen, nicht durch 12.
  const n = begonneneMonate(selectedYear);
  const wert = summen(yearInvoices)[feld] / n;
  const frueher = vorjahrBisHeute(invoices, selectedYear, new Date());
  return (
    <KpiKarte
      laden={loading}
      label={`${NAME[feld]} je Monat`}
      wert={geld(wert)}
      info={info(`Durchschnitt aus ${n} ${n === 1 ? 'Monat' : 'Monaten'} in ${selectedYear}.`)}
      hinweis={<Vergleich jetzt={wert} vorher={frueher.length ? summen(frueher)[feld] / n : undefined} zu={String(selectedYear - 1)} geld={geld} mehrIstGut={feld === 'ein'} />}
    >
      <MiniBalken werte={rohMonate(yearInvoices).slice(0, n).map((m) => m[MONATSFELD[feld]])} farbe={FARBE[feld]} titel={`${NAME[feld]} je Monat ${selectedYear}`} />
    </KpiKarte>
  );
}

function GeldGewinnKarte() {
  const { loading, invoices, yearInvoices, selectedYear, betriebsergebnis } = useDashboardContext();
  const geld = useGeld();
  const [offen, setOffen] = useState(false);
  const frueher = vorjahrBisHeute(invoices, selectedYear, new Date());
  return (
    <>
      <KpiKarte
        laden={loading}
        label="Betrieblich übrig"
        wert={geld(betriebsergebnis)}
        negativ={betriebsergebnis < 0}
        info={info('Einnahmen minus Betriebsausgaben, Anschaffungen mit dem vollen Kaufpreis. Privates und die Krankenkasse sind nicht abgezogen. Klicken zeigt die Rechnung.')}
        hinweis={<Vergleich jetzt={betriebsergebnis} vorher={frueher.length ? summen(betrieblich(frueher)).uebrig : undefined} zu={String(selectedYear - 1)} geld={geld} mehrIstGut />}
        onClick={() => setOffen(true)}
      >
        <Linie
          jetzt={aufgelaufen(rohMonate(betrieblich(yearInvoices)), begonneneMonate(selectedYear)).linieGewinn}
          vorher={frueher.length ? aufgelaufen(rohMonate(betrieblich(invoices.filter((i) => i.year === selectedYear - 1))), 12).linieGewinn : undefined}
          jahr={selectedYear} farbe={FARBE_STAND}
        />
      </KpiKarte>
      <BetriebsergebnisDialog open={offen} onOpenChange={setOffen} variant="cash" />
    </>
  );
}

function GewinnKarte() {
  const ctx = useDashboardContext();
  const { vorjahr, linien } = useJahresverlauf(ctx);
  const geld = useGeld();
  const [offen, setOffen] = useState(false);
  const wert = ctx.betriebsergebnisNachAfa;
  return (
    <>
      <KpiKarte
        laden={ctx.loading}
        label="Gewinn"
        wert={geld(wert)}
        negativ={wert < 0}
        info={info('Der Gewinn für die Steuer. Anschaffungen zählen nur mit der Abschreibung des Jahres. Klicken zeigt die Rechnung.')}
        hinweis={<Vergleich jetzt={wert} vorher={vorjahr?.gewinn} zu={String(ctx.selectedYear - 1)} geld={geld} mehrIstGut />}
        onClick={() => setOffen(true)}
      >
        <Linie jetzt={linien.linieGewinn} vorher={vorjahr?.linieGewinn} jahr={ctx.selectedYear} farbe={FARBE_STAND} />
      </KpiKarte>
      <BetriebsergebnisDialog open={offen} onOpenChange={setOffen} variant="afa" />
    </>
  );
}

function BelegeKarte() {
  const { loading, invoices, recentCount } = useDashboardContext();
  const navigate = useNavigate();
  const { davor, monate } = useMemo(() => {
    const heute = new Date();
    const vor = (tage: number) => new Date(heute.getTime() - tage * 86_400_000);
    const index = heute.getFullYear() * 12 + heute.getMonth();
    const reihe = Array.from({ length: 12 }, () => 0);
    for (const i of invoices) {
      const k = 11 - (index - (i.year * 12 + i.month - 1));
      if (k >= 0 && k < 12) reihe[k] += 1;
    }
    return { davor: invoices.filter((i) => { const d = new Date(i.date); return d >= vor(60) && d < vor(30); }).length, monate: reihe };
  }, [invoices]);
  const diff = recentCount - davor;
  return (
    <KpiKarte
      laden={loading}
      label="Belege in 30 Tagen"
      wert={recentCount.toLocaleString('de-DE')}
      hinweis={diff === 0 ? 'so viele wie in den 30 Tagen davor' : `${Math.abs(diff)} ${diff > 0 ? 'mehr' : 'weniger'} als in den 30 Tagen davor`}
      onClick={() => navigate('/invoices')}
    >
      <MiniBalken werte={monate} farbe={FARBE_AUS} titel="Belege je Monat, letzte zwölf Monate" />
    </KpiKarte>
  );
}

function MonatsendeKarte() {
  const { loading, monatSaldo, monatSaldoMitPrognose, forecastEin, forecastAus, selectedMonth } = useDashboardContext();
  const geld = useGeld();
  const offen = forecastEin > 0 || forecastAus > 0;
  return (
    <KpiKarte
      laden={loading}
      label={`Ende ${MONATE[selectedMonth - 1]} übrig`}
      wert={geld(monatSaldoMitPrognose)}
      negativ={monatSaldoMitPrognose < 0}
      info={info('Was im Monat bisher übrig ist, dazu regelmäßige Einnahmen und Ausgaben, die noch erwartet werden.')}
      hinweis={offen ? `bisher ${geld(monatSaldo)}` : 'Es wird nichts mehr erwartet'}
    >
      <ZweiWerte zeilen={[['Einnahmen erwartet', geld(forecastEin)], ['Ausgaben erwartet', geld(forecastAus)]]} />
    </KpiKarte>
  );
}

function UmsatzsteuerKarte() {
  const { loading, euer, invoices, selectedYear } = useDashboardContext();
  const klein = useAppStore((s) => s.steuerregelung === 'kleinunternehmer');
  const geld = useGeld();
  const navigate = useNavigate();
  if (klein) {
    // § 19 befreit nur von der Steuer auf eigene Umsätze. Für Leistungen aus
    // dem Ausland schuldet sie auch ein Kleinunternehmer.
    const ausland = paragraph13b(invoices, selectedYear);
    return (
      <KpiKarte
        laden={loading}
        label={`Umsatzsteuer ${selectedYear}`}
        wert={geld(ausland.steuer)}
        info={info('Als Kleinunternehmer fällt auf deine Rechnungen keine Umsatzsteuer an. Für Leistungen aus dem Ausland ohne deutsche Umsatzsteuer schuldest du sie trotzdem selbst (§ 13b UStG).')}
        hinweis={ausland.steuer > 0 ? 'für Leistungen aus dem Ausland' : 'als Kleinunternehmer keine'}
        onClick={() => navigate('/steuerbericht')}
      >
        <ZweiWerte zeilen={[['Auf eigene Rechnungen', geld(0)], ['Aus dem Ausland bezogen', geld(ausland.bemessung)]]} />
      </KpiKarte>
    );
  }
  return (
    <KpiKarte
      laden={loading}
      label={`Umsatzsteuer ${selectedYear}`}
      wert={geld(Math.abs(euer.zahllast))}
      info={info('Umsatzsteuer aus deinen Rechnungen minus Vorsteuer aus deinen Einkäufen. Schon Gezahltes ist nicht abgezogen.')}
      hinweis={euer.zahllast >= 0 ? 'ans Finanzamt' : 'bekommst du zurück'}
      onClick={() => navigate('/steuerbericht')}
    >
      <ZweiWerte zeilen={[['Von Kunden erhalten', geld(euer.umsatzsteuer)], ['Vorsteuer', geld(euer.vorsteuer)]]} />
    </KpiKarte>
  );
}

function RuecklageKarte() {
  const { loading, ruecklage, selectedYear, privacyMode } = useDashboardContext();
  const manuell = useAppStore((s) => s.grundfreibetragManuell);
  const verheiratet = useAppStore((s) => s.verheiratet);
  const geld = useGeld();
  const navigate = useNavigate();
  const freibetrag = (manuell > 0 ? manuell : werteFuer(selectedYear).grundfreibetrag) * (verheiratet ? 2 : 1);
  return (
    <KpiKarte
      laden={loading}
      label="Steuer zurücklegen"
      wert={geld(ruecklage.ruecklage)}
      info={info('Einkommensteuer nach dem Tarif des Jahres auf den bisherigen Gewinn, nach Abzug der Kranken- und Pflegeversicherung. Andere Einkünfte kennt die App nicht. Eine Schätzung, der Bescheid kann abweichen.')}
      hinweis={ruecklage.ruecklage > 0 ? `${Math.round(ruecklage.quote)} % vom Gewinn` : `noch ${geld(Math.max(0, freibetrag - ruecklage.zvE))} steuerfrei`}
      onClick={() => navigate('/steuerbericht')}
    >
      <MeterFuss value={ruecklage.zvE} max={freibetrag} links="Freibetrag genutzt" rechts={privacyMode ? '••••' : prozent(Math.min(100, Math.max(0, (ruecklage.zvE / freibetrag) * 100)))} />
    </KpiKarte>
  );
}

function MargeKarte({ gesamt }: { gesamt?: boolean }) {
  const { loading, invoices, einnahmen, betriebsergebnis, gesamtMarge, gesamtByYear, selectedYear } = useDashboardContext();
  const wert = gesamt ? gesamtMarge : einnahmen > 0 ? (betriebsergebnis / einnahmen) * 100 : 0;
  const frueher = summen(betrieblich(vorjahrBisHeute(invoices, selectedYear, new Date())));
  return (
    <KpiKarte
      laden={loading}
      label={gesamt ? 'Bleibt übrig, alle Jahre' : 'Bleibt übrig'}
      wert={prozent(wert)}
      negativ={wert < 0}
      info={info(gesamt
        ? 'Welcher Teil der Einnahmen nach allen Ausgaben übrig blieb, auch nach den privaten.'
        : 'Welcher Teil der Einnahmen nach den Betriebsausgaben übrig bleibt. Anschaffungen zählen mit dem vollen Kaufpreis.')}
      hinweis={gesamt
        ? `der Einnahmen aus ${gesamtByYear.length} ${gesamtByYear.length === 1 ? 'Jahr' : 'Jahren'}`
        : frueher.ein > 0 ? `${selectedYear - 1} waren es ${prozent((frueher.uebrig / frueher.ein) * 100)}` : 'der Einnahmen'}
    >
      <MeterFuss value={wert} max={100} links="Anteil an den Einnahmen" />
    </KpiKarte>
  );
}

function GesamtKarte({ feld, schnitt }: { feld: Feld; schnitt?: boolean }) {
  const { loading, gesamtByYear, invoices } = useDashboardContext();
  const geld = useGeld();
  const n = gesamtByYear.length;
  const wert = summen(invoices)[feld] / (schnitt ? Math.max(1, n) : 1);
  const werte = gesamtByYear.map((j) => (feld === 'ein' ? j.einnahmen : feld === 'aus' ? j.ausgaben : j.einnahmen - j.ausgaben));
  return (
    <KpiKarte
      laden={loading}
      label={schnitt ? `${NAME[feld]} je Jahr` : `${NAME[feld]}, alle Jahre`}
      wert={geld(wert)}
      negativ={wert < 0}
      hinweis={n === 0 ? 'Noch keine Belege' : schnitt ? `Durchschnitt aus ${n} ${n === 1 ? 'Jahr' : 'Jahren'}` : `seit ${gesamtByYear[0].year}`}
    >
      <MiniBalken werte={werte} farbe={FARBE[feld]} titel={`${NAME[feld]} je Jahr`} />
    </KpiKarte>
  );
}

function BelegeGesamtKarte() {
  const { loading, gesamtBelege, gesamtByYear, invoices } = useDashboardContext();
  const navigate = useNavigate();
  return (
    <KpiKarte
      laden={loading} label="Belege, alle Jahre" wert={gesamtBelege.toLocaleString('de-DE')}
      hinweis={gesamtByYear.length ? `seit ${gesamtByYear[0].year}` : 'Noch keine Belege'}
      onClick={() => navigate('/invoices?fyear=all')}
    >
      <MiniBalken werte={gesamtByYear.map((j) => invoices.filter((i) => i.year === j.year).length)} farbe={FARBE_AUS} titel="Belege je Jahr" />
    </KpiKarte>
  );
}

function BestesJahrKarte() {
  const { loading, gesamtBestesJahr, gesamtByYear } = useDashboardContext();
  const geld = useGeld();
  return (
    <KpiKarte
      laden={loading} label="Bestes Jahr" wert={gesamtBestesJahr ? String(gesamtBestesJahr.year) : '–'}
      hinweis={gesamtBestesJahr ? `${geld(gesamtBestesJahr.einnahmen)} Einnahmen` : 'Noch keine Belege'}
    >
      <MiniBalken werte={gesamtByYear.map((j) => j.einnahmen)} aktiv={gesamtByYear.findIndex((j) => j.year === gesamtBestesJahr?.year)} farbe={FARBE_EIN} titel="Einnahmen je Jahr" />
    </KpiKarte>
  );
}

function AbschreibungKarte() {
  const { loading, afaJahresAbschreibung, afaItems, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const jahre = afaJeJahr(afaItems);
  const n = afaItems.filter((i) => i.jahresAfa > 0).length;
  return (
    <KpiKarte
      laden={loading} label={`Abschreibung ${selectedYear}`} wert={geld(afaJahresAbschreibung)}
      info={info('So viel deiner Anschaffungen zählt in diesem Jahr als Betriebsausgabe.')}
      hinweis={n === 0 ? 'keine Anschaffungen' : `aus ${n} ${n === 1 ? 'Anschaffung' : 'Anschaffungen'}`}
    >
      <MiniBalken werte={jahre.map((j) => j.betrag)} aktiv={jahre.findIndex((j) => j.jahr === selectedYear)} farbe={FARBE_AUS} titel="Abschreibung je Jahr" />
    </KpiKarte>
  );
}

function RestwertKarte() {
  const { loading, stilleReserven, afaItems, selectedYear, privacyMode } = useDashboardContext();
  const geld = useGeld();
  const gekauft = afaItems.filter((i) => i.nutzungsdauer > 1 && i.proRata).reduce((s, i) => s + i.bemessung, 0);
  return (
    <KpiKarte
      laden={loading} label="Restwert der Anschaffungen" wert={geld(stilleReserven)}
      info={info(`Was Ende ${selectedYear} noch nicht abgeschrieben ist und in den nächsten Jahren als Ausgabe zählt. Der Verkaufswert kann anders sein.`)}
      hinweis={`von ${geld(gekauft)} Kaufpreis`}
    >
      <MeterFuss value={stilleReserven} max={gekauft} links="noch nicht abgeschrieben" rechts={privacyMode ? '••••' : prozent(gekauft > 0 ? (stilleReserven / gekauft) * 100 : 0)} />
    </KpiKarte>
  );
}

function GroessterKundeKarte() {
  const { loading, topKunde, privacyMode, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const navigate = useNavigate();
  const viel = !!topKunde && topKunde.anteil >= 50;
  return (
    <KpiKarte
      laden={loading} label="Größter Kunde" wert={!topKunde ? '–' : privacyMode ? '••••' : prozent(topKunde.anteil)}
      info={info('Anteil des größten Kunden an allen Einnahmen. Kommt mehr als die Hälfte von einem Kunden, trifft dich sein Weggang stark.')}
      hinweis={topKunde ? topKunde.partner : `Noch keine Einnahmen in ${selectedYear}`}
      onClick={() => navigate(`/invoices?fyear=${selectedYear}&type=einnahme`)}
    >
      <MeterFuss value={topKunde?.anteil ?? 0} max={100} tone={viel ? 'warning' : 'primary'} links={viel ? 'mehr als die Hälfte' : 'Anteil an den Einnahmen'} rechts={topKunde ? geld(topKunde.betrag) : undefined} />
    </KpiKarte>
  );
}

function FesteKostenKarte() {
  const { loading, mrc, invoices } = useDashboardContext();
  const geld = useGeld();
  const anzahl = useMemo(() => {
    const heute = new Date();
    return detectPatterns(invoices).filter((p) => p.type === 'ausgabe' && p.interval === 'monthly' && laeuftNoch(p, heute)).length;
  }, [invoices]);
  return (
    <KpiKarte
      laden={loading} label="Feste Kosten im Monat" wert={geld(mrc)}
      info={info('Ausgaben, die jeden Monat wiederkommen. Erkannt ab zwei ähnlichen Belegen vom selben Anbieter. Beendete zählen nicht mit.')}
      hinweis={anzahl === 0 ? 'Keine laufenden erkannt' : `aus ${anzahl} laufenden Zahlungen`}
    >
      <ZweiWerte zeilen={[['Aufs Jahr gerechnet', geld(mrc * 12)]]} />
    </KpiKarte>
  );
}

function FahrtKarte({ art, zeitraum }: { art: 'km' | 'geld'; zeitraum: 'jahr' | 'monat' }) {
  const ctx = useDashboardContext();
  const satz = useAppStore((s) => s.kmPauschale);
  const betriebsfahrzeug = useAppStore((s) => s.fahrzeugImBetriebsvermoegen);
  const geld = useGeld();
  const navigate = useNavigate();
  const monat = zeitraum === 'monat';
  const dienst = monat ? ctx.fahrtKmDienstMonat : ctx.fahrtKmDienst;
  const gesamt = monat ? ctx.fahrtKmGesamtMonat : ctx.fahrtKmGesamt;
  const wann = monat ? `im ${MONATE[ctx.selectedMonth - 1]}` : String(ctx.selectedYear);
  const jeMonat = Array.from({ length: 12 }, (_, i) => ctx.fahrtFahrten
    .filter((f) => f.art === 'dienst' && Number(f.datum.slice(5, 7)) === i + 1)
    .reduce((s, f) => s + f.km, 0));
  const bild = <MiniBalken werte={jeMonat} aktiv={monat ? ctx.selectedMonth - 1 : undefined} farbe={FARBE_AUS} titel="Dienstkilometer je Monat" />;
  return art === 'km' ? (
    <KpiKarte laden={ctx.loading} label={`Dienstfahrten ${wann}`} wert={km(dienst)} hinweis={`von ${km(gesamt)} insgesamt`} onClick={() => navigate('/fahrtenbuch')}>{bild}</KpiKarte>
  ) : (
    <KpiKarte
      laden={ctx.loading} label={`Pauschale ${wann}`} wert={geld(monat ? ctx.fahrtAbsetzbarMonat : ctx.fahrtAbsetzbar)}
      info={info('Zählt als Betriebsausgabe. Gehört das Fahrzeug zum Betrieb, zählen stattdessen die echten Kosten.')}
      hinweis={betriebsfahrzeug ? 'entfällt, Fahrzeug gehört zum Betrieb' : `${km(dienst)} zu je ${satz.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`}
      onClick={() => navigate('/fahrtenbuch')}
    >{bild}</KpiKarte>
  );
}

const KARTEN: Partial<Record<ElementType, () => React.ReactElement>> = {
  'kpi-einnahmen-ytd': () => <JahrKarte feld="ein" />,
  'kpi-ausgaben-ytd': () => <JahrKarte feld="aus" />,
  'kpi-saldo-ytd': () => <JahrKarte feld="uebrig" />,
  'kpi-einnahmen-monat': () => <MonatKarte feld="ein" />,
  'kpi-ausgaben-monat': () => <MonatKarte feld="aus" />,
  'kpi-saldo-monat': () => <MonatKarte feld="uebrig" />,
  'kpi-avg-einnahmen-monat': () => <DurchschnittKarte feld="ein" />,
  'kpi-avg-ausgaben-monat': () => <DurchschnittKarte feld="aus" />,
  'kpi-betriebsergebnis': () => <GeldGewinnKarte />,
  'kpi-betriebsergebnis-afa': () => <GewinnKarte />,
  'kpi-belege-30d': () => <BelegeKarte />,
  'kpi-saldo-prognose': () => <MonatsendeKarte />,
  'kpi-ust-jahr': () => <UmsatzsteuerKarte />,
  'kpi-steuerruecklage': () => <RuecklageKarte />,
  'kpi-marge': () => <MargeKarte />,
  'kpi-gesamt-marge': () => <MargeKarte gesamt />,
  'kpi-gesamt-einnahmen': () => <GesamtKarte feld="ein" />,
  'kpi-gesamt-ausgaben': () => <GesamtKarte feld="aus" />,
  'kpi-gesamt-saldo': () => <GesamtKarte feld="uebrig" />,
  'kpi-gesamt-avg-yearly-einnahmen': () => <GesamtKarte feld="ein" schnitt />,
  'kpi-gesamt-avg-yearly-ausgaben': () => <GesamtKarte feld="aus" schnitt />,
  'kpi-gesamt-belege': () => <BelegeGesamtKarte />,
  'kpi-gesamt-bestes-jahr': () => <BestesJahrKarte />,
  'kpi-afa-jahres': () => <AbschreibungKarte />,
  'kpi-stille-reserven': () => <RestwertKarte />,
  'kpi-kundenkonzentration': () => <GroessterKundeKarte />,
  'kpi-mrc': () => <FesteKostenKarte />,
  'kpi-fahrt-km': () => <FahrtKarte art="km" zeitraum="jahr" />,
  'kpi-fahrt-absetzbar': () => <FahrtKarte art="geld" zeitraum="jahr" />,
  'kpi-fahrt-km-monat': () => <FahrtKarte art="km" zeitraum="monat" />,
  'kpi-fahrt-absetzbar-monat': () => <FahrtKarte art="geld" zeitraum="monat" />,
};

export function kennzahl(type: ElementType): React.ReactElement | null {
  return KARTEN[type]?.() ?? null;
}
