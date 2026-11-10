// Die Übersicht: eine feste Seite, die vier Fragen beantwortet.
//
//   Wie steht das Jahr?            → Kennzahlen (Einnahmen, Ausgaben, Gewinn, Rücklage)
//   Wie hat es sich entwickelt?    → Balken je Monat
//   Muss ich etwas tun?            → „Im Blick" (Hinweise, Entwürfe, Umsatzgrenze)
//   Was war zuletzt, wohin geht's? → letzte Belege, Ausgaben nach Kategorie
//
// Vorher war die Startseite eine frei belegbare Tafel mit acht Reitern und 47
// Bausteinen. Wer sie nie eingerichtet hat, sah vier Kacheln, ein Diagramm der
// letzten 28 Tage und eine Tabelle – und dieselbe Zahl hieß je nach Kachel
// anders als im Steuerbericht. Die Tafel gibt es weiter („Eigene Tafel"); diese
// Seite ist der Normalfall und rechnet mit denselben Werten wie die Steuerseite.

import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ChevronRight, FileStack, FileText, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useDataIssues } from '@/hooks/useDataIssues';
import { useAppStore } from '@/store';
import { useShellStore } from '@/store/shellStore';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { EmptyState, Meter, Page, Panel, Section, Stat, StatStrip } from '@/components/ui/page';
import { PageHeader } from '@/components/layout/PageHeader';
import { CATEGORY_LABELS } from '@/types';
import type { Category, Invoice } from '@/types';
import { cn, fmtCurrency } from '@/lib/utils';
import { euerBetrag } from '@/lib/steuer/gewinn';
import { istBetriebsausgabe, istBetriebseinnahme, laeuftUeberAfa } from '@/lib/steuer/kategorien';

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONATE_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** 12.345 → „12 T€", 800 → „800 €" – für die Achse des Diagramms. */
function achsenwert(n: number): string {
  if (n >= 10_000) return `${Math.round(n / 1000)} T€`;
  if (n >= 1000) return `${(n / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} T€`;
  return `${Math.round(n)} €`;
}

