// Alle Listen und Tabellen der Eigenen Tafel.

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { CATEGORY_LABELS, PRIVAT_CATEGORIES } from '@/types';
import type { Category, Invoice } from '@/types';
import { cn } from '@/lib/utils';
import { NUTZUNGSDAUER_LABELS } from '@/lib/afa';
import { istBetriebsausgabe, kategorienMitWirkung, wirkungVon } from '@/lib/steuer/kategorien';
import { detectPatterns, forecast28Days, forecastCurrentMonth, laeuftNoch, type DetectedPattern, type ForecastItem } from '@/lib/patternDetection';
import { InvoiceContextMenu } from '@/components/invoices/InvoiceContextMenu';
import { DefList, DefRow } from '@/components/ui/page';
import { rohMonate } from '@/hooks/useJahresverlauf';
import { useDashboardContext } from './DashboardContext';
import { AlleKnopf, Baustein, BelegZeile, ListenZeile, MONATE, MONATE_KURZ, Rangliste, SummenZeile, useGeld, type Rang } from './bausteine';

const TAKT: Record<string, string> = { weekly: 'wöchentlich', monthly: 'monatlich', quarterly: 'vierteljährlich', yearly: 'jährlich' };
const belegeVon = (p: DetectedPattern) => `/invoices?${new URLSearchParams({ q: p.partner, cat: p.category, type: p.type, fyear: 'all' })}`;

// ─── Belege ──────────────────────────────────────────────────────────────────

function BelegListe({ titel, belege, ziel, leer }: { titel: string; belege: Invoice[]; ziel: string; leer: string }) {
  const { loading, privacyMode } = useDashboardContext();
  const navigate = useNavigate();
  const [menue, setMenue] = useState<{ invoice: Invoice; x: number; y: number } | null>(null);
  return (
    <>
      <Baustein titel={titel} aktion={<AlleKnopf ziel={ziel} />} laden={loading} leer={belege.length === 0 && leer} className="divide-y divide-border">
        {belege.map((inv) => (
          <BelegZeile
            key={inv.id} inv={inv} privacyMode={privacyMode} onClick={() => navigate(`/invoices/${inv.id}`)}
            onContextMenu={(e) => { e.preventDefault(); setMenue({ invoice: inv, x: e.clientX, y: e.clientY }); }}
          />
        ))}
      </Baustein>
      {menue && <InvoiceContextMenu invoice={menue.invoice} x={menue.x} y={menue.y} onClose={() => setMenue(null)} />}
    </>
  );
}

export function LetzteBelegeBaustein() {
  const { lastTen, selectedYear } = useDashboardContext();
  return <BelegListe titel="Letzte Belege" belege={lastTen.slice(0, 5)} ziel="/invoices" leer={`In ${selectedYear} gibt es noch keine Belege.`} />;
}

export function GroessteBelegeBaustein({ art }: { art: 'einnahme' | 'ausgabe' }) {
  const { yearInvoices, selectedYear } = useDashboardContext();
  const wort = art === 'einnahme' ? 'Einnahmen' : 'Ausgaben';
  const belege = yearInvoices.filter((i) => i.type === art).sort((a, b) => b.brutto - a.brutto).slice(0, 5);
  return <BelegListe titel={`Größte einzelne ${wort}`} belege={belege} ziel={`/invoices?fyear=${selectedYear}&type=${art}`} leer={`In ${selectedYear} gibt es noch keine ${wort}.`} />;
}

// ─── Ranglisten ──────────────────────────────────────────────────────────────

const zuRang = (m: Map<string, number>, mach: (id: string, betrag: number) => Rang) => [...m.entries()].filter(([, b]) => b > 0).map(([id, b]) => mach(id, b));

