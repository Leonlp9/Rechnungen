// Größere Karten der Eigenen Tafel: Anschaffungen, Vermögen, Grenze für
// Kleinunternehmer, Fahrtenbuch, Karte und Speicherplatz.

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { invoke } from '@tauri-apps/api/core';
import { RefreshCw } from 'lucide-react';
import { useAppStore } from '@/store';
import { cn, fmtCurrency } from '@/lib/utils';
import { NUTZUNGSDAUER_LABELS } from '@/lib/afa';
import { istSelbstaendigNutzbar } from '@/lib/steuer/anlagen';
import type { AfaItem } from '@/hooks/useDashboardData';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { DefList, DefRow, Meter } from '@/components/ui/page';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlleFahrtenMap } from '@/components/fahrtenbuch/AlleFahrtenMap';
import { useDashboardContext } from './DashboardContext';
import { AlleKnopf, Baustein, GrenzZeile, Legende, ListenZeile, MONATE, useGeld } from './bausteine';

const PLATZ = 6;
const artName = (i: AfaItem) => NUTZUNGSDAUER_LABELS[i.assetType] ?? i.assetType;
const gutName = (i: AfaItem) => i.invoice.description || i.invoice.partner || 'Ohne Namen';
/** Im Kaufjahr ganz abgezogen, statt über Jahre verteilt */
const sofortAb = (i: AfaItem) => i.nutzungsdauer <= 1 || !i.proRata || i.proRata.jahresplan.length <= 1;
const jahre = (n: number) => `${n} ${n === 1 ? 'Jahr' : 'Jahre'}`;

function MehrKnopf({ alle, anzahl, onClick }: { alle: boolean; anzahl: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full border-t border-border px-4 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground">
      {alle ? 'Weniger zeigen' : `Alle ${anzahl} zeigen`}
    </button>
  );
}

// ─── Anschaffungen ───────────────────────────────────────────────────────────

/** Passt die gewählte Kategorie nicht zum Gegenstand, steht das in der Zeile. */
function falscheKategorie(i: AfaItem): string | null {
  const { invoice: inv } = i;
  const selbstaendig = istSelbstaendigNutzbar(i.assetType);
  // Bildschirme und Drucker sind auch unter 800 € kein GWG (§ 6 Abs. 2 Satz 2
  // EStG) – sie hier anzumahnen wäre falsch.
  if (inv.category === 'gwg' && (inv.netto > 800 || !selbstaendig)) return 'muss über mehrere Jahre laufen, Kategorie ändern';
  if (inv.category === 'anlagevermoegen_afa' && inv.netto <= 800 && selbstaendig) return 'könnte sofort ganz zählen, Kategorie ändern';
  return null;
}

export function AnschaffungenBaustein() {
  const { loading, afaItems, afaJahresAbschreibung, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const navigate = useNavigate();
  const [rechnung, setRechnung] = useState(false);
  const [alle, setAlle] = useState(false);
  const items = [...afaItems].sort((a, b) => b.jahresAfa - a.jahresAfa);
  return (
    <>
      <Baustein
        titel={`Anschaffungen, Abschreibung ${selectedYear}`}
        info="Bis 800 € netto zählt eine Anschaffung sofort ganz, wenn sie für sich allein nutzbar ist. Teurere verteilen sich über die Nutzungsdauer. Bildschirme und Drucker immer."
        laden={loading} leer={items.length === 0 && `Bis ${selectedYear} gibt es keine Anschaffungen.`}
        aktion={items.length > 0 ? <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setRechnung(true)}>Rechnung ansehen</Button> : undefined}
      >
        <div className="flex-1 divide-y divide-border">
          {(alle ? items : items.slice(0, PLATZ)).map((i) => {
            const falsch = falscheKategorie(i);
            const teil = i.proRata && i.proRata.monateImJahr > 0 && i.proRata.monateImJahr < 12 ? `, ${i.proRata.monateImJahr} von 12 Monaten` : '';
            return (
              <ListenZeile
                key={i.invoice.id} titel={gutName(i)} wert={geld(i.jahresAfa)} leise={i.jahresAfa === 0} onClick={() => navigate(`/invoices/${i.invoice.id}`)}
                text={falsch
                  ? <span className="text-warning">{artName(i)} · {falsch}</span>
                  : `${artName(i)} · ${sofortAb(i) ? `${i.invoice.year} ganz abgezogen` : `über ${jahre(i.nutzungsdauer)}${teil}`} · Kaufpreis ${geld(i.bemessung)}`}
              />
            );
          })}
        </div>
        {items.length > PLATZ && <MehrKnopf alle={alle} anzahl={items.length} onClick={() => setAlle((v) => !v)} />}
        <div className="border-t border-border"><DefRow strong label={`Zählt ${selectedYear} als Ausgabe`} value={geld(afaJahresAbschreibung)} /></div>
      </Baustein>
      <AbschreibungDialog open={rechnung} onOpenChange={setRechnung} items={items} />
    </>
  );
}

