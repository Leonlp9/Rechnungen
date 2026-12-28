// Die Prüfung des ganzen Bestands. Was sich ausrechnen lässt, steht sofort da
// (`lib/pruefung/regeln`). Die KI kommt nur auf Knopfdruck dazu und sieht sich
// an, was man im Zusammenhang beurteilen muss (`lib/pruefung/ki`).

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, CircleCheck, ExternalLink, Loader2, RotateCcw, ScanSearch, Check } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '@/store';
import { useDashboardData } from '@/hooks/useDashboardData';
import { getAllBankTransactions, getSetting, setSetting, updateInvoice, type BankTransactionRow } from '@/lib/db';
import { pruefeBestand, sortiere, verschiedeneKaeufe, type Art, type Befund, type PruefDaten } from '@/lib/pruefung/regeln';
import type { AutoWahl } from '@/lib/pruefung/autobelege';
import { pruefeMitKi } from '@/lib/pruefung/ki';
import { PageHeader } from '@/components/layout/PageHeader';
import { EmptyState, Page, Panel, Section } from '@/components/ui/page';
import { BelegZeile, useGeld } from '@/components/dashboard/bausteine';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { Invoice } from '@/types';

const GRUPPEN: { art: Art; titel: string; text: string }[] = [
  { art: 'doppelt', titel: 'Doppelt', text: 'Mehrfach erfasst oder auf zwei Wegen abgezogen' },
  { art: 'fehlt', titel: 'Fehlt', text: 'Hier müsste noch etwas sein' },
  { art: 'falsch', titel: 'Stimmt nicht', text: 'Falsch einsortiert oder falsch gerechnet' },
  { art: 'tipp', titel: 'Tipps', text: 'Das könntest du noch absetzen' },
];
const STUFE = {
  wichtig: { name: 'Wichtig', punkt: 'bg-destructive' },
  pruefen: { name: 'Prüfen', punkt: 'bg-warning' },
  hinweis: { name: 'Zur Info', punkt: 'bg-muted-foreground' },
};
const ERLEDIGT = 'pruefung.erledigt';
const KI = 'pruefung.ki';
const AUTO = 'pruefung.autobelege';
const AUTO_NAMEN = { pauschale: 'In der Pauschale enthalten', erstattet: 'Vom Kunden erstattet', privat: 'Privat, nicht fürs Geschäft' };
const ZEILEN = 5;

interface KiStand { am: string; stand: string; befunde: Befund[] }

async function lese<T>(key: string, leer: T): Promise<T> {
  try { return JSON.parse((await getSetting(key)) || '') as T; } catch { return leer; }
}