export function KategorienBaustein() {
  const { loading, yearInvoices, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const summe = new Map<string, number>();
  for (const i of yearInvoices) if (i.type === 'ausgabe' && istBetriebsausgabe(i.category)) summe.set(i.category, (summe.get(i.category) ?? 0) + i.brutto);
  const zeilen = zuRang(summe, (id, betrag) => ({ id, betrag, name: CATEGORY_LABELS[id as Category] ?? id, ziel: `/invoices?fyear=${selectedYear}&cat=${id}` }));
  return (
    <Baustein titel="Ausgaben nach Kategorie" info="Nur Betriebsausgaben, Anschaffungen mit dem vollen Kaufpreis. Privates und die Krankenkasse fehlen hier." laden={loading} leer={zeilen.length === 0 && `In ${selectedYear} gibt es noch keine Betriebsausgaben.`}>
      <Rangliste zeilen={zeilen} geld={geld} />
    </Baustein>
  );
}

export function KundenBaustein() {
  const { loading, yearInvoices, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const summe = new Map<string, number>();
  for (const i of yearInvoices) if (i.type === 'einnahme') summe.set(i.partner || 'Ohne Namen', (summe.get(i.partner || 'Ohne Namen') ?? 0) + i.brutto);
  const zeilen = zuRang(summe, (id, betrag) => ({ id, betrag, name: id, ziel: `/invoices?${new URLSearchParams({ q: id, type: 'einnahme', fyear: String(selectedYear) })}` }));
  return (
    <Baustein titel="Größte Kunden" laden={loading} leer={zeilen.length === 0 && `In ${selectedYear} gibt es noch keine Einnahmen.`}>
      <Rangliste zeilen={zeilen} geld={geld} />
    </Baustein>
  );
}

export function AbschreibungArtBaustein({ anteile }: { anteile?: boolean }) {
  const { loading, afaItems, selectedYear, afaJahresAbschreibung } = useDashboardContext();
  const geld = useGeld();
  const summe = new Map<string, number>();
  for (const i of afaItems) {
    const name = NUTZUNGSDAUER_LABELS[i.assetType] ?? i.assetType;
    if (i.jahresAfa > 0) summe.set(name, (summe.get(name) ?? 0) + i.jahresAfa);
  }
  const gesamt = [...summe.values()].reduce((s, v) => s + v, 0);
  const zeilen = zuRang(summe, (id, betrag) => ({ id, betrag, name: id, zusatz: anteile ? `${Math.round((betrag / gesamt) * 100)} %` : undefined }));
  return (
    <Baustein titel={anteile ? 'Abschreibung, Anteile' : 'Abschreibung nach Art'} laden={loading} leer={zeilen.length === 0 && `In ${selectedYear} wird nichts abgeschrieben.`}>
      <Rangliste zeilen={zeilen} geld={geld}><SummenZeile name={`Zusammen ${selectedYear}`} wert={geld(afaJahresAbschreibung)} /></Rangliste>
    </Baustein>
  );
}

// ─── Erwartetes und Abos ─────────────────────────────────────────────────────

const PLATZ = 5;

function ErwartetListe({ titel, posten, leer }: { titel: string; posten: ForecastItem[]; leer: string }) {
  const { loading } = useDashboardContext();
  const geld = useGeld();
  const navigate = useNavigate();
  const summe = (t: string) => posten.filter((f) => f.pattern.type === t).reduce((s, f) => s + f.expectedBrutto, 0);
  const mehr = posten.length - PLATZ;
  return (
    <Baustein
      titel={titel}
      info="Regelmäßige Einnahmen und Ausgaben, die nach dem bisherigen Abstand wieder fällig sind. „Unsicher“ steht bei Zahlungen, die bisher selten oder unregelmäßig kamen."
      laden={loading} leer={posten.length === 0 && leer}
    >
      <div className="flex-1 divide-y divide-border">
        {posten.slice(0, PLATZ).map((f, i) => {
          const ein = f.pattern.type === 'einnahme';
          return (
            <ListenZeile
              key={i} titel={f.pattern.partner || 'Ohne Namen'} gut={ein}
              text={`${format(f.expectedDate, 'd. MMM', { locale: de })} · ${TAKT[f.pattern.interval]}${f.pattern.confidence < 0.4 ? ' · unsicher' : ''}`}
              wert={`${ein ? '+' : '−'}${geld(f.expectedBrutto)}`} onClick={() => navigate(belegeVon(f.pattern))}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap justify-between gap-x-4 border-t border-border px-4 py-3 text-sm text-muted-foreground">
        <span>{mehr > 0 ? `und ${mehr} weitere, zusammen` : 'Zusammen'}</span>
        <span data-numeric>{summe('einnahme') > 0 && <span className="mr-3">+{geld(summe('einnahme'))}</span>}{summe('ausgabe') > 0 && <>−{geld(summe('ausgabe'))}</>}</span>
      </div>
    </Baustein>
  );
}

export function ErwartetMonatBaustein() {
  const { invoices, selectedMonth, selectedYear } = useDashboardContext();
  const posten = useMemo(() => forecastCurrentMonth(detectPatterns(invoices), selectedYear, selectedMonth), [invoices, selectedMonth, selectedYear]);
  const heute = new Date();
  const vorbei = selectedYear * 12 + selectedMonth < heute.getFullYear() * 12 + heute.getMonth() + 1;
  const monat = MONATE[selectedMonth - 1];
  return <ErwartetListe titel={`Noch erwartet im ${monat}`} posten={posten} leer={vorbei ? `Der ${monat} ist vorbei, es kommt nichts mehr dazu.` : `Für den ${monat} wird nichts Regelmäßiges mehr erwartet.`} />;
}

export function Erwartet28TageBaustein() {
  const { invoices } = useDashboardContext();
  const posten = useMemo(() => forecast28Days(detectPatterns(invoices)), [invoices]);
  return <ErwartetListe titel="Erwartet in 28 Tagen" posten={posten} leer="In den nächsten 28 Tagen wird nichts Regelmäßiges erwartet." />;
}

const PRO_MONAT: Record<string, number> = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };

export function AbosBaustein() {
  const { loading, invoices } = useDashboardContext();
  const geld = useGeld();
  const navigate = useNavigate();
  const [alle, setAlle] = useState(false);
  const abos = useMemo(() => {
    const heute = new Date();
    return detectPatterns(invoices)
      .filter((p) => p.type === 'ausgabe' && laeuftNoch(p, heute))
      .sort((a, b) => b.avgBrutto * PRO_MONAT[b.interval] - a.avgBrutto * PRO_MONAT[a.interval]);
  }, [invoices]);
  const heute = new Date();
  return (
    <Baustein
      titel="Laufende Zahlungen"
      info="Ausgaben, die regelmäßig wiederkommen. Erkannt ab zwei ähnlichen Belegen vom selben Anbieter. Bleiben Belege länger aus, fällt die Zahlung heraus."
      laden={loading} leer={abos.length === 0 && 'Keine laufenden Zahlungen erkannt.'}
      aktion={abos.length > PLATZ ? <button type="button" onClick={() => setAlle((v) => !v)} className="flex h-8 items-center text-sm text-muted-foreground hover:text-foreground">{alle ? 'Weniger' : `Alle ${abos.length}`}</button> : undefined}
    >
      <div className="flex-1 divide-y divide-border">
        {(alle ? abos : abos.slice(0, PLATZ)).map((p, i) => {
          const fehlt = heute.getTime() - p.nextExpectedDate.getTime() > 7 * 86_400_000;
          return (
            <ListenZeile
              key={i} titel={p.partner || 'Ohne Namen'} wert={geld(p.avgBrutto)} onClick={() => navigate(belegeVon(p))}
              text={`${TAKT[p.interval]} · ${fehlt ? `Beleg fehlt seit ${format(p.nextExpectedDate, 'd. MMM', { locale: de })}` : `nächste ${format(p.nextExpectedDate, 'd. MMM', { locale: de })}`}`}
            />
          );
        })}
      </div>
      <div className="flex justify-between gap-4 border-t border-border px-4 py-3 text-sm text-muted-foreground">
        <span>Im Schnitt je Monat</span><span data-numeric>{geld(abos.reduce((s, p) => s + p.avgBrutto * PRO_MONAT[p.interval], 0))}</span>
      </div>
    </Baustein>
  );
}

// ─── Tabellen ────────────────────────────────────────────────────────────────

const zelle = 'px-2 py-1.5 text-right first:pl-4 first:text-left last:pr-4';

function Tabelle({ kopf, zeilen, fuss }: {
  kopf: string[];
  zeilen: { id: string; werte: React.ReactNode[]; leise?: boolean; onClick?: () => void }[];
  fuss?: React.ReactNode[];
}) {
  return (
    <table className="w-full text-sm" data-numeric>
      <thead>
        <tr className="border-b border-border text-muted-foreground">{kopf.map((k) => <th key={k} className={cn(zelle, 'font-normal')}>{k}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-border">
        {zeilen.map((z) => (
          <tr key={z.id} onClick={z.onClick} className={cn(z.leise && 'text-muted-foreground', z.onClick && 'cursor-pointer transition-colors hover:bg-muted/50')}>
            {z.werte.map((w, i) => <td key={i} className={zelle}>{w}</td>)}
          </tr>
        ))}
      </tbody>
      {fuss && <tfoot><tr className="border-t border-border font-medium">{fuss.map((w, i) => <td key={i} className={cn(zelle, 'py-2.5')}>{w}</td>)}</tr></tfoot>}
    </table>
  );
}

export function MonatstabelleBaustein() {
  const { loading, yearInvoices, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const navigate = useNavigate();
  const monate = rohMonate(yearInvoices);
  const rot = (n: number) => <span className={n < 0 ? 'text-destructive' : undefined}>{geld(n)}</span>;
  const ein = monate.reduce((s, m) => s + m.einnahmen, 0);
  const aus = monate.reduce((s, m) => s + m.ausgaben, 0);
  return (
    <Baustein titel={`Monate ${selectedYear}`} laden={loading}>
      <Tabelle
        kopf={['Monat', 'Einnahmen', 'Ausgaben', 'Übrig']}
        zeilen={monate.map((m, i) => {
          const leer = m.einnahmen === 0 && m.ausgaben === 0;
          return {
            id: MONATE[i], leise: leer, werte: [MONATE[i], ...(leer ? ['–', '–', '–'] : [geld(m.einnahmen), geld(m.ausgaben), rot(m.gewinn)])],
            onClick: leer ? undefined : () => navigate(`/invoices?fyear=${selectedYear}&fmonth=${i + 1}`),
          };
        })}
        fuss={['Zusammen', geld(ein), geld(aus), rot(ein - aus)]}
      />
    </Baustein>
  );
}

export function VorjahrTabelleBaustein() {
  const { loading, yearInvoices, prevYearInvoices, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const jetzt = rohMonate(yearInvoices);
  const vorher = rohMonate(prevYearInvoices);
  const heute = new Date();
  const bis = selectedYear === heute.getFullYear() ? heute.getMonth() + 1 : 12;
  const unterschied = (n: number) => `${n > 0 ? '+' : ''}${geld(n)}`;
  return (
    <Baustein
      titel={`Übrig ${selectedYear} und ${selectedYear - 1}`} info="Was je Monat nach allen Ausgaben übrig blieb, auch nach den privaten."
      laden={loading} leer={prevYearInvoices.length === 0 && `${selectedYear - 1} gibt es keine Belege zum Vergleichen.`}
    >
      <Tabelle
        kopf={['Monat', String(selectedYear), String(selectedYear - 1), 'Unterschied']}
        zeilen={MONATE_KURZ.map((_, i) => ({
          id: MONATE[i], leise: i >= bis,
          werte: [MONATE[i], i < bis ? geld(jetzt[i].gewinn) : '–', geld(vorher[i].gewinn), i < bis ? unterschied(jetzt[i].gewinn - vorher[i].gewinn) : '–'],
        }))}
      />
    </Baustein>
  );
}

// ─── Privat ──────────────────────────────────────────────────────────────────

const ABZIEHBAR = new Set<string>([...kategorienMitWirkung('sonderausgabe'), ...kategorienMitWirkung('aussergewoehnlich'), ...kategorienMitWirkung('haushaltsnah')]);

export function PrivatBaustein() {
  const { loading, yearInvoices, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const navigate = useNavigate();
  const summe = new Map<string, number>();
  for (const i of yearInvoices) {
    if (i.type === 'ausgabe' && (ABZIEHBAR.has(i.category) || PRIVAT_CATEGORIES.includes(i.category))) summe.set(i.category, (summe.get(i.category) ?? 0) + i.brutto);
  }
  const zeilen = [...summe.entries()].sort((a, b) => b[1] - a[1]);
  const abziehbar = zeilen.filter(([c]) => wirkungVon(c) !== 'neutral').reduce((s, [, b]) => s + b, 0);
  return (
    <Baustein
      titel="Privates und Vorsorge" info="Diese Ausgaben mindern nicht den Gewinn. Krankenkasse, Vorsorge und Spenden zählen erst in der Einkommensteuererklärung, rein Privates gar nicht."
      laden={loading} leer={zeilen.length === 0 && `In ${selectedYear} gibt es keine privaten Belege.`}
    >
      <DefList className="flex-1">
        {zeilen.map(([c, b]) => (
          <DefRow key={c} label={CATEGORY_LABELS[c as Category] ?? c} hint={wirkungVon(c) !== 'neutral' ? 'zählt in der Steuererklärung' : 'nicht absetzbar'} value={geld(b)} onClick={() => navigate(`/invoices?fyear=${selectedYear}&cat=${c}`)} />
        ))}
      </DefList>
      <div className="border-t border-border"><DefRow strong label="Für die Steuererklärung" value={geld(abziehbar)} /></div>
    </Baustein>
  );
}
