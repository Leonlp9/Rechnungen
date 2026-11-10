import { useEffect, useState, useMemo } from 'react';
import { getAllInvoices, fahrtenbuch } from '@/lib/db';
import type { Invoice } from '@/types';
import { CATEGORY_LABELS } from '@/types';
import { useAppStore } from '@/store';
import { Page, Panel, Section, Stat, StatStrip, DefList, DefRow } from '@/components/ui/page';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { fmtCurrency } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { exportToSteuerberaterCsv, exportToXlsx } from '@/lib/export';
import { berechneEuer, paragraph13b, type SteuerProfil } from '@/lib/steuer/gewinn';
import { istBetriebsausgabe as zaehltAlsBetriebsausgabe } from '@/lib/steuer/kategorien';
import { berechneAnlagegueter, afaJeKategorie, AFA_METHODE_LABELS } from '@/lib/steuer/anlagen';
import { steuerRuecklage, begrenzeSonderausgaben, tarifIstGepflegt } from '@/lib/steuer/tarif';
import { werteFuer, istFortgeschrieben } from '@/lib/steuer/jahreswerte';
import { WIRKUNG_KURZ, WIRKUNG_ERKLAERUNG, regelFuer } from '@/lib/steuer/kategorien';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { useIsMobile } from '@/hooks/useIsMobile';
import { PageHeader } from '@/components/layout/PageHeader';
import { ListGroup, ListRow } from '@/components/ui/list-group';
import { FormGroup, FormRow, FIELD } from '@/components/ui/form-list';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChevronDown } from 'lucide-react';

const MONTH_NAMES = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