export default function PruefungPage() {
  const data = useDashboardData();
  const { invoices, selectedYear: jahr, setSelectedYear, years, euer, fahrtFahrten, loading, privacyMode } = data;
  const s = useAppStore();
  const [bank, setBank] = useState<BankTransactionRow[] | null>(null);
  const [erledigt, setErledigt] = useState<string[]>([]);
  const [ki, setKi] = useState<Record<string, KiStand>>({});
  const [autoWahl, setAutoWahl] = useState<Record<string, AutoWahl>>({});
  const [laeuft, setLaeuft] = useState(false);
  const [zeigeErledigt, setZeigeErledigt] = useState(false);

  useEffect(() => {
    let aktuell = true;
    Promise.all([getAllBankTransactions().catch(() => []), lese<string[]>(ERLEDIGT, []), lese<Record<string, KiStand>>(KI, {}), lese<Record<string, AutoWahl>>(AUTO, {})])
      .then(([b, e, k, a]) => { if (aktuell) { setBank(b); setErledigt(e); setKi(k); setAutoWahl(a); } });
    return () => { aktuell = false; };
  }, [s.dataVersion]);

  const angestellt = s.rechtsform === 'angestellt';
  const daten = useMemo<PruefDaten>(() => ({
    invoices, fahrten: fahrtFahrten, bank: bank ?? [], jahr, heute: new Date(), angestellt,
    profil: { steuerregelung: s.steuerregelung, kmPauschale: s.kmPauschale, fahrzeugImBetriebsvermoegen: s.fahrzeugImBetriebsvermoegen },
    gruendungsjahr: s.gruendungsjahr, reiseTage: s.reiseTageVoll + s.reiseTageTeil, entwuerfe: s.drafts?.length ?? 0, autoWahl,
  }), [invoices, fahrtFahrten, bank, jahr, angestellt, s.steuerregelung, s.kmPauschale, s.fahrzeugImBetriebsvermoegen, s.gruendungsjahr, s.reiseTageVoll, s.reiseTageTeil, s.drafts, autoWahl]);

  const bereit = !loading && bank !== null;
  const regeln = useMemo(() => (bereit ? pruefeBestand(daten) : []), [bereit, daten]);
  const verschieden = useMemo(() => verschiedeneKaeufe(invoices, jahr), [invoices, jahr]);
  const nachId = useMemo(() => new Map(invoices.map((i) => [i.id, i])), [invoices]);
  const stand = useMemo(() => {
    const l = invoices.filter((i) => i.year === jahr);
    return `${l.length}|${fahrtFahrten.length}|${l.reduce((m, i) => (i.updated_at > m ? i.updated_at : m), '')}`;
  }, [invoices, jahr, fahrtFahrten]);

  const kiStand = ki[jahr];
  const alle = useMemo(() => sortiere([
    ...regeln,
    // Ein gelöschter Beleg nimmt seinen Befund mit
    ...(kiStand?.befunde ?? []).filter((b) => b.belege.every((id) => nachId.has(id))),
  ]), [regeln, kiStand, nachId]);
  const offen = alle.filter((b) => !erledigt.includes(b.id));
  const weg = alle.filter((b) => erledigt.includes(b.id));
  const belegeImJahr = invoices.filter((i) => i.year === jahr).length;

  const merke = async (id: string, fertig: boolean) => {
    const vorher = erledigt;
    const neu = fertig ? [...erledigt, id] : erledigt.filter((x) => x !== id);
    setErledigt(neu);
    try { await setSetting(ERLEDIGT, JSON.stringify(neu)); } catch {
      setErledigt(vorher);
      toast.error('Das ließ sich nicht speichern.');
    }
  };

  const waehleAuto = async (inv: Invoice, w: AutoWahl | 'privat') => {
    try {
      if (w === 'privat') {
        await updateInvoice({ ...inv, category: 'privat' });
        s.bumpDataVersion();
        toast.success(`${inv.partner} ist jetzt privat.`, {
          action: {
            label: 'Rückgängig',
            onClick: () => updateInvoice(inv).then(s.bumpDataVersion).catch(() => toast.error('Das ließ sich nicht zurücknehmen.')),
          },
        });
        return;
      }
      const neu = { ...autoWahl, [inv.id]: w };
      await setSetting(AUTO, JSON.stringify(neu));
      setAutoWahl(neu);
    } catch (e) {
      toast.error('Das ließ sich nicht speichern.', { description: e instanceof Error ? e.message : undefined });
    }
  };

  const starteKi = async () => {
    setLaeuft(true);
    try {
      const befunde = await pruefeMitKi(daten, angestellt ? null : euer, regeln);
      const neu = { ...ki, [jahr]: { am: new Date().toISOString(), stand, befunde } };
      setKi(neu);
      await setSetting(KI, JSON.stringify(neu));
      toast.success(befunde.length === 0 ? 'Die KI hat nichts Weiteres gefunden.' : `Die KI hat ${befunde.length === 1 ? 'einen Punkt' : `${befunde.length} Punkte`} gefunden.`);
    } catch (e) {
      toast.error('KI-Prüfung nicht möglich', { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <Page>
      <PageHeader
        title="KI-Prüfung"
        actions={
          <Select value={String(jahr)} onValueChange={(v) => setSelectedYear(Number(v))} disabled={laeuft}>
            <SelectTrigger className="w-24" aria-label="Jahr"><SelectValue /></SelectTrigger>
            <SelectContent>{[...new Set([jahr, ...years])].sort((a, b) => b - a).map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
          </Select>
        }
      />

      <Panel className="divide-y divide-border md:grid md:grid-cols-2 md:divide-x md:divide-y-0">
        <div className="space-y-1 p-4 md:p-5">
          <h2 className="text-sm font-semibold">Ausgerechnet</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {bereit
              ? `${belegeImJahr} Belege, ${fahrtFahrten.length} Fahrten und ${daten.bank.filter((b) => b.booking_date.startsWith(String(jahr))).length} Kontobuchungen verglichen. ${verschieden > 0 ? `${verschieden} Belege mit gleichem Betrag am selben Tag haben eigene Rechnungsnummern und sind nicht doppelt.` : ''}`
              : 'Wird geprüft'}
          </p>
        </div>
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center md:p-5">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-sm font-semibold">Mit KI im Zusammenhang</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {kiStand
                ? `Zuletzt am ${new Date(kiStand.am).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}.${kiStand.stand !== stand ? ' Seitdem haben sich Belege geändert.' : ''}`
                : 'Sucht, was man nicht ausrechnen kann, etwa Kosten, die eine Pauschale schon abdeckt.'}
              {' '}Belegdaten und Fahrten des Jahres gehen dafür an Google Gemini, ohne PDFs und Adressen.
            </p>
          </div>
          <Button className="shrink-0" onClick={starteKi} disabled={!bereit || laeuft || belegeImJahr === 0}>
            {laeuft ? <Loader2 className="animate-spin" /> : <ScanSearch />}
            {laeuft ? 'Prüft' : kiStand ? 'Neu prüfen' : 'Mit KI prüfen'}
          </Button>
        </div>
      </Panel>

      {!bereit && <Skeleton className="h-64 w-full rounded-xl" />}

      {bereit && offen.length === 0 && (
        <Panel><EmptyState icon={<CircleCheck />} title="Nichts offen" text={belegeImJahr === 0 ? `Für ${jahr} gibt es noch keine Belege.` : `Für ${jahr} ist nichts doppelt, falsch oder lückenhaft.`} /></Panel>
      )}

      {bereit && GRUPPEN.map((g) => {
        const liste = offen.filter((b) => b.art === g.art);
        if (liste.length === 0) return null;
        return (
          <Section key={g.art} title={`${g.titel} (${liste.length})`} description={g.text}>
            <Panel className="divide-y divide-border">
              {liste.map((b) => <BefundZeile key={b.id} befund={b} nachId={nachId} privat={privacyMode} onAuto={waehleAuto} onFertig={() => merke(b.id, true)} />)}
            </Panel>
          </Section>
        );
      })}

      {bereit && weg.length > 0 && (
        <Section
          title={`Passt so (${weg.length})`}
          action={<Button variant="ghost" size="sm" onClick={() => setZeigeErledigt(!zeigeErledigt)}>{zeigeErledigt ? 'Ausblenden' : 'Anzeigen'}</Button>}
        >
          {zeigeErledigt && (
            <Panel className="divide-y divide-border">
              {weg.map((b) => (
                <div key={b.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{b.titel}</span>
                  <Button variant="ghost" size="sm" onClick={() => merke(b.id, false)}><RotateCcw />Zurückholen</Button>
                </div>
              ))}
            </Panel>
          )}
        </Section>
      )}

      <p className="px-1 text-sm text-muted-foreground md:px-0">Die Prüfung hilft beim Aufräumen, ersetzt aber keine Steuerberatung.</p>
    </Page>
  );
}

function BefundZeile({ befund: b, nachId, privat, onAuto, onFertig }: {
  befund: Befund; nachId: Map<string, Invoice>; privat: boolean; onFertig: () => void;
  onAuto: (inv: Invoice, w: AutoWahl | 'privat') => void;
}) {
  const navigate = useNavigate();
  const geld = useGeld();
  const [auf, setAuf] = useState(false);
  const [mehr, setMehr] = useState(false);
  const stufe = STUFE[b.schwere];
  const verdeckt = (t: string) => (privat ? t.replace(/[-−]?\d[\d.]*(,\d+)?\s?€/g, '•••• €') : t);
  const belege = b.belege.flatMap((id) => nachId.get(id) ?? []);
  const zeilen = b.zeilen ?? [];
  const gesamt = belege.length + zeilen.length;

  return (
    <div>
      <button type="button" onClick={() => setAuf(!auf)} aria-expanded={auf} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50">
        <span className={cn('h-2 w-2 shrink-0 rounded-full', stufe.punkt)} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{b.titel}</span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {[stufe.name, b.quelle === 'ki' && 'von der KI, bitte selbst prüfen', belege.length > 0 && (belege.length === 1 ? '1 Beleg' : `${belege.length} Belege`)].filter(Boolean).join(', ')}
          </span>
        </span>
        {!!b.betrag && <span data-numeric className="shrink-0 text-sm font-medium">{geld(b.betrag)}</span>}
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', auf && 'rotate-180')} />
      </button>
      {auf && (
        <div className="space-y-3 px-4 pb-4 md:pl-9">
          <p className="max-w-[75ch] text-sm leading-relaxed">{verdeckt(b.text)}</p>
          {gesamt > 0 && (
            <div className="divide-y divide-border overflow-hidden rounded-md border border-border">
              {(mehr ? belege : belege.slice(0, ZEILEN)).map((i) => (
                <div key={i.id} className={cn(b.autoWahl && 'md:flex md:items-center')}>
                  <div className="min-w-0 flex-1"><BelegZeile inv={i} privacyMode={privat} onClick={() => navigate(`/invoices/${i.id}`)} /></div>
                  {b.autoWahl && (
                    <div className="px-4 pb-3 md:py-2 md:pl-0">
                      <Select value={b.autoWahl[i.id]} onValueChange={(w) => onAuto(i, w as AutoWahl | 'privat')}>
                        <SelectTrigger className="w-full md:w-64" aria-label={`Zuordnung für ${i.partner}`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Object.entries(AUTO_NAMEN).map(([w, name]) => <SelectItem key={w} value={w}>{name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              ))}
              {(mehr ? zeilen : zeilen.slice(0, ZEILEN)).map((z, n) => <p key={n} className="px-4 py-2.5 text-sm break-words">{verdeckt(z)}</p>)}
              {!mehr && Math.max(belege.length, zeilen.length) > ZEILEN && (
                <button type="button" onClick={() => setMehr(true)} className="w-full px-4 py-2.5 text-left text-sm text-muted-foreground hover:bg-muted/50">Alle {gesamt} zeigen</button>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {b.ziel && <Button variant="outline" size="sm" onClick={() => navigate(b.ziel!.pfad)}><ExternalLink />{b.ziel.name} öffnen</Button>}
            <Button variant="outline" size="sm" onClick={onFertig}><Check />Passt so</Button>
          </div>
        </div>
      )}
    </div>
  );
}