function AbschreibungDialog({ open, onOpenChange, items }: { open: boolean; onOpenChange: (o: boolean) => void; items: AfaItem[] }) {
  const { privacyMode, selectedYear, afaJahresAbschreibung } = useDashboardContext();
  const fmt = (n: number) => fmtCurrency(n, privacyMode);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>Abschreibung {selectedYear}</DialogTitle></DialogHeader>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Der Kaufpreis wird durch die Nutzungsdauer geteilt und nach Monaten gerechnet. Der Kaufmonat zählt ganz.
          Wer die Umsatzsteuer nicht zurückbekommt, schreibt den Preis mit Umsatzsteuer ab.
          Die Art erkennt die App an der Beschreibung des Belegs. Stimmt sie nicht, passe die Beschreibung an.
        </p>
        <div className="divide-y divide-border rounded-lg border border-border">
          {items.map((i) => (
            <div key={i.invoice.id} className="px-4 py-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{gutName(i)}</span>
                <span data-numeric className="shrink-0 font-medium">{fmt(i.jahresAfa)}</span>
              </div>
              <p className="mt-0.5 text-muted-foreground" data-numeric>
                {sofortAb(i)
                  ? `${artName(i)}, ${fmt(i.bemessung)} im Kaufjahr ${i.invoice.year} ganz abgezogen`
                  : `${artName(i)}, ${fmt(i.bemessung)} ÷ ${jahre(i.nutzungsdauer)} × ${i.proRata!.monateImJahr}/12 Monate`}
              </p>
              {!sofortAb(i) && i.proRata && (
                <details className="mt-1.5">
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Alle Jahre bis {i.proRata.endeJahr}</summary>
                  <table className="mt-2 w-full" data-numeric>
                    <thead>
                      <tr className="text-muted-foreground"><th className="py-1 text-left font-normal">Jahr</th><th className="text-right font-normal">Monate</th><th className="text-right font-normal">Abschreibung</th><th className="text-right font-normal">Restwert</th></tr>
                    </thead>
                    <tbody>
                      {i.proRata.jahresplan.map((z) => (
                        <tr key={z.jahr} className={cn('border-t border-border', z.jahr === selectedYear && 'font-medium')}>
                          <td className="py-1">{z.jahr}</td><td className="text-right">{z.monate}</td><td className="text-right">{fmt(z.betrag)}</td><td className="text-right">{fmt(z.restwert)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </div>
          ))}
          <DefRow strong label={`Zusammen ${selectedYear}`} value={fmt(afaJahresAbschreibung)} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RestwerteBaustein() {
  const { loading, afaItems, selectedYear } = useDashboardContext();
  const geld = useGeld();
  const navigate = useNavigate();
  const [alle, setAlle] = useState(false);
  const rest = (i: AfaItem) => (sofortAb(i) ? 0 : i.proRata!.restwertEndeJahr);
  const verteilt = afaItems.filter((i) => !sofortAb(i)).sort((a, b) => rest(b) - rest(a));
  const sofort = afaItems.filter(sofortAb);
  return (
    <Baustein
      titel="Restwert der Anschaffungen" info={`Was Ende ${selectedYear} vom Kaufpreis noch nicht abgeschrieben ist.`}
      laden={loading} leer={afaItems.length === 0 && 'Noch keine Anschaffungen.'}
    >
      <div className="flex-1 divide-y divide-border">
        {(alle ? verteilt : verteilt.slice(0, PLATZ)).map((i) => (
          <button key={i.invoice.id} type="button" onClick={() => navigate(`/invoices/${i.invoice.id}`)} className="block w-full px-4 py-3 text-left transition-colors hover:bg-muted/50">
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate"><span className="font-medium">{gutName(i)}</span> <span className="text-muted-foreground">bis {i.proRata?.endeJahr}</span></span>
              <span data-numeric className="shrink-0 text-muted-foreground"><span className="text-foreground">{geld(rest(i))}</span> von {geld(i.bemessung)}</span>
            </span>
            <Meter value={rest(i)} max={i.bemessung} label={gutName(i)} className="mt-2" />
          </button>
        ))}
      </div>
      {verteilt.length > PLATZ && <MehrKnopf alle={alle} anzahl={verteilt.length} onClick={() => setAlle((v) => !v)} />}
      <div className="divide-y divide-border border-t border-border">
        {sofort.length > 0 && <DefRow label={`${sofort.length} sofort abgezogen`} hint={`Kaufpreis zusammen ${geld(sofort.reduce((s, i) => s + i.bemessung, 0))}`} value={geld(0)} />}
        <DefRow strong label={`Restwert Ende ${selectedYear}`} value={geld(verteilt.reduce((s, i) => s + rest(i), 0))} />
      </div>
    </Baustein>
  );
}

export function VermoegenBaustein() {
  const { loading, gesamtSaldo, stilleReserven, ruecklage, euer, selectedYear } = useDashboardContext();
  const geld = useGeld();
  // Ein Überschuss bei der Umsatzsteuer ist keine Schuld und bleibt draußen.
  const ust = Math.max(0, euer.zahllast);
  const summe = gesamtSaldo + stilleReserven - ruecklage.ruecklage - ust;
  return (
    <Baustein
      titel="Was dir bleibt"
      info="Eine grobe Orientierung, keine Bilanz. Den Kontostand kennt die App nicht, sie rechnet nur mit den erfassten Belegen. Schon gezahlte Umsatzsteuer kann doppelt abgezogen sein."
      laden={loading}
    >
      <DefList className="flex-1">
        <DefRow label="Übrig aus allen Jahren" hint="Einnahmen minus alle Ausgaben" value={geld(gesamtSaldo)} />
        <DefRow label="Restwert der Anschaffungen" hint={`Ende ${selectedYear}`} value={geld(stilleReserven)} />
        <DefRow label={`Einkommensteuer ${selectedYear}`} hint="geschätzt, zurücklegen" value={ruecklage.ruecklage > 0 ? `−${geld(ruecklage.ruecklage)}` : geld(0)} />
        {ust > 0 && <DefRow label={`Umsatzsteuer ${selectedYear}`} value={`−${geld(ust)}`} />}
      </DefList>
      <div className="border-t border-border"><DefRow strong label="Bleibt" value={<span className={summe < 0 ? 'text-destructive' : undefined}>{geld(summe)}</span>} /></div>
    </Baustein>
  );
}

// ─── Kleinunternehmer ────────────────────────────────────────────────────────

/**
 * Seit 2025 gelten zwei Grenzen: 25.000 € für das Vorjahr und 100.000 € im
 * laufenden Jahr. Die erste wirkt erst ab dem 1. Januar danach, die zweite
 * sofort. Deshalb stehen beide getrennt da und darunter, was folgt.
 */
export function KleinunternehmerBaustein() {
  const { loading, kuStatus: s } = useDashboardContext();
  const regelbesteuert = useAppStore((st) => st.steuerregelung === 'regelbesteuerung');
  const geld = useGeld();
  const anteil = s.umsatzLaufend / s.grenzeVorjahr;
  const grenze = (n: number) => `${n.toLocaleString('de-DE')} €`;
  const folge = s.folge === 'sofort'
    ? { rot: true, text: `Über ${grenze(s.grenzeLaufend)}: Du musst ab sofort Umsatzsteuer ausweisen, auch auf den Umsatz, der über die Grenze ging.` }
    : s.folge === 'ab_folgejahr'
      ? { rot: false, text: `Dieses Jahr bleibst du Kleinunternehmer. Ab 1. Januar ${s.jahr + 1} musst du Umsatzsteuer ausweisen.` }
      : s.vorjahrUeberschritten
        ? { rot: false, text: `${s.jahr - 1} lag dein Umsatz über ${grenze(s.grenzeVorjahr)}. Für ${s.jahr} gilt damit eigentlich die Umsatzsteuer. Prüfe die Einstellung unter Profil und Steuer.` }
        : null;
  return (
    <Baustein
      titel={`Kleinunternehmer ${s.jahr}`}
      info="Es zählt der Umsatz, nicht der Gewinn. Verkaufte Anschaffungen und durchlaufende Posten zählen nicht mit (§ 19 UStG)."
      laden={loading}
    >
      {regelbesteuert ? (
        <>
          <GrenzZeile titel={`Umsatz ${s.jahr}`} wert={s.umsatzLaufend} max={s.grenzeVorjahr} geld={geld} />
          <p className="px-4 pb-3.5 text-sm leading-relaxed text-muted-foreground">
            Du weist Umsatzsteuer aus. Kleinunternehmer kannst du erst wieder werden, wenn dein Umsatz in einem Jahr höchstens {grenze(s.grenzeVorjahr)} beträgt.
          </p>
        </>
      ) : (
        <div className="divide-y divide-border">
          <GrenzZeile
            titel={`Damit du ${s.jahr + 1} Kleinunternehmer bleibst`} wert={s.umsatzLaufend} max={s.grenzeVorjahr} geld={geld}
            tone={anteil > 1 ? 'negative' : anteil >= 0.8 ? 'warning' : 'primary'}
            text={anteil <= 1 ? `Noch ${geld(s.grenzeVorjahr - s.umsatzLaufend)} Umsatz möglich.` : undefined}
          />
          <GrenzZeile titel={`Damit du es ${s.jahr} bleibst`} wert={s.umsatzLaufend} max={s.grenzeLaufend} geld={geld} tone={s.laufendUeberschritten ? 'negative' : 'primary'} />
          {folge && <p className={cn('px-4 py-3 text-sm leading-relaxed', folge.rot ? 'text-destructive' : 'text-warning')}>{folge.text}</p>}
        </div>
      )}
    </Baustein>
  );
}

// ─── Fahrten ─────────────────────────────────────────────────────────────────

const km = (n: number) => `${Math.round(n).toLocaleString('de-DE')} km`;

export function FahrtenbuchBaustein() {
  const { loading, fahrtKmDienst, fahrtKmPrivat, fahrtKmGesamt, fahrtAbsetzbar, fahrtAnzahl, selectedYear } = useDashboardContext();
  const geld = useGeld();
  return (
    <Baustein titel={`Fahrtenbuch ${selectedYear}`} aktion={<AlleKnopf ziel="/fahrtenbuch" text="Öffnen" />} laden={loading} leer={fahrtAnzahl === 0 && `${selectedYear} sind keine Fahrten eingetragen.`}>
      <DefList className="flex-1">
        <DefRow label="Dienstlich" value={km(fahrtKmDienst)} />
        <DefRow label="Privat" value={km(fahrtKmPrivat)} />
        <DefRow label="Zusammen" hint={`${fahrtAnzahl} ${fahrtAnzahl === 1 ? 'Fahrt' : 'Fahrten'}`} value={km(fahrtKmGesamt)} />
      </DefList>
      <div className="border-t border-border"><DefRow strong label="Absetzbar" value={geld(fahrtAbsetzbar)} /></div>
    </Baustein>
  );
}

export function FahrtenkarteBaustein() {
  const { loading, fahrtFahrten, fahrtFahrtenMonat, selectedYear, selectedMonth } = useDashboardContext();
  const [zeitraum, setZeitraum] = useState<'monat' | 'jahr'>('jahr');
  const fahrten = zeitraum === 'monat' ? fahrtFahrtenMonat : fahrtFahrten;
  const wann = zeitraum === 'monat' ? `Im ${MONATE[selectedMonth - 1]} ${selectedYear}` : `${selectedYear}`;
  return (
    <Baustein
      titel="Fahrten auf der Karte" laden={loading} className="min-h-[380px]"
      leer={fahrten.length === 0 && `${wann} sind keine Fahrten eingetragen.`}
      aktion={
        <div className="flex items-center gap-4">
          <div className="max-md:hidden"><Legende reihen={[{ name: 'Dienstlich', farbe: 'var(--karte-dienst)' }, { name: 'Privat', farbe: 'var(--karte-privat)' }]} /></div>
          <Segmented value={zeitraum} onChange={setZeitraum} options={[{ value: 'monat', label: 'Monat' }, { value: 'jahr', label: 'Jahr' }]} />
        </div>
      }
    >
      <div className="relative isolate min-h-[380px] flex-1 overflow-hidden rounded-[inherit]"><AlleFahrtenMap fahrten={fahrten} className="h-full w-full" /></div>
    </Baustein>
  );
}

// ─── Speicherplatz ───────────────────────────────────────────────────────────

interface SystemStats {
  db_size_bytes: number;
  invoices_size_bytes: number;
  pdfs_size_bytes: number;
  total_app_size_bytes: number;
  invoices_file_count: number;
  pdfs_file_count: number;
  process_memory_bytes: number;
  system_memory_total_bytes: number;
  system_memory_free_bytes: number;
  cpu_usage_percent: number;
}

function groesse(bytes: number): string {
  const [teiler, einheit] = bytes >= 1024 ** 3 ? [1024 ** 3, 'GB'] : bytes >= 1024 ** 2 ? [1024 ** 2, 'MB'] : [1024, 'KB'];
  return `${(bytes / teiler).toLocaleString('de-DE', { maximumFractionDigits: 1 })} ${einheit}`;
}

export function SpeicherBaustein() {
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [laedt, setLaedt] = useState(true);
  const lesen = useCallback(async () => {
    setLaedt(true);
    try {
      setStats(await invoke<SystemStats>('get_system_stats'));
    } catch (e) {
      console.error(e);
      setStats(null);
    } finally {
      setLaedt(false);
    }
  }, []);
  useEffect(() => { void lesen(); }, [lesen]);
  const benutzt = stats ? stats.system_memory_total_bytes - stats.system_memory_free_bytes : 0;
  return (
    <Baustein
      titel="Speicher und Leistung" laden={laedt && !stats} leer={!stats && 'Die Werte konnten nicht gelesen werden.'}
      aktion={<Button variant="ghost" size="icon" aria-label="Neu messen" title="Neu messen" onClick={() => void lesen()} disabled={laedt}><RefreshCw className={cn('h-4 w-4', laedt && 'animate-spin')} /></Button>}
    >
      {stats && (
        <DefList>
          <DefRow label="Datenbank" value={groesse(stats.db_size_bytes)} />
          <DefRow label="Belegdateien" hint={`${stats.invoices_file_count} Dateien`} value={groesse(stats.invoices_size_bytes)} />
          <DefRow label="Erstellte PDFs" hint={`${stats.pdfs_file_count} Dateien`} value={groesse(stats.pdfs_size_bytes)} />
          <DefRow strong label="Alles zusammen" value={groesse(stats.total_app_size_bytes)} />
          <DefRow label="Arbeitsspeicher der App" value={groesse(stats.process_memory_bytes)} />
          <DefRow label="Arbeitsspeicher des Computers" value={`${groesse(benutzt)} von ${groesse(stats.system_memory_total_bytes)}`} />
          <DefRow label="Prozessor" value={`${Math.round(stats.cpu_usage_percent)} %`} />
        </DefList>
      )}
    </Baustein>
  );
}