/** Rundet die Obergrenze der Achse auf eine glatte Zahl. */
function glatteObergrenze(max: number): number {
  if (max <= 0) return 100;
  const stufe = Math.pow(10, Math.floor(Math.log10(max)));
  for (const f of [1, 2, 2.5, 5, 10]) if (max <= f * stufe) return f * stufe;
  return 10 * stufe;
}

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
  const geld = (n: number) => fmtCurrency(n, privacyMode);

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

  const obergrenze = glatteObergrenze(Math.max(...monate.map((m) => Math.max(m.ein, m.aus))));
  const gewaehlt = monate[selectedMonth - 1] ?? { ein: 0, aus: 0 };

  const letzte = useMemo(
    () => [...data.yearInvoices].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)).slice(0, 6),
    [data.yearInvoices],
  );

  const kategorien = useMemo(() => {
    const liste = data.euer.ausgabenNachKategorie
      .filter((k) => k.steuerlich > 0)
      .sort((a, b) => b.steuerlich - a.steuerlich);
    const top = liste.slice(0, 6);
    const rest = liste.slice(6).reduce((s, k) => s + k.steuerlich, 0);
    return { top, rest, max: top[0]?.steuerlich ?? 0 };
  }, [data.euer.ausgabenNachKategorie]);

  const einnahmen = angestellt ? data.einnahmen : data.euer.betriebseinnahmen;
  const ausgaben = angestellt ? data.ausgaben : data.euer.betriebsausgaben;
  const gewinn = angestellt ? data.saldo : data.euer.gewinn;
  const leer = !data.loading && data.invoices.length === 0;
  const ku = data.kuStatus;
  const kuAnteil = ku.grenzeVorjahr > 0 ? ku.umsatzLaufend / ku.grenzeVorjahr : 0;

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
  const ansichtHandy = ansicht ? <div className="md:hidden [&>*]:w-full">{ansicht}</div> : null;

  if (leer) {
    return (
      <Page>
        <PageHeader title="Übersicht" actions={<span className="hidden md:contents">{ansicht}</span>} />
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
        actions={<><span className="hidden md:contents">{ansicht}</span>{jahrwahl}</>}
      />
      {ansichtHandy}

      {/* ── Kennzahlen ── */}
      <div data-tutorial="dashboard-kpis">
        {data.loading ? (
          <Skeleton className="h-[92px] w-full rounded-xl" />
        ) : (
          <StatStrip>
            <Stat
              label="Einnahmen"
              value={geld(einnahmen)}
              tone="positive"
              hint={`${MONATE[selectedMonth - 1]}: ${geld(gewaehlt.ein)}`}
              onClick={() => navigate(`/invoices?fyear=${selectedYear}&type=einnahme`)}
            />
            <Stat
              label="Ausgaben"
              value={geld(ausgaben)}
              hint={`${MONATE[selectedMonth - 1]}: ${geld(gewaehlt.aus)}`}
              info={!angestellt ? <InfoTooltip text="Was steuerlich als Betriebsausgabe zählt: laufende Kosten, Abschreibungen und Pauschalen. Private Belege und die Krankenkasse sind nicht enthalten." side="top" /> : undefined}
              onClick={() => navigate(`/invoices?fyear=${selectedYear}&type=ausgabe`)}
            />
            <Stat
              label={angestellt ? 'Übrig' : 'Gewinn'}
              value={geld(gewinn)}
              tone={gewinn < 0 ? 'negative' : undefined}
              hint={angestellt ? 'Einnahmen minus Ausgaben' : 'wie in der Steuererklärung'}
              onClick={angestellt ? undefined : () => navigate('/steuerbericht')}
            />
            {!angestellt && (
              <Stat
                label="Für die Steuer zurücklegen"
                value={geld(data.ruecklage.ruecklage)}
                hint={
                  data.ruecklage.ruecklage <= 0
                    ? 'bisher unter dem Grundfreibetrag'
                    : `etwa ${Math.round(data.ruecklage.quote * 100)} % vom Gewinn`
                }
                info={<InfoTooltip text="Einkommensteuer nach dem Tarif des Jahres auf den bisherigen Gewinn, nach Abzug der Kranken- und Pflegeversicherung. Eine Schätzung – der Bescheid kann abweichen." side="top" />}
                onClick={() => navigate('/steuerbericht')}
              />
            )}
          </StatStrip>
        )}
      </div>

      <div className="grid gap-6 md:gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* ── Verlauf ── */}
        <Section
          title={`Verlauf ${selectedYear}`}
          action={
            <div className="flex items-center gap-4 text-[13px] text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--chart-2)]" />Einnahmen</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--chart-5)]" />Ausgaben</span>
            </div>
          }
        >
          <Panel className="px-3 pt-5 pb-3 md:px-5">
            <div className="relative h-52 md:h-60">
              {/* Hilfslinien mit Beschriftung */}
              {[1, 0.5, 0].map((t) => (
                <div
                  key={t}
                  className="pointer-events-none absolute inset-x-0 flex items-center gap-2"
                  style={{ top: `calc(${(1 - t) * 100}% * 0.86)` }}
                >
                  <span className="w-11 shrink-0 -translate-y-1/2 text-right text-xs text-muted-foreground" data-numeric>
                    {privacyMode ? '' : achsenwert(obergrenze * t)}
                  </span>
                  <span className="h-px flex-1 bg-border" />
                </div>
              ))}
              {/* Balken */}
              <div className="absolute inset-y-0 right-0 left-[3.25rem] flex">
                {monate.map((m, i) => {
                  const aktiv = i + 1 === selectedMonth;
                  const hoehe = (wert: number) => `${Math.max(wert > 0 ? 1.5 : 0, (wert / obergrenze) * 100)}%`;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => data.setSelectedMonth(i + 1)}
                      aria-pressed={aktiv}
                      aria-label={`${MONATE[i]}: Einnahmen ${geld(m.ein)}, Ausgaben ${geld(m.aus)}`}
                      title={privacyMode ? MONATE[i] : `${MONATE[i]} · Einnahmen ${geld(m.ein)} · Ausgaben ${geld(m.aus)}`}
                      className={cn('group flex min-w-0 flex-1 flex-col rounded-md transition-colors', aktiv ? 'bg-muted' : 'hover:bg-muted/60')}
                    >
                      <span className="flex h-[86%] w-full items-end justify-center gap-[3px] px-[12%]">
                        <span className="w-1/2 max-w-4 rounded-t-[3px] bg-[var(--chart-2)]" style={{ height: hoehe(m.ein) }} />
                        <span className="w-1/2 max-w-4 rounded-t-[3px] bg-[var(--chart-5)]" style={{ height: hoehe(m.aus) }} />
                      </span>
                      <span className={cn('flex h-[14%] items-center justify-center text-xs', aktiv ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                        {MONATE_KURZ[i]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="mt-3 border-t border-border pt-3 text-[13px] text-muted-foreground">
              <span className="font-medium text-foreground">{MONATE[selectedMonth - 1]}</span>
              {' · '}Einnahmen <span data-numeric className="text-foreground">{geld(gewaehlt.ein)}</span>
              {' · '}Ausgaben <span data-numeric className="text-foreground">{geld(gewaehlt.aus)}</span>
              <span className="hidden md:inline"> · Tippe einen Monat an, um ihn zu wählen.</span>
            </p>
          </Panel>
        </Section>

        {/* ── Im Blick ── */}
        <Section title="Im Blick">
          <Panel className="divide-y divide-border">
            {issues.badgeCount > 0 && (
              <BlickZeile
                icon={<AlertTriangle className={issues.hasError ? 'text-destructive' : 'text-warning'} />}
                titel={issues.badgeCount === 1 ? '1 Hinweis zu deinen Belegen' : `${issues.badgeCount} Hinweise zu deinen Belegen`}
                text={issues.issues[0]?.title ?? 'Solange sie offen sind, stimmen die Zahlen nicht ganz.'}
                onClick={issues.issues[0] ? () => navigate(`/invoices/${issues.issues[0].invoiceId}`) : undefined}
              />
            )}
            {draftsCount > 0 && (
              <BlickZeile
                icon={<FileStack />}
                titel={draftsCount === 1 ? '1 Entwurf wartet' : `${draftsCount} Entwürfe warten`}
                text="Abgelegte Dateien, die noch kein Beleg sind."
                onClick={() => setDraftsOpen(true)}
              />
            )}
            {!angestellt && steuerregelung === 'kleinunternehmer' && (
              <div className="px-4 py-3.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">Umsatz als Kleinunternehmer</span>
                  <span data-numeric className="text-[13px] text-muted-foreground">
                    {privacyMode ? '••••' : `${Math.round(kuAnteil * 100)} %`}
                  </span>
                </div>
                <Meter
                  value={ku.umsatzLaufend}
                  max={ku.grenzeVorjahr}
                  tone={kuAnteil >= 1 ? 'negative' : kuAnteil >= 0.8 ? 'warning' : 'primary'}
                  label="Umsatz im Verhältnis zur Grenze"
                  className="mt-2"
                />
                <p className="mt-2 text-[13px] leading-snug text-muted-foreground">
                  {geld(ku.umsatzLaufend)} von {geld(ku.grenzeVorjahr)}.{' '}
                  {ku.imGruendungsjahr
                    ? (kuAnteil >= 1
                      ? 'Über der Grenze: Im ersten Jahr gilt ab diesem Umsatz sofort die Regelbesteuerung.'
                      : 'Im ersten Jahr gilt diese Grenze sofort, nicht erst fürs nächste Jahr.')
                    : kuAnteil >= 1
                      ? 'Über der Grenze: Ab dem nächsten Jahr gilt die Regelbesteuerung.'
                      : 'Bleibst du darunter, giltst du auch nächstes Jahr als Kleinunternehmer.'}
                </p>
              </div>
            )}
            {data.mrc > 0 && (
              <BlickZeile
                titel="Laufende Kosten"
                text="Was jeden Monat wiederkehrt, z. B. Abos."
                wert={`${geld(data.mrc)} / Monat`}
              />
            )}
            {!angestellt && data.topKunde && data.topKunde.anteil >= 50 && (
              <BlickZeile
                titel="Größter Kunde"
                text={`${data.topKunde.partner} bringt ${Math.round(data.topKunde.anteil)} % der Einnahmen.`}
                onClick={() => navigate(`/invoices?fyear=${selectedYear}&type=einnahme`)}
              />
            )}
          </Panel>
        </Section>
      </div>

      <div className="grid gap-6 md:gap-8 lg:grid-cols-2">
        {/* ── Letzte Belege ── */}
        <Section
          title="Letzte Belege"
          action={<Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => navigate('/invoices')}>Alle anzeigen<ChevronRight className="h-3.5 w-3.5" /></Button>}
        >
          <Panel className="divide-y divide-border">
            {data.loading
              ? Array.from({ length: 5 }).map((_, i) => <div key={i} className="px-4 py-3"><Skeleton className="h-9 w-full" /></div>)
              : letzte.map((inv) => <BelegZeile key={inv.id} inv={inv} privacyMode={privacyMode} onClick={() => navigate(`/invoices/${inv.id}`)} />)}
            {!data.loading && letzte.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">In {selectedYear} gibt es noch keine Belege.</p>
            )}
          </Panel>
        </Section>

        {/* ── Ausgaben nach Kategorie ── */}
        {!angestellt && (
          <Section
            title="Wofür du ausgibst"
            action={<Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => navigate('/steuerbericht')}>Zur Steuer<ChevronRight className="h-3.5 w-3.5" /></Button>}
          >
            <Panel className="space-y-3.5 px-4 py-4">
              {kategorien.top.map((k) => (
                <button
                  key={k.category}
                  type="button"
                  onClick={() => navigate(`/invoices?fyear=${selectedYear}&cat=${k.category}`)}
                  className="group block w-full text-left"
                >
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate group-hover:underline">{CATEGORY_LABELS[k.category as Category] ?? k.category}</span>
                    <span data-numeric className="shrink-0 text-muted-foreground">{geld(k.steuerlich)}</span>
                  </div>
                  <Meter value={k.steuerlich} max={kategorien.max} className="mt-1.5" />
                </button>
              ))}
              {kategorien.rest > 0 && (
                <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
                  <span>Übrige Kategorien</span>
                  <span data-numeric>{geld(kategorien.rest)}</span>
                </div>
              )}
              {kategorien.top.length === 0 && (
                <p className="py-4 text-center text-sm text-muted-foreground">Noch keine Ausgaben in {selectedYear}.</p>
              )}
            </Panel>
          </Section>
        )}
      </div>
    </Page>
  );
}

