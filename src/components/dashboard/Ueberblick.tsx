// Die Übersicht: eine feste Seite, die auf einen Blick vier Fragen beantwortet.
//
//   Wie steht das Jahr?          → vier Kennzahlen, jede mit Vergleich
//   Muss ich etwas tun?          → „Zu erledigen", direkt neben dem Verlauf
//   Wie hat es sich entwickelt?  → Balken je Monat
//   Wo wird es eng, wohin geht's → Grenzen, größte Ausgaben, letzte Belege
//
// Regeln, nach denen sie gebaut ist (Stephen Few, Nielsen Norman Group):
// möglichst ein Bildschirm, keine Zahl ohne Bezug, keine Cent-Beträge, Längen
// statt Kreise, Farbe nur mit Bedeutung. Die genauen Beträge stehen auf der
// Steuerseite; gerechnet wird mit denselben Funktionen.

import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, Coins, FileStack, FileText, Plus, Repeat } from 'lucide-react';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useJahresverlauf } from '@/hooks/useJahresverlauf';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useDataIssues } from '@/hooks/useDataIssues';
import { useAppStore } from '@/store';
import { useShellStore } from '@/store/shellStore';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { EmptyState, Meter, Page, Panel, Section } from '@/components/ui/page';
import { PageHeader } from '@/components/layout/PageHeader';
import { CATEGORY_LABELS } from '@/types';
import type { Category } from '@/types';
import { cn } from '@/lib/utils';
import { detectPatterns } from '@/lib/patternDetection';
import { fehlendeBelege, laufendeKosten, steuertermine } from '@/lib/ueberblick';
import { werteFuer } from '@/lib/steuer/jahreswerte';
import { euerBetrag, paragraph13b } from '@/lib/steuer/gewinn';
import { istBetriebsausgabe, istBetriebseinnahme, laeuftUeberAfa } from '@/lib/steuer/kategorien';
import {
  AlleKnopf, BalkenVerlauf, BelegZeile, BlickZeile, EIN_AUS, GrenzZeile, KpiKarte, Legende, Linie, MONATE, MONATE_KURZ, Vergleich, useGeld,
} from './bausteine';

interface Props {
  /** Umschalter „Überblick / Eigene Tafel" – kommt von der Seite */
  ansicht?: React.ReactNode;
}