export default function SteuerbrichtPage() {
  const [allInvoices, setAllInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const selectedYear = useAppStore((s) => s.selectedYear);
  const setSelectedYear = useAppStore((s) => s.setSelectedYear);
  const privacyMode = useAppStore((s) => s.privacyMode);
  const isMobile = useIsMobile();
  const steuerregelung = useAppStore((s) => s.steuerregelung);
  const kmPauschale = useAppStore((s) => s.kmPauschale);
  const rechtsform = useAppStore((s) => s.rechtsform);
  const fahrzeugImBetriebsvermoegen = useAppStore((s) => s.fahrzeugImBetriebsvermoegen);
  const verheiratet = useAppStore((s) => s.verheiratet);
  const kirchensteuerSatz = useAppStore((s) => s.kirchensteuerSatz);
  const gewerbesteuerHebesatz = useAppStore((s) => s.gewerbesteuerHebesatz);
  const grundfreibetragManuell = useAppStore((s) => s.grundfreibetragManuell);
  const reiseTageVoll = useAppStore((s) => s.reiseTageVoll);
  const setReiseTageVoll = useAppStore((s) => s.setReiseTageVoll);
  const reiseTageTeil = useAppStore((s) => s.reiseTageTeil);
  const setReiseTageTeil = useAppStore((s) => s.setReiseTageTeil);

  // Fahrtenbuch km-Pauschale für das gewählte Jahr
  const [fahrtKmDienst, setFahrtKmDienst] = useState(0);

  // dataVersion: nach einem Cloud-Sync neu laden, ohne Seitenwechsel
  const dataVersion = useAppStore((s) => s.dataVersion);

  useEffect(() => {
    getAllInvoices()
      .then(setAllInvoices)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [dataVersion]);

  useEffect(() => {
    fahrtenbuch.getJahresauswertung(selectedYear, kmPauschale)
      .then((d) => setFahrtKmDienst(d.kmDienst))
      .catch(console.error);
  }, [selectedYear, kmPauschale, dataVersion]);

  const invoices = useMemo(
    () => allInvoices.filter((i) => i.year === selectedYear && i.type !== 'info'),
    [allInvoices, selectedYear]
  );

  const years = useMemo(() => {
    const ys = [...new Set(allInvoices.map((i) => i.year))].sort((a, b) => b - a);
    if (!ys.includes(new Date().getFullYear())) ys.unshift(new Date().getFullYear());
    return ys;
  }, [allInvoices]);

  // ── Die Rechnung ──
  // Alles kommt aus src/lib/steuer. Vorher stand die EÜR hier als eine Reihe
  // handgepflegter Kategorienlisten, und Dashboard und Krankenkassenseite
  // führten ihre eigenen – drei Zahlen für denselben Gewinn.
  const profil: SteuerProfil = useMemo(() => ({
    steuerregelung,
    kmPauschale,
    fahrzeugImBetriebsvermoegen,
  }), [steuerregelung, kmPauschale, fahrzeugImBetriebsvermoegen]);

  // Die Abschreibung braucht alle Jahre: Ein Gerät aus 2024 wird 2026 noch
  // abgeschrieben. Deshalb `allInvoices`, nicht die Belege des Jahres.
  const anlagegueter = useMemo(
    () => berechneAnlagegueter(allInvoices, selectedYear, steuerregelung),
    [allInvoices, selectedYear, steuerregelung],
  );
  const afaJahresgesamt = useMemo(
    () => Math.round(anlagegueter.reduce((sum, a) => sum + a.jahresAfa, 0) * 100) / 100,
    [anlagegueter],
  );
  const afaKategorien = useMemo(() => afaJeKategorie(anlagegueter), [anlagegueter]);

  const euer = useMemo(
    () => berechneEuer({
      invoices: allInvoices,
      jahr: selectedYear,
      profil,
      dienstKm: fahrtKmDienst,
      afaJahresbetrag: afaJahresgesamt,
      reiseTageVoll,
      reiseTageTeil,
      afaJeKategorie: afaKategorien,
    }),
    [allInvoices, selectedYear, profil, fahrtKmDienst, afaJahresgesamt, reiseTageVoll, reiseTageTeil, afaKategorien],
  );

  const jahreswerte = werteFuer(selectedYear);
  const grundfreibetrag = grundfreibetragManuell > 0 ? grundfreibetragManuell : jahreswerte.grundfreibetrag;

  // Die Rücklage rechnet jetzt den Tarif des § 32a EStG statt pauschaler 30 %
  // – und zieht die Sonderausgaben ab, die vorher gar nicht vorkamen.
  // Die Höchstbeträge des § 10 EStG anwenden, bevor die Rücklage gerechnet
  // wird. Roh addiert wären Spenden und sonstige Vorsorge in voller Höhe
  // abgezogen worden, obwohl beide gedeckelt sind.
  const sonderausgabenGedeckelt = useMemo(
    () => begrenzeSonderausgaben(euer.sonderausgabenRoh, selectedYear, {
      selbstaendig: true,
      gesamtbetragDerEinkuenfte: euer.gewinn,
    }),
    [euer.sonderausgabenRoh, euer.gewinn, selectedYear],
  );

  const ruecklage = useMemo(
    () => steuerRuecklage({
      jahr: selectedYear,
      gewinn: euer.gewinn,
      sonderausgaben: sonderausgabenGedeckelt.abziehbar,
      grundfreibetragManuell,
      zusammenveranlagt: verheiratet,
      kirchensteuerSatz,
      gewerblich: rechtsform === 'gewerbetreibend',
      gewerbesteuerHebesatz,
    }),
    [selectedYear, euer.gewinn, sonderausgabenGedeckelt.abziehbar, grundfreibetragManuell, verheiratet, kirchensteuerSatz, rechtsform, gewerbesteuerHebesatz],
  );

  // Namen, die der Rest der Seite schon benutzt.
  const fahrtAbsetzbar = euer.kmPauschaleBetrag;
  const einnahmen = euer.betriebseinnahmen;
  const betriebsausgabenSteuerlich = euer.betriebsausgaben;
  const betriebsausgabenCash = Math.round((
    euer.cashAusgaben - euer.sonderausgaben - euer.privat
    - euer.aussergewoehnlicheBelastungen - euer.haushaltsnaheKosten - euer.handwerkerKosten
  ) * 100) / 100;
  const gewinnSteuerlich = euer.gewinn;
  const steuerruecklage = ruecklage.ruecklage;
  const ustEinnahmen = euer.umsatzsteuer;
  const vorsteuer = euer.vorsteuer;
  const ustZahllast = euer.zahllast;
  const sonderausgaben = euer.sonderausgaben;
  const anlagevermoegen_kaufpreis = euer.anlagenZugang;
  const einnahmenByKat = euer.einnahmenNachKategorie;
  const ausgabenByKat = euer.ausgabenNachKategorie;

  // Monatliche Übersicht – Cash, damit sie zum Kontoauszug passt.
  const monthly = useMemo(() => {
    return Array.from({ length: 12 }, (_, m) => {
      const mi = invoices.filter((i) => i.month === m + 1);
      const ein = mi.filter((i) => i.type === 'einnahme').reduce((sum, i) => sum + i.brutto, 0);
      const aus = mi.filter((i) => i.type === 'ausgabe').reduce((sum, i) => sum + i.brutto, 0);
      return { label: MONTH_NAMES[m], einnahmen: ein, ausgaben: aus, saldo: ein - aus };
    });
  }, [invoices]);

  // § 13b UStG: Rechnet ein Anbieter aus dem Ausland ohne deutsche
  // Umsatzsteuer ab, schuldest du sie selbst – auch als Kleinunternehmer,
  // dann ohne Vorsteuerabzug. Vorher suchte die Seite danach bei den
  // EINNAHMEN (Kategorie „Reverse Charge"); dort schuldet aber der Kunde die
  // Steuer. Gezählt werden jetzt die Ausgaben, die am Beleg so markiert sind.
  const p13b = useMemo(() => paragraph13b(allInvoices, selectedYear), [allInvoices, selectedYear]);
  // Ausgaben ohne ausgewiesene Umsatzsteuer, die (noch) nicht markiert sind –
  // darunter stecken meist die Auslandsrechnungen.
  const ohneSteuer = useMemo(
    () => invoices.filter((i) =>
      i.type === 'ausgabe' && !i.reverse_charge && zaehltAlsBetriebsausgabe(i.category)
      && Math.abs(i.ust) < 0.005 && i.brutto > 0
      && ['software_abos', 'fremdleistungen', 'marketing', 'weiterbildung', 'kommunikation'].includes(i.category)),
    [invoices],
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  // ── Handy ──
  // Vier Tabellen mit je drei bis sechs Spalten passen auf ein Handy nicht:
  // Man las Zahlenkolonnen, die zur Hälfte abgeschnitten waren. Dieselben
  // Werte hier als Gruppenlisten – Bezeichnung links, Betrag rechts, Details
  // in der zweiten Zeile.
  if (isMobile) {
    const amount = (value: number, tone?: string) => (
      <span className={tone}>{fmtCurrency(value, privacyMode)}</span>
    );

    return (
      <div className="space-y-7">
        <PageHeader
          title="Steuer"
          subtitle={`Einnahmen-Überschuss-Rechnung ${selectedYear}`}
          actions={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1">
                  {selectedYear}
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {years.map((y) => (
                  <DropdownMenuItem key={y} onSelect={() => setSelectedYear(y)}>
                    {y}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />

        {euer.warnungen.length > 0 && (
          <ListGroup title="Prüfen">
            {euer.warnungen.map((w, i) => (
              <div key={i} data-row-body className="border-b border-border px-4 py-3 text-[15px] leading-snug last:border-b-0">{w}</div>
            ))}
          </ListGroup>
        )}

        {(p13b.belege.length > 0 || ohneSteuer.length > 0) && (
          <ListGroup
            title="Umsatzsteuer auf Leistungen aus dem Ausland"
            footer="Rechnet ein Anbieter aus dem Ausland ohne deutsche Umsatzsteuer ab, schuldest du sie selbst (§ 13b UStG) – auch als Kleinunternehmer. Markiere solche Belege im Beleg unter „Leistung aus dem Ausland“."
          >
            {p13b.belege.length > 0 && (
              <ListRow
                label="Schuldest du"
                hint={`19 % auf ${amount(p13b.bemessung)} · ${p13b.belege.length} Beleg${p13b.belege.length === 1 ? '' : 'e'}`}
                value={amount(p13b.steuer)}
                noChevron
              />
            )}
            {ohneSteuer.length > 0 && (
              <ListRow
                label="Noch zu prüfen"
                hint={`${ohneSteuer.length} Ausgabe${ohneSteuer.length === 1 ? '' : 'n'} ohne ausgewiesene Umsatzsteuer`}
                value={amount(ohneSteuer.reduce((sum, i) => sum + i.brutto, 0))}
                noChevron
              />
            )}
          </ListGroup>
        )}

        <ListGroup
          title="Ergebnis"
          footer={`Der steuerliche Gewinn ist die Zahl für die Anlage EÜR. Sonderausgaben wie die Krankenversicherung sind hier bewusst nicht abgezogen – sie mindern erst in der Einkommensteuererklärung das Einkommen.${
            istFortgeschrieben(selectedYear) ? ` Für ${selectedYear} liegen noch keine amtlichen Werte vor; gerechnet wird mit dem letzten bekannten Stand.` : ''
          }`}
        >
          <ListRow
            label="Betriebseinnahmen"
            hint={steuerregelung === 'kleinunternehmer' ? 'Ohne Umsatzsteuer – als Kleinunternehmer weist du keine aus' : 'Netto, ohne Umsatzsteuer'}
            value={amount(einnahmen, 'text-positive')}
            noChevron
          />
          <ListRow
            label="Betriebsausgaben"
            hint={
              steuerregelung === 'kleinunternehmer'
                ? `Brutto, weil kein Vorsteuerabzug besteht${anlagevermoegen_kaufpreis > 0 ? ` · Cash ${fmtCurrency(betriebsausgabenCash, privacyMode)}` : ''}`
                : anlagevermoegen_kaufpreis > 0 || fahrtAbsetzbar > 0
                  ? `Steuerlich · Cash ${fmtCurrency(betriebsausgabenCash, privacyMode)}`
                  : 'Steuerlich absetzbar'
            }
            value={amount(betriebsausgabenSteuerlich)}
            noChevron
          />
          <ListRow
            label="Steuerlicher Gewinn"
            hint="Grundlage der Einkommensteuer"
            value={amount(gewinnSteuerlich, gewinnSteuerlich >= 0 ? '' : 'text-destructive')}
            noChevron
          />
          <ListRow
            label="Steuerrücklage"
            hint={
              ruecklage.ruecklage > 0
                ? `${ruecklage.quote.toFixed(1)} % des Gewinns · Einkommensteuer nach § 32a EStG auf ${fmtCurrency(ruecklage.zvE, privacyMode)} zu versteuerndes Einkommen`
                : `Bei diesem Gewinn fällt nach Abzug der Sonderausgaben keine Einkommensteuer an (Grundfreibetrag ${fmtCurrency(grundfreibetrag, privacyMode)})`
            }
            value={amount(steuerruecklage)}
            noChevron
          />
          {ruecklage.gewerbesteuer && ruecklage.gewerbesteuer.steuer > 0 && (
            <ListRow
              label="davon Gewerbesteuer"
              hint={`${fmtCurrency(ruecklage.gewerbesteuer.steuer, privacyMode)} bei Hebesatz ${gewerbesteuerHebesatz} %, davon ${fmtCurrency(ruecklage.gewerbesteuer.anrechnung, privacyMode)} auf die Einkommensteuer angerechnet (§ 35 EStG)`}
              value={amount(ruecklage.gewerbesteuer.verbleibt)}
              noChevron
            />
          )}
        </ListGroup>

        {steuerregelung === 'regelbesteuerung' && (
          <ListGroup title="Umsatzsteuer" footer="Die Zahllast wird per Umsatzsteuervoranmeldung ans Finanzamt abgeführt.">
            <ListRow label="USt aus Einnahmen" value={amount(ustEinnahmen, 'text-positive')} noChevron />
            <ListRow label="Vorsteuer aus Ausgaben" value={amount(vorsteuer)} noChevron />
            <ListRow
              label="Zahllast"
              value={amount(ustZahllast, ustZahllast >= 0 ? 'text-warning' : 'text-positive')}
              noChevron
            />
          </ListGroup>
        )}

        <ListGroup title="Einnahmen nach Kategorie">
          {einnahmenByKat.length === 0 ? (
            <ListRow label="Keine Einnahmen" noChevron />
          ) : (
            einnahmenByKat.map((k) => (
              <ListRow
                key={k.category}
                label={CATEGORY_LABELS[k.category as keyof typeof CATEGORY_LABELS] ?? k.category}
                hint={
                  k.steuerlich === 0
                    ? regelFuer(k.category).hinweis ?? 'Kein steuerpflichtiger Gewinn'
                    : einnahmen > 0 ? `${((k.betrag / einnahmen) * 100).toFixed(1)} % der Einnahmen` : undefined
                }
                value={k.steuerlich === 0
                  ? <span className="text-[15px] text-muted-foreground">{fmtCurrency(k.betrag, privacyMode)}</span>
                  : amount(k.betrag)}
                noChevron
              />
            ))
          )}
        </ListGroup>

        {/* Drei Zustände statt zwei: Was den Gewinn mindert, was privat
            abziehbar ist, und was gar nicht wirkt. Vorher standen die
            Sonderausgaben mit vollem Betrag in derselben Spalte wie die
            Miete – als würden sie den Gewinn genauso mindern. */}
        <ListGroup
          title="Ausgaben nach Kategorie"
          footer="Rechts steht, was den Gewinn mindert. Sonderausgaben wirken erst in der Einkommensteuererklärung und stehen deshalb grau."
        >
          {ausgabenByKat.length === 0 && fahrtAbsetzbar === 0 ? (
            <ListRow label="Keine Ausgaben" noChevron />
          ) : (
            <>
              {ausgabenByKat.map((k) => {
                const isAfaCat = regelFuer(k.category).ueberAfa === true;
                const mindertGewinn = k.wirkung === 'betriebsausgabe';
                const steuerlichBetrag = k.steuerlich;
                const gekuerzt = mindertGewinn && !isAfaCat && Math.abs(k.steuerlich - k.betrag) > 0.005;
                return (
                  <ListRow
                    key={k.category}
                    label={CATEGORY_LABELS[k.category as keyof typeof CATEGORY_LABELS] ?? k.category}
                    hint={
                      isAfaCat
                        ? `Zugang ${fmtCurrency(k.betrag, privacyMode)} · rechts steht die Abschreibung ${selectedYear}`
                        : gekuerzt
                          ? `Gezahlt ${fmtCurrency(k.betrag, privacyMode)} · nur 70 % mindern den Gewinn`
                          : mindertGewinn ? undefined : WIRKUNG_ERKLAERUNG[k.wirkung]
                    }
                    value={
                      mindertGewinn
                        ? amount(steuerlichBetrag, isAfaCat || gekuerzt ? undefined : undefined)
                        : (
                          <span className="text-[15px] text-muted-foreground">
                            {WIRKUNG_KURZ[k.wirkung]}
                          </span>
                        )
                    }
                    noChevron
                  />
                );
              })}
              {fahrtAbsetzbar > 0 && (
                <ListRow
                  label="km-Pauschale"
                  hint={`${fahrtKmDienst.toFixed(0)} km × ${kmPauschale.toFixed(2).replace('.', ',')} € aus dem Fahrtenbuch`}
                  value={amount(fahrtAbsetzbar, undefined)}
                  noChevron
                />
              )}
              {euer.zahlungsgebuehren > 0 && (
                <ListRow
                  label="Gebühren der Zahlungsanbieter"
                  hint="Einbehalten, bevor das Geld ankam – trotzdem Betriebsausgabe"
                  value={amount(euer.zahlungsgebuehren, undefined)}
                  noChevron
                />
              )}
              {euer.verpflegungsmehraufwand > 0 && (
                <ListRow
                  label="Verpflegungsmehraufwand"
                  hint={`${reiseTageVoll} volle Tage × ${jahreswerte.verpflegungVollerTag} € · ${reiseTageTeil} Tage × ${jahreswerte.verpflegungTeilTag} €`}
                  value={amount(euer.verpflegungsmehraufwand, undefined)}
                  noChevron
                />
              )}
            </>
          )}
        </ListGroup>

        <FormGroup
          title="Reisetage"
          footer={`Verpflegungspauschalen nach § 9 Abs. 4a EStG: ${jahreswerte.verpflegungVollerTag} € für einen vollen Tag, ${jahreswerte.verpflegungTeilTag} € für An- und Abreisetage sowie für Tage mit mehr als acht Stunden Abwesenheit. Sie gelten ohne Beleg – die Kilometer aus dem Fahrtenbuch reichen dafür nicht, weil dort keine Uhrzeiten stehen. Nach drei Monaten an derselben Stelle entfällt die Pauschale.`}
        >
          <FormRow label="Volle Tage (24 h)">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              className={FIELD}
              value={reiseTageVoll || ''}
              onChange={(e) => setReiseTageVoll(Number(e.target.value) || 0)}
              placeholder="0"
            />
          </FormRow>
          <FormRow label="An-/Abreise, über 8 h">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              className={FIELD}
              value={reiseTageTeil || ''}
              onChange={(e) => setReiseTageTeil(Number(e.target.value) || 0)}
              placeholder="0"
            />
          </FormRow>
        </FormGroup>

        {anlagegueter.length > 0 && (
          <ListGroup
            title={`Wirtschaftsgüter ${selectedYear}`}
            footer={`Abschreibung im Jahr zusammen ${fmtCurrency(afaJahresgesamt, privacyMode)}.${
              steuerregelung === 'kleinunternehmer'
                ? ' Als Kleinunternehmer wird der Bruttobetrag abgeschrieben – die Umsatzsteuer gehört zu den Anschaffungskosten.'
                : ''
            }`}
          >
            {anlagegueter.map((a) => (
              <ListRow
                key={a.invoice.id}
                label={a.invoice.description || a.invoice.partner || 'Wirtschaftsgut'}
                hint={`${a.assetLabel} · ${AFA_METHODE_LABELS[a.methode]}${a.nutzungsdauer > 1 ? ` · ${a.nutzungsdauer} Jahre` : ''}${
                  a.degressivMoeglich && a.methode === 'degressiv' ? ` · linear wären ${fmtCurrency(a.linearImJahr, privacyMode)}` : ''
                }`}
                value={a.jahresAfa > 0 ? amount(a.jahresAfa, undefined) : <span>—</span>}
                noChevron
              />
            ))}
          </ListGroup>
        )}

        {(euer.haushaltsnaheKosten > 0 || euer.handwerkerKosten > 0 || euer.aussergewoehnlicheBelastungen > 0) && (
          <ListGroup
            title="Privat abziehbar"
            footer="Diese Posten hängen am privaten Einkommen und stehen jedem zu – auch Selbständigen. Sie mindern nicht den Gewinn, sondern die Steuer selbst (§ 35a) beziehungsweise das Einkommen (§ 33)."
          >
            {euer.haushaltsnaheKosten > 0 && (
              <ListRow
                label="Haushaltsnahe Dienstleistungen"
                hint={`20 % davon gehen direkt von der Steuer ab, höchstens ${fmtCurrency(jahreswerte.haushaltsnahMax * jahreswerte.paragraf35aSatz, privacyMode)}`}
                value={amount(Math.min(euer.haushaltsnaheKosten, jahreswerte.haushaltsnahMax) * jahreswerte.paragraf35aSatz, 'text-positive')}
                noChevron
              />
            )}
            {euer.handwerkerKosten > 0 && (
              <ListRow
                label="Handwerkerleistungen"
                hint={`Nur der Arbeitsanteil, höchstens ${fmtCurrency(jahreswerte.handwerkerMax * jahreswerte.paragraf35aSatz, privacyMode)} Ermäßigung`}
                value={amount(Math.min(euer.handwerkerKosten, jahreswerte.handwerkerMax) * jahreswerte.paragraf35aSatz, 'text-positive')}
                noChevron
              />
            )}
            {euer.aussergewoehnlicheBelastungen > 0 && (
              <ListRow
                label="Außergewöhnliche Belastungen"
                hint="Wirken erst über der zumutbaren Belastung (§ 33 EStG)"
                value={amount(euer.aussergewoehnlicheBelastungen)}
                noChevron
              />
            )}
          </ListGroup>
        )}

        {sonderausgaben > 0 && (
          <ListGroup
            title="Sonderausgaben"
            footer="Kranken- und Pflegeversicherung, Altersvorsorge und Spenden mindern nicht den Gewinn, sondern erst in der Einkommensteuererklärung das zu versteuernde Einkommen."
          >
            <ListRow label="Privat absetzbar" value={amount(sonderausgaben)} noChevron />
          </ListGroup>
        )}

        <ListGroup title={`Monatlich ${selectedYear}`}>
          {monthly.map((m) => {
            const leer = m.einnahmen === 0 && m.ausgaben === 0;
            return (
              <ListRow
                key={m.label}
                label={m.label}
                hint={
                  leer
                    ? 'Keine Buchungen'
                    : `+${fmtCurrency(m.einnahmen, privacyMode)} · −${fmtCurrency(m.ausgaben, privacyMode)}`
                }
                value={leer ? <span>—</span> : amount(m.saldo, m.saldo >= 0 ? 'text-positive' : 'text-destructive')}
                noChevron
              />
            );
          })}
        </ListGroup>

        <ListGroup title="Export">
          <ListRow
            tint="green"
            icon={<Download />}
            label="Als Excel-Datei"
            hint="Alle Buchungen des Jahres"
            noChevron
            onClick={async () => {
              try { await exportToXlsx(invoices, selectedYear); toast.success('Excel-Export erstellt'); }
              catch (e) { toast.error('Export fehlgeschlagen: ' + (e as Error).message); }
            }}
          />
          <ListRow
            tint="blue"
            icon={<Download />}
            label="Buchungen als CSV"
            hint="Für die Steuerkanzlei – kein fertiger DATEV-Stapel"
            noChevron
            onClick={async () => {
              try { await exportToSteuerberaterCsv(invoices, selectedYear); toast.success('Buchungs-CSV erstellt'); }
              catch (e) { toast.error('Export fehlgeschlagen: ' + (e as Error).message); }
            }}
          />
        </ListGroup>

        <p className="px-4 text-[13px] leading-snug text-muted-foreground">
          Diese Auswertung dient der Orientierung und ersetzt keine Steuerberatung. Die Abschreibung beruht
          auf automatisch erkannten Wirtschaftsgut-Typen und typischen Nutzungsdauern. Die EÜR ist eine
          Anlage zur Einkommensteuererklärung und muss elektronisch übermittelt werden.
        </p>
      </div>
    );
  }

  // ── Rechner ──
  // Die Seite liest sich von oben nach unten wie die Rechnung selbst:
  // Ergebnis, dann wie es entsteht (Einnahmen, Ausgaben, Pauschalen), dann die
  // Abschreibungen und der Verlauf. Vorher standen dieselben Angaben in neun
  // gleich aussehenden Karten nebeneinander.
  const geld = (n: number) => fmtCurrency(n, privacyMode);
  const kategorieName = (c: string) => CATEGORY_LABELS[c as keyof typeof CATEGORY_LABELS] ?? c;
  const exportieren = async (art: 'xlsx' | 'csv') => {
    try {
      if (art === 'xlsx') await exportToXlsx(invoices, selectedYear);
      else await exportToSteuerberaterCsv(invoices, selectedYear);
      toast.success(art === 'xlsx' ? 'Excel-Datei gespeichert' : 'Buchungsliste gespeichert');
    } catch (e) {
      toast.error('Der Export hat nicht geklappt: ' + (e as Error).message);
    }
  };

  return (
    <Page>
      <PageHeader
        title="Steuer"
        subtitle={`Einnahmen-Überschuss-Rechnung ${selectedYear} – die Anlage EÜR zur Einkommensteuererklärung`}
        actions={
          <>
            <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}>
              <SelectTrigger className="w-24" aria-label="Jahr"><SelectValue /></SelectTrigger>
              <SelectContent>
                {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline"><Download className="h-4 w-4" />Exportieren</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuItem onSelect={() => void exportieren('xlsx')}>Alle Belege als Excel-Datei</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void exportieren('csv')}>Buchungsliste für die Steuerberatung (CSV)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <StatStrip>
        <Stat label="Einnahmen" value={geld(einnahmen)} tone="positive" />
        <Stat
          label="Ausgaben"
          value={geld(betriebsausgabenSteuerlich)}
          hint={afaJahresgesamt > 0 ? `davon ${geld(afaJahresgesamt)} Abschreibung` : undefined}
        />
        <Stat
          label="Gewinn"
          value={geld(gewinnSteuerlich)}
          tone={gewinnSteuerlich < 0 ? 'negative' : undefined}
          hint="Einnahmen minus Ausgaben"
        />
        <Stat
          label="Für die Steuer zurücklegen"
          value={geld(steuerruecklage)}
          hint={
            ruecklage.ruecklage > 0
              ? `${ruecklage.quote.toFixed(1).replace('.', ',')} % vom Gewinn`
              : `unter dem Grundfreibetrag von ${geld(grundfreibetrag)}`
          }
          info={<InfoTooltip text={`Einkommensteuer nach dem Tarif für ${selectedYear}, dazu Solidaritätszuschlag${kirchensteuerSatz > 0 ? ' und Kirchensteuer' : ''}. Kranken- und Pflegeversicherung sind vorher abgezogen. Eine Schätzung – der Bescheid kann abweichen.`} side="top" />}
        />
      </StatStrip>

      {!tarifIstGepflegt(selectedYear) && (
        <p className="text-[13px] text-warning">
          Für {selectedYear} liegt noch kein amtlicher Steuertarif vor – gerechnet ist mit dem letzten bekannten.
        </p>
      )}

      {/* Was man wissen muss, bevor man die Zahlen weiterreicht. */}
      {(euer.warnungen.length > 0 || ohneSteuer.length > 0) && (
        <Section title="Bitte prüfen">
          <Panel className="divide-y divide-border border-l-2 border-l-warning">
            {euer.warnungen.map((w, i) => (
              <p key={i} className="px-4 py-3 text-sm leading-relaxed">{w}</p>
            ))}
            {ohneSteuer.length > 0 && (
              <p className="px-4 py-3 text-sm leading-relaxed">
                <span className="font-medium">
                  {ohneSteuer.length} {ohneSteuer.length === 1 ? 'Ausgabe' : 'Ausgaben'} ohne ausgewiesene Umsatzsteuer
                  ({geld(ohneSteuer.reduce((sum, i) => sum + i.brutto, 0))}).
                </span>{' '}
                Stammen sie von Anbietern aus dem Ausland, schuldest du die Umsatzsteuer selbst (§ 13b UStG) –
                auch als Kleinunternehmer. Öffne den Beleg und schalte „Leistung aus dem Ausland“ ein; inländische
                Kleinunternehmer und Zahlungsbelege betrifft das nicht.
              </p>
            )}
          </Panel>
        </Section>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* ── Die Rechnung ── */}
        <Section title="So entsteht der Gewinn">
          <Panel>
            <DefList>
              <div className="bg-muted/50 px-4 py-2 text-[13px] font-medium text-muted-foreground">Einnahmen</div>
              {einnahmenByKat.map((k) => (
                <DefRow
                  key={k.category}
                  label={kategorieName(k.category)}
                  hint={k.steuerlich === 0 ? 'zählt nicht zum Gewinn' : undefined}
                  value={geld(k.betrag)}
                />
              ))}
              {einnahmenByKat.length === 0 && <DefRow label="Keine Einnahmen" value="—" />}
              <DefRow strong label="Summe Einnahmen" value={geld(einnahmen)} />

              <div className="bg-muted/50 px-4 py-2 text-[13px] font-medium text-muted-foreground">Ausgaben</div>
              {ausgabenByKat.map((k) => {
                const ueberAfa = regelFuer(k.category).ueberAfa === true;
                const mindertGewinn = k.wirkung === 'betriebsausgabe';
                const gekuerzt = mindertGewinn && !ueberAfa && Math.abs(k.steuerlich - k.betrag) > 0.005;
                return (
                  <DefRow
                    key={k.category}
                    label={kategorieName(k.category)}
                    hint={
                      !mindertGewinn
                        ? `${geld(k.betrag)} gezahlt – ${WIRKUNG_ERKLAERUNG[k.wirkung]}`
                        : ueberAfa
                          ? `${geld(k.betrag)} gezahlt, verteilt über die Nutzungsdauer`
                          : gekuerzt
                            ? `${geld(k.betrag)} gezahlt, davon 70 % abziehbar`
                            : undefined
                    }
                    value={mindertGewinn ? geld(k.steuerlich) : <span className="text-muted-foreground">{WIRKUNG_KURZ[k.wirkung]}</span>}
                  />
                );
              })}
              {fahrtAbsetzbar > 0 && (
                <DefRow
                  label="Kilometerpauschale"
                  hint={`${fahrtKmDienst.toFixed(0)} km aus dem Fahrtenbuch × ${kmPauschale.toFixed(2).replace('.', ',')} €`}
                  value={geld(fahrtAbsetzbar)}
                />
              )}
              {euer.verpflegungsmehraufwand > 0 && (
                <DefRow
                  label="Verpflegung auf Reisen"
                  hint={`${reiseTageVoll} volle Tage, ${reiseTageTeil} An- und Abreisetage`}
                  value={geld(euer.verpflegungsmehraufwand)}
                />
              )}
              {euer.zahlungsgebuehren > 0 && (
                <DefRow label="Gebühren der Zahlungsanbieter" hint="von Auszahlungen einbehalten" value={geld(euer.zahlungsgebuehren)} />
              )}
              {ausgabenByKat.length === 0 && fahrtAbsetzbar <= 0 && <DefRow label="Keine Ausgaben" value="—" />}
              <DefRow strong label="Summe Ausgaben" value={geld(betriebsausgabenSteuerlich)} />

              <div className="flex items-center gap-4 bg-muted/50 px-4 py-3.5">
                <span className="flex-1 text-[15px] font-semibold">Gewinn {selectedYear}</span>
                <span data-numeric className={cn('text-lg font-semibold', gewinnSteuerlich < 0 && 'text-destructive')}>{geld(gewinnSteuerlich)}</span>
              </div>
            </DefList>
          </Panel>
        </Section>

        <div className="space-y-8">
          {/* Verpflegung – ohne Beleg, deshalb von Hand gezählt. */}
          <Section
            title="Reisetage"
            description="Das Fahrtenbuch kennt nur Kilometer, keine Uhrzeiten. Trag die Tage hier ein, sonst bleibt die Pauschale liegen."
          >
            <Panel className="divide-y divide-border">
              <label className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 text-sm">
                  Ganze Tage
                  <span className="block text-[13px] text-muted-foreground">24 Stunden unterwegs, je {jahreswerte.verpflegungVollerTag} €</span>
                </span>
                <Input
                  type="number"
                  min={0}
                  className="w-20 text-right"
                  value={reiseTageVoll || ''}
                  onChange={(e) => setReiseTageVoll(Number(e.target.value) || 0)}
                  placeholder="0"
                />
              </label>
              <label className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 text-sm">
                  An- und Abreisetage
                  <span className="block text-[13px] text-muted-foreground">oder über 8 Stunden, je {jahreswerte.verpflegungTeilTag} €</span>
                </span>
                <Input
                  type="number"
                  min={0}
                  className="w-20 text-right"
                  value={reiseTageTeil || ''}
                  onChange={(e) => setReiseTageTeil(Number(e.target.value) || 0)}
                  placeholder="0"
                />
              </label>
            </Panel>
          </Section>

          {sonderausgaben > 0 && (
            <Section
              title="Sonderausgaben"
              description="Kranken- und Pflegeversicherung, Altersvorsorge, Spenden. Sie mindern nicht den Gewinn, sondern in der Steuererklärung das zu versteuernde Einkommen."
            >
              <Panel>
                <DefRow strong label="Summe" value={geld(sonderausgaben)} />
              </Panel>
            </Section>
          )}

          {p13b.belege.length > 0 && (
            <Section
              title="Umsatzsteuer nach § 13b"
              description="Auf Leistungen aus dem Ausland. Sie wird mit einer Voranmeldung für das jeweilige Quartal gemeldet und gezahlt."
            >
              <Panel>
                <DefList>
                  {p13b.jeQuartal.map((q) => (
                    <DefRow
                      key={q.quartal}
                      label={`${q.quartal}. Quartal`}
                      hint={`19 % auf ${geld(q.bemessung)}`}
                      value={geld(q.steuer)}
                    />
                  ))}
                  <DefRow strong label="Schuldest du" value={geld(p13b.steuer)} />
                </DefList>
              </Panel>
            </Section>
          )}

          {steuerregelung === 'regelbesteuerung' && (
            <Section title="Umsatzsteuer">
              <Panel>
                <DefList>
                  <DefRow label="Eingenommen" hint="aus deinen Rechnungen" value={geld(ustEinnahmen)} />
                  <DefRow label="Vorsteuer" hint="in deinen Einkäufen gezahlt" value={geld(vorsteuer)} />
                  <DefRow strong label={ustZahllast >= 0 ? 'An das Finanzamt' : 'Erstattung'} value={geld(Math.abs(ustZahllast))} />
                </DefList>
              </Panel>
            </Section>
          )}
        </div>
      </div>

      {/* ── Wirtschaftsgüter ── */}
      {anlagegueter.length > 0 && (
        <Section
          title="Anschaffungen und Abschreibung"
          description={
            `${geld(afaJahresgesamt)} Abschreibung in ${selectedYear}`
            + (anlagevermoegen_kaufpreis > 0 ? ` · ${geld(anlagevermoegen_kaufpreis)} neu angeschafft` : '')
            + (steuerregelung === 'kleinunternehmer' ? ' · abgeschrieben wird der Bruttobetrag' : '')
          }
        >
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Gegenstand</TableHead>
                  <TableHead>Art</TableHead>
                  <TableHead>
                    <span className="flex items-center gap-1">
                      Methode
                      <InfoTooltip text={`Sofortabzug bis ${jahreswerte.gwgSofortGrenze} € netto. Sonst wird der Betrag über die Nutzungsdauer verteilt – gleichmäßig (linear) oder anfangs stärker (degressiv).`} side="top" />
                    </span>
                  </TableHead>
                  <TableHead className="text-right">Jahre</TableHead>
                  <TableHead className="text-right">Kaufpreis</TableHead>
                  <TableHead className="text-right">In {selectedYear}</TableHead>
                  <TableHead className="text-right">Restwert</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {anlagegueter.map((a) => (
                  <TableRow key={a.invoice.id}>
                    <TableCell className="max-w-[360px] whitespace-normal">
                      <div className="truncate font-medium">{a.invoice.description || '—'}</div>
                      <div className="truncate text-[13px] text-muted-foreground">
                        {a.invoice.partner} · {new Date(a.invoice.date).toLocaleDateString('de-DE')}
                      </div>
                      {a.hinweis && <div className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{a.hinweis}</div>}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{a.assetLabel}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {AFA_METHODE_LABELS[a.methode]}
                      {a.methode === 'degressiv' && a.linearImJahr > 0 && (
                        <div className="text-[13px]">linear wären {geld(a.linearImJahr)}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{a.nutzungsdauer}</TableCell>
                    <TableCell className="text-right">
                      {geld(a.bemessung)}
                      {Math.abs(a.bemessung - a.pruefBetrag) > 0.005 && (
                        <div className="text-[13px] text-muted-foreground">netto {geld(a.pruefBetrag)}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {a.jahresAfa > 0 ? geld(a.jahresAfa) : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{geld(a.restbuchwert)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
          <p className="text-[13px] text-muted-foreground">
            Art und Nutzungsdauer werden aus der Beschreibung des Belegs erkannt. Stimmt eine Zeile nicht, ändere die Beschreibung im Beleg.
          </p>
        </Section>
      )}

      {/* ── Monate ── */}
      <Section title={`Monate ${selectedYear}`} description="Nach Belegdatum. Anschaffungen stehen hier mit dem vollen Kaufpreis im Monat des Kaufs.">
        <Panel>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Monat</TableHead>
                <TableHead className="text-right">Einnahmen</TableHead>
                <TableHead className="text-right">Ausgaben</TableHead>
                <TableHead className="text-right">Übrig</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {monthly.map((m) => {
                const leer = m.einnahmen <= 0 && m.ausgaben <= 0;
                return (
                  <TableRow key={m.label} className={leer ? 'text-muted-foreground' : undefined}>
                    <TableCell>{m.label}</TableCell>
                    <TableCell className="text-right">{m.einnahmen > 0 ? geld(m.einnahmen) : '—'}</TableCell>
                    <TableCell className="text-right">{m.ausgaben > 0 ? geld(m.ausgaben) : '—'}</TableCell>
                    <TableCell className={cn('text-right font-medium', !leer && m.saldo < 0 && 'text-destructive')}>
                      {leer ? '—' : geld(m.saldo)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Panel>
      </Section>

      <p className="max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
        Diese Auswertung hilft dir beim Überblick und bei der Vorbereitung. Sie ersetzt keine Steuerberatung.
        Die Anlage EÜR wird elektronisch über ELSTER abgegeben.
      </p>
    </Page>
  );
}