function BlickZeile({
  icon, titel, text, wert, onClick,
}: {
  icon?: React.ReactNode;
  titel: string;
  text?: string;
  wert?: string;
  onClick?: () => void;
}) {
  const inhalt = (
    <>
      {icon && <span className="mt-0.5 shrink-0 text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{titel}</span>
        {text && <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{text}</span>}
      </span>
      {wert && <span data-numeric className="shrink-0 self-center text-sm">{wert}</span>}
      {onClick && <ChevronRight className="h-4 w-4 shrink-0 self-center text-muted-foreground" />}
    </>
  );
  const klasse = 'flex w-full items-start gap-3 px-4 py-3.5 text-left';
  return onClick
    ? <button type="button" onClick={onClick} className={cn(klasse, 'transition-colors hover:bg-muted/50')}>{inhalt}</button>
    : <div className={klasse}>{inhalt}</div>;
}

function BelegZeile({ inv, privacyMode, onClick }: { inv: Invoice; privacyMode: boolean; onClick: () => void }) {
  const zeichen = inv.type === 'einnahme' ? '+' : inv.type === 'ausgabe' ? '−' : '';
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{inv.partner || 'Ohne Namen'}</span>
        <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
          {format(new Date(inv.date), 'd. MMM', { locale: de })} · {inv.description || CATEGORY_LABELS[inv.category]}
        </span>
      </span>
      <span
        data-numeric
        className={cn('shrink-0 text-sm font-medium', inv.type === 'einnahme' && 'text-positive', inv.type === 'info' && 'text-muted-foreground')}
      >
        {zeichen}{fmtCurrency(inv.brutto, privacyMode)}
      </span>
    </button>
  );
}