export function Ueberblick({ ansicht }: Props) {
  const data = useDashboardData();
  const issues = useDataIssues();
  const navigate = useNavigate();
  const steuerregelung = useAppStore((s) => s.steuerregelung);
  const angestellt = useAppStore((s) => s.rechtsform === 'angestellt');
  const draftsCount = useAppStore((s) => s.drafts?.length ?? 0);
  const setDraftsOpen = useShellStore((s) => s.setDraftsOpen);
  const setNewInvoiceOpen = useShellStore((s) => s.setNewInvoiceOpen);
  const { privacyMode, selectedYear, selectedMonth } = data;
  const grundfreibetragManuell = useAppStore((s) => s.grundfreibetragManuell);
  const verheiratet = useAppStore((s) => s.verheiratet);
  const geld = useGeld();

  // ── Einnahmen und Ausgaben je Monat, betrieblich, nach Belegdatum ──
  const monate = useMemo(() => {
    const reihe = Array.from({ length: 12 }, () => ({ ein: 0, aus: 0 }));
    for (const inv of data.yearInvoices) {
      const m = reihe[inv.month - 1];
      if (!m) continue;
      if (angestellt) {
        if (inv.type === 'einnahme') m.ein += inv.brutto;
        else if (inv.type === 'ausgabe') m.aus += inv.brutto;
      } else if (inv.type === 'einnahme' && istBetriebseinnahme(inv.category)) {
        m.ein += euerBetrag(inv, steuerregelung);
      } else if (inv.type === 'ausgabe' && (istBetriebsausgabe(inv.category) || laeuftUeberAfa(inv.category))) {
        m.aus += euerBetrag(inv, steuerregelung);
      }
    }
    return reihe;
  }, [data.yearInvoices, steuerregelung, angestellt]);

  const letzte = useMemo(
    () => [...data.yearInvoices].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)).slice(0, 3),
    [data.yearInvoices],
  );

  // Auch was an keinem Beleg des Jahres hängt (Abschreibung, Kilometer,
  // Gebühren), gehört in die Liste – sonst ergibt sie weniger als „Ausgaben" oben.
  const kategorien = useMemo(() => {
    const e = data.euer;
    const liste = [
      ...e.ausgabenNachKategorie.map((k) => ({
        id: k.category as string,
        name: CATEGORY_LABELS[k.category as Category] ?? k.category,
        betrag: k.steuerlich,
        ziel: `/invoices?fyear=${selectedYear}&cat=${k.category}`,
      })),
      { id: 'afa', name: 'Abschreibung auf Anschaffungen', betrag: e.afaJahresbetrag, ziel: '/steuerbericht' },
      { id: 'km', name: 'Dienstfahrten', betrag: e.kmPauschaleBetrag, ziel: '/fahrtenbuch' },
      { id: 'reise', name: 'Verpflegung auf Reisen', betrag: e.verpflegungsmehraufwand, ziel: '/steuerbericht' },
      { id: 'gebuehr', name: 'Zahlungsgebühren', betrag: e.zahlungsgebuehren, ziel: '/steuerbericht' },
    ].filter((k) => k.betrag > 0).sort((a, b) => b.betrag - a.betrag);
    const top = liste.slice(0, 3);
    return { top, rest: e.betriebsausgaben - top.reduce((s, k) => s + k.betrag, 0), max: top[0]?.betrag ?? 0 };
  }, [data.euer, selectedYear]);

  const { vorjahr, linien } = useJahresverlauf(data);

  const muster = useMemo(() => detectPatterns(data.invoices), [data.invoices]);
  const monatlich = useMemo(() => laufendeKosten(muster, new Date()), [muster]);
  const fehlend = useMemo(() => fehlendeBelege(muster, new Date()), [muster]);
  const termine = useMemo(() => (angestellt ? [] : steuertermine({
    heute: new Date(),
    voranmeldung: (jahr, quartal) => (steuerregelung === 'regelbesteuerung'
      ? data.invoices.some((i) => i.year === jahr && Math.ceil(i.month / 3) === quartal)
      : paragraph13b(data.invoices, jahr).jeQuartal.some((q) => q.quartal === quartal)),
    erklaerung: (jahr) => data.invoices.some((i) => i.year === jahr),
  })), [angestellt, steuerregelung, data.invoices]);

  const einnahmen = angestellt ? data.einnahmen : data.euer.betriebseinnahmen;
  const ausgaben = angestellt ? data.ausgaben : data.euer.betriebsausgaben;
  const gewinn = angestellt ? data.saldo : data.euer.gewinn;
  const leer = !data.loading && data.invoices.length === 0;
  const ku = data.kuStatus;
  const kuAnteil = ku.grenzeVorjahr > 0 ? ku.umsatzLaufend / ku.grenzeVorjahr : 0;
  const freibetrag = grundfreibetragManuell > 0
    ? grundfreibetragManuell * (verheiratet ? 2 : 1)
    : werteFuer(selectedYear).grundfreibetrag * (verheiratet ? 2 : 1);
  const frei = freibetrag - data.ruecklage.zvE;
  const aufgaben: React.ReactNode[] = [];
  if (issues.pendingFx.length > 0) {
    aufgaben.push(<BlickZeile key="fx" icon={<Coins className="text-destructive" />}
      titel={issues.pendingFx.length === 1 ? '1 Beleg umrechnen' : `${issues.pendingFx.length} Belege umrechnen`}
      text="Fremdwährung ohne Kurs, die Summen stimmen noch nicht."
      onClick={issues.convertNow} />);
  }
  for (const t of termine) {
    aufgaben.push(<BlickZeile key={t.titel} icon={<CalendarClock />} titel={t.titel} text={t.text}
      wert={`bis ${format(t.datum, 'd. MMM', { locale: de })}`} onClick={() => navigate('/steuerbericht')} />);
  }
  if (issues.issues.length > 0) {
    aufgaben.push(<BlickZeile key="hinweise" icon={<AlertTriangle className={issues.errors.length > 0 ? 'text-destructive' : 'text-warning'} />}
      titel={issues.issues.length === 1 ? '1 Beleg prüfen' : `${issues.issues.length} Belege prüfen`}
      text={issues.issues[0].title}
      onClick={() => navigate(`/invoices/${issues.issues[0].invoiceId}`)} />);
  }
  if (draftsCount > 0) {
    aufgaben.push(<BlickZeile key="entwuerfe" icon={<FileStack />}
      titel={draftsCount === 1 ? '1 Entwurf fertigstellen' : `${draftsCount} Entwürfe fertigstellen`}
      text="Abgelegte Dateien, die noch kein Beleg sind."
      onClick={() => setDraftsOpen(true)} />);
  }
  if (fehlend.length > 0) {
    const namen = [...new Set(fehlend.map((p) => p.partner))];
    aufgaben.push(<BlickZeile key="fehlend" icon={<Repeat />}
      titel={fehlend.length === 1 ? '1 regelmäßiger Beleg fehlt' : `${fehlend.length} regelmäßige Belege fehlen`}
      text={namen.slice(0, 3).join(', ') + (namen.length > 3 ? ` und ${namen.length - 3} weitere` : '')}
      onClick={() => setNewInvoiceOpen(true)} />);
  }
  // Eine lange Lücke heißt meist: Belege liegen noch irgendwo.
  const juengster = data.invoices.reduce((m, i) => (i.date > m ? i.date : m), '').slice(0, 10);
  const lueckeTage = juengster ? Math.floor((Date.now() - new Date(`${juengster}T00:00:00`).getTime()) / 86_400_000) : 0;
  if (fehlend.length === 0 && lueckeTage > 30) {
    aufgaben.push(<BlickZeile key="luecke" icon={<Repeat />}
      titel="Neue Belege eintragen"
      text={`Der letzte ist vom ${format(new Date(`${juengster}T00:00:00`), 'd. MMMM', { locale: de })}.`}
      onClick={() => setNewInvoiceOpen(true)} />);
  }

  const jahrwahl = (
    <Select value={String(selectedYear)} onValueChange={(v) => data.setSelectedYear(Number(v))}>
      <SelectTrigger className="w-24" aria-label="Jahr" data-tutorial="dashboard-year-select"><SelectValue /></SelectTrigger>
      <SelectContent>
        {data.years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  // Auf dem Handy ist neben dem Titel kein Platz für den Umschalter – er
  // steht dort in einer eigenen Zeile über die ganze Breite.
  const isMobile = useIsMobile();
  const ansichtHandy = isMobile && ansicht ? <div className="[&>*]:w-full">{ansicht}</div> : ansicht;

  if (leer) {
    return (
      <Page>
        <PageHeader title="Übersicht" />
        {ansichtHandy}
        <Panel>
          <EmptyState
            icon={<FileText />}
            title="Noch keine Belege"
            text="Sobald du den ersten Beleg hinzufügst, stehen hier Einnahmen, Ausgaben und Gewinn des Jahres."
            action={<Button onClick={() => setNewInvoiceOpen(true)}><Plus className="h-4 w-4" />Beleg hinzufügen</Button>}
          />
        </Panel>
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        title="Übersicht"
        actions={jahrwahl}
      />
      {ansichtHandy}

      {/* ── Kennzahlen ── */}
      <div data-tutorial="dashboard-kpis">
        {data.loading ? (
          <Skeleton className="h-[152px] w-full rounded-xl" />
        ) : (
          <div className={cn('grid grid-cols-2 gap-3 md:gap-4', angestellt ? 'lg:grid-cols-3' : 'lg:grid-cols-4')}>
            <KpiKarte
              label={angestellt ? 'Übrig' : 'Gewinn'}
              wert={geld(gewinn)}
              negativ={gewinn < 0}
              hinweis={<Vergleich jetzt={gewinn} vorher={vorjahr?.gewinn} zu={String(selectedYear - 1)} geld={geld} mehrIstGut />}
              onClick={angestellt ? undefined : () => navigate('/steuerbericht')}
            >
              <Linie jetzt={linien.linieGewinn} vorher={vorjahr?.linieGewinn} jahr={selectedYear} farbe="var(--foreground)" />
            </KpiKarte>
            <KpiKarte
              label="Einnahmen"
              wert={geld(einnahmen)}
              hinweis={<Vergleich jetzt={einnahmen} vorher={vorjahr?.ein} zu={String(selectedYear - 1)} geld={geld} mehrIstGut />}
              onClick={() => navigate(`/invoices?fyear=${selectedYear}&type=einnahme`)}
            >
              <Linie jetzt={linien.linieEin} vorher={vorjahr?.linieEin} jahr={selectedYear} farbe="var(--chart-2)" />
            </KpiKarte>
            <KpiKarte
              label="Ausgaben"
              wert={geld(ausgaben)}
              hinweis={<Vergleich jetzt={ausgaben} vorher={vorjahr?.aus} zu={String(selectedYear - 1)} geld={geld} />}
              info={!angestellt ? <InfoTooltip text="Was steuerlich als Betriebsausgabe zählt: laufende Kosten, Abschreibungen und Pauschalen. Private Belege und die Krankenkasse sind nicht enthalten." side="top" /> : undefined}
              onClick={() => navigate(`/invoices?fyear=${selectedYear}&type=ausgabe`)}
            >
              <Linie jetzt={linien.linieAus} vorher={vorjahr?.linieAus} jahr={selectedYear} farbe="var(--chart-5)" />
            </KpiKarte>
            {!angestellt && (
              <KpiKarte
                label="Steuer zurücklegen"
                wert={geld(data.ruecklage.ruecklage)}
                hinweis={data.ruecklage.ruecklage > 0
                  ? `${Math.round(data.ruecklage.quote)} % vom Gewinn`
                  : `noch ${geld(Math.max(0, frei))} steuerfrei`}
                info={<InfoTooltip text="Einkommensteuer nach dem Tarif des Jahres auf den bisherigen Gewinn, nach Abzug der Kranken- und Pflegeversicherung. Eine Schätzung – der Bescheid kann abweichen." side="top" />}
                onClick={() => navigate('/steuerbericht')}
              >
                <div className="flex h-full flex-col justify-end gap-2">
                  <Meter value={data.ruecklage.zvE} max={freibetrag} label="Genutzter Grundfreibetrag" />
                  <div className="flex justify-between gap-2 text-xs text-muted-foreground max-md:hidden">
                    <span>Freibetrag genutzt</span>
                    <span data-numeric>{privacyMode ? '••••' : `${Math.min(100, Math.round((data.ruecklage.zvE / freibetrag) * 100))} %`}</span>
                  </div>
                </div>
              </KpiKarte>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {/* ── Verlauf ── */}
        <Section
          title={<span className="flex items-center gap-1">Monatsverlauf{!angestellt && <InfoTooltip text="Zeigt, was im Monat wirklich floss. Anschaffungen zählen hier voll im Kaufmonat, oben bei den Ausgaben nur mit der Abschreibung des Jahres." side="top" />}</span>}
          action={<Legende reihen={EIN_AUS} />}
        >
          <Panel>
            <BalkenVerlauf
              gruppen={monate.map((m, i) => ({ name: MONATE[i], kurz: MONATE_KURZ[i], werte: [m.ein, m.aus] }))}
              geld={geld}
              uebrig
              aktiv={selectedMonth - 1}
              onWaehlen={(i) => data.setSelectedMonth(i + 1)}
              hoehe="h-48 flex-none md:h-[clamp(9rem,calc(100vh-45.5rem),17rem)]"
              knopf={<AlleKnopf ziel={`/invoices?fyear=${selectedYear}&fmonth=${selectedMonth}`} text={`Belege im ${MONATE[selectedMonth - 1]}`} />}
            />
          </Panel>
        </Section>

        {/* ── Zu erledigen: am Handy vor dem Diagramm ── */}
        <Section title="Zu erledigen" className="max-lg:order-first lg:flex lg:flex-col">
          <Panel className="divide-y divide-border lg:flex-1">
            {data.loading ? (
              <div className="p-4"><Skeleton className="h-9 w-full" /></div>
            ) : aufgaben.length > 0 ? aufgaben : (
              <BlickZeile icon={<CheckCircle2 className="text-positive" />} titel="Alles erledigt" text="Keine offenen Belege, Entwürfe oder Fristen." />
            )}
          </Panel>
        </Section>
      </div>

      <div className={cn('grid gap-6', angestellt ? 'lg:grid-cols-1' : 'lg:grid-cols-3')}>
        {/* ── Grenzen ── */}
        {!angestellt && (
          <Section title="Grenzen im Blick">
            <Panel className="divide-y divide-border">
              {steuerregelung === 'kleinunternehmer' ? (
                <GrenzZeile
                  titel="Kleinunternehmer"
                  wert={ku.umsatzLaufend} max={ku.grenzeVorjahr} geld={geld}
                  tone={kuAnteil >= 1 ? 'negative' : kuAnteil >= 0.8 ? 'warning' : 'primary'}
                  text={ku.imGruendungsjahr
                    ? (kuAnteil >= 1
                      ? 'Über der Grenze: Im ersten Jahr gilt ab diesem Umsatz sofort die Regelbesteuerung.'
                      : `Noch ${geld(ku.grenzeVorjahr - ku.umsatzLaufend)} frei. Im ersten Jahr gilt die Grenze sofort.`)
                    : ku.laufendUeberschritten
                      ? `Über ${geld(ku.grenzeLaufend)}: Es gilt sofort die Regelbesteuerung.`
                      : kuAnteil >= 1
                        ? 'Über der Grenze: Ab dem nächsten Jahr gilt die Regelbesteuerung.'
                        : `Noch ${geld(ku.grenzeVorjahr - ku.umsatzLaufend)} Umsatz bis zur Grenze.`}
                />
              ) : (
                <BlickZeile
                  titel={data.euer.zahllast >= 0 ? 'Umsatzsteuer ans Finanzamt' : 'Umsatzsteuer zurück'}
                  text={`Summe für ${selectedYear}, ohne schon Gezahltes.`}
                  wert={geld(Math.abs(data.euer.zahllast))}
                  onClick={() => navigate('/steuerbericht')}
                />
              )}
              {data.topKunde && data.topKunde.anteil >= 50 && (
                <BlickZeile
                  titel="Größter Kunde"
                  text={data.topKunde.partner}
                  wert={privacyMode ? '••••' : `${Math.round(data.topKunde.anteil)} % vom Umsatz`}
                  onClick={() => navigate(`/invoices?fyear=${selectedYear}&type=einnahme`)}
                />
              )}
            </Panel>
          </Section>
        )}

        {/* ── Ausgaben nach Kategorie ── */}
        {!angestellt && (
          <Section
            title="Größte Ausgaben"
            action={<Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => navigate('/steuerbericht')}>Alle<ChevronRight className="h-3.5 w-3.5" /></Button>}
          >
            <Panel className="space-y-3 px-4 py-3.5">
              {kategorien.top.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => navigate(k.ziel)}
                  className="group block w-full text-left"
                >
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate group-hover:underline">{k.name}</span>
                    <span data-numeric className="shrink-0 text-muted-foreground">{geld(k.betrag)}</span>
                  </div>
                  <Meter value={k.betrag} max={kategorien.max} className="mt-1.5" />
                </button>
              ))}
              {kategorien.rest >= 1 && (
                <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
                  <span>Alles Übrige</span>
                  <span data-numeric>{geld(kategorien.rest)}</span>
                </div>
              )}
              {monatlich > 0 && selectedYear === new Date().getFullYear() && (
                <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3 text-sm">
                  <span>Davon fest jeden Monat, etwa</span>
                  <span data-numeric>{geld(monatlich)}</span>
                </div>
              )}
              {kategorien.top.length === 0 && (
                <p className="py-4 text-center text-sm text-muted-foreground">Noch keine Ausgaben in {selectedYear}.</p>
              )}
            </Panel>
          </Section>
        )}

        {/* ── Letzte Belege ── */}
        <Section
          title="Letzte Belege"
          action={<Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => navigate('/invoices')}>Alle<ChevronRight className="h-3.5 w-3.5" /></Button>}
        >
          <Panel className="divide-y divide-border">
            {data.loading
              ? Array.from({ length: 3 }).map((_, i) => <div key={i} className="px-4 py-3"><Skeleton className="h-9 w-full" /></div>)
              : letzte.map((inv) => <BelegZeile key={inv.id} inv={inv} privacyMode={privacyMode} onClick={() => navigate(`/invoices/${inv.id}`)} />)}
            {!data.loading && letzte.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">In {selectedYear} gibt es noch keine Belege.</p>
            )}
          </Panel>
        </Section>
      </div>
    </Page>
  );
}
