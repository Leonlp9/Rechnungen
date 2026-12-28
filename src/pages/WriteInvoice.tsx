// ─── Rechnung schreiben ──────────────────────────────────────────────────────
//
// Die alte Fassung war ein Konfigurationsdialog, keine Rechnung: Alle Felder
// kamen generisch aus `template.variables` und standen als eine endlose Kolonne
// aus Beschriftung und Eingabe in einer 220 Pixel schmalen Spalte – Absender,
// Empfänger, Nummer und Steuerhinweis gleich gewichtet, ohne Reihenfolge und
// ohne Zusammenhang. Auf dem Handy gab es diese Fassung ebenfalls, nur eben auf
// 375 Pixeln, samt Vorschau daneben.
//
// Hier ist die Seite nach der Frage gebaut, in welcher Reihenfolge man eine
// Rechnung tatsächlich schreibt: erst an wen, dann die Eckdaten, dann was man
// geleistet hat, zuletzt die Texte. Vier Abschnitte, aufklappbar, mit dem
// Wichtigsten offen. Die Absenderangaben stehen gar nicht mehr im Formular –
// sie kommen aus den Einstellungen und sind nur noch ein Hinweis mit Verweis.
//
// Vorschau und PDF kommen aus demselben Layout (`layoutRechnung`), es kann also
// nichts auseinanderlaufen. Auf dem Handy ist die Vorschau bewusst nicht
// dauerhaft sichtbar: Auf 375 Pixeln bliebe sonst für die Eingabe nichts übrig.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  ChevronDown, ChevronLeft, ChevronRight, Eye, FileDown, GripVertical,
  Check, Minus, Plus, RotateCcw, Settings2, Trash2, Users,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ListGroup, ListRow } from '@/components/ui/list-group';
import { FIELD, FormFullRow, FormGroup, FormRow } from '@/components/ui/form-list';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageActions } from '@/components/layout/Topbar';
import { PageHeader } from '@/components/layout/PageHeader';
import { ProjectSelector } from '@/components/projects/ProjectSelector';
import { Blattvorschau } from '@/components/rechnung/Blattvorschau';
import { useKneifzoom } from '@/components/rechnung/useKneifzoom';
import { AlertTriangle, Info, ShieldCheck } from 'lucide-react';
import { Pruefbericht } from '@/components/rechnung/Pruefbericht';
import { pruefeRechnung, sortiere, zaehle, type Befund, type PruefEingabe } from '@/lib/rechnung/pruefung';
import { kiBereit, kiSchluesselDa, pruefeMitKi } from '@/lib/rechnung/kipruefung';

import { useIsMobile } from '@/hooks/useIsMobile';
import { useAppStore } from '@/store';
import { useVorlagenStore } from '@/store/vorlagenStore';
import { fuelle, layoutRechnung, zeilenBetrag, type Seite } from '@/lib/rechnung/layout';
import { pdfBytes } from '@/lib/rechnung/pdf';
import { A4_BREITE, type PositionsSpalte, type Rechnungsvorlage } from '@/types/rechnungsvorlage';
import type { LineItem } from '@/types/template';
import {
  customers, merkeRechnungsnummer, getAllInvoices, getSetting, insertInvoice,
  isInvoiceNumberUnique, peekNextInvoiceNumber, type Customer,
} from '@/lib/db';
import {
  bekannteLeistungen, hatInhalt, ladeEntwurf, ladeVerlauf, letzteAn, merkeRechnung,
  speichereEntwurf, verwerfeEntwurf, type VerlaufEintrag,
} from '@/lib/rechnung/entwurf';
import { copyPdfToAppData } from '@/lib/pdf';
import { saveXRechnungToAppData } from '@/lib/xrechnung';
import { cn } from '@/lib/utils';

// ─── Kleinkram ───────────────────────────────────────────────────────────────

const euro = (n: number) =>
  n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

/** Deutsche Zahleneingabe („1.234,50") in eine Zahl. */
function parseZahl(text: string): number {
  const n = Number.parseFloat(text.replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

const heute = () => format(new Date(), 'dd.MM.yyyy');

function inTagen(tage: number): string {
  const d = new Date();
  d.setDate(d.getDate() + tage);
  return format(d, 'dd.MM.yyyy');
}

/** „01.11.2026" plus 14 Tage → „15.11.2026". Leer, wenn das Datum nicht lesbar ist. */
function plusTage(deutsch: string, tage: number): string {
  const t = (deutsch ?? '').trim().split('.');
  if (t.length !== 3 || t[2].length !== 4) return '';
  const d = new Date(Number(t[2]), Number(t[1]) - 1, Number(t[0]));
  if (Number.isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + tage);
  return format(d, 'dd.MM.yyyy');
}

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** „Oktober 2026" für den laufenden (0) oder vorigen (-1) Monat. */
function monatsname(versatz: number): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + versatz);
  return `${MONATE[d.getMonth()]} ${d.getFullYear()}`;
}

const zahlungstext = (tage: number) =>
  tage > 0 ? `Zahlbar innerhalb von ${tage} Tagen ohne Abzug.` : 'Zahlbar sofort ohne Abzug.';

/** Der Standardtext in einer seiner Fassungen – nur der wird automatisch nachgezogen. */
const istStandardZahlungstext = (text: string) =>
  text.trim() === '' || /^Zahlbar (innerhalb von \d+ Tagen|sofort) ohne Abzug\.$/.test(text.trim());

/** „31.12.2026" → „2026-12-31". Fällt auf heute zurück, wenn nichts Gültiges dasteht. */
function isoDatum(deutsch: string): string {
  const t = (deutsch ?? '').split('.');
  if (t.length === 3 && t[2].length === 4) {
    return `${t[2]}-${t[1].padStart(2, '0')}-${t[0].padStart(2, '0')}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function neuePosition(): LineItem {
  return {
    id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    description: '',
    quantity: 1,
    // Ohne Einheit, nicht mit „Std." vorbelegt: Die Spalte erscheint auf dem
    // Blatt nur, wenn wirklich eine dasteht – sonst trüge jede Rechnung eine
    // Einheit, die nie jemand gewollt hat. Als Platzhalter steht sie trotzdem
    // im Feld, damit man sieht, was dort hingehört.
    unit: '',
    unitPrice: 0,
    parentGroupId: null,
  };
}

/**
 * Ergänzt die Spalten der Positionstabelle um Einheit und Rabatt, sobald in den
 * Positionen etwas steht, das sonst unter den Tisch fiele. Die Reihenfolge ist
 * fest vorgegeben, damit die Einheit hinter der Menge landet und der Rabatt vor
 * dem Betrag – egal, in welcher Reihenfolge die Vorlage ihre Spalten führt.
 */
function mitSpalten(
  spalten: PositionsSpalte[],
  braucht: { einheit: boolean; rabatt: boolean },
): PositionsSpalte[] {
  const reihenfolge: PositionsSpalte[] = [
    'pos', 'beschreibung', 'menge', 'einheit', 'einzelpreis', 'rabatt', 'betrag',
  ];
  const gewuenscht = new Set(spalten);
  if (braucht.einheit) gewuenscht.add('einheit');
  if (braucht.rabatt) gewuenscht.add('rabatt');
  // Nur ergänzen, nie umsortieren, was die Vorlage schon hatte: Eine Vorlage
  // ohne Mengenspalte soll auch keine bekommen.
  return reihenfolge.filter((s) => gewuenscht.has(s));
}

/** Die Profilschlüssel aus der Tabelle `settings`, die auf der Rechnung landen. */
const PROFIL_SCHLUESSEL = [
  'profile_name', 'profile_address', 'profile_street', 'profile_zip', 'profile_city',
  'profile_country', 'profile_email', 'profile_phone', 'profile_tax_number',
  'profile_w_idnr', 'profile_vat_id', 'profile_finanzamt', 'profile_iban', 'profile_bic',
] as const;

/**
 * Aus dem Profil werden die `sender_*`-Felder, die das Layout kennt. Diese
 * Angaben stehen bewusst nicht mehr im Formular: Sie ändern sich einmal im Jahr,
 * standen aber als zehn Eingabefelder direkt neben dem Empfänger und haben den
 * Blick von dem weggezogen, was an dieser Rechnung neu ist.
 */
function absenderFelder(p: Record<string, string>): Record<string, string> {
  // Die Einzelfelder haben Vorrang, sobald sie vollstaendig sind.
  //
  // Vorher gewann das einzeilige Feld `profile_address`, und genau daran ist
  // eine ausgelieferte Rechnung gescheitert: Dort stand "Im Orot 10, Datteln",
  // waehrend `profile_zip` sauber auf 45711 gepflegt war. Die Postleitzahl fiel
  // damit aus Absenderzeile und Fusszeile heraus – und § 14 Abs. 4 Nr. 1 UStG
  // verlangt die VOLLSTAENDIGE Anschrift. Die Vorschau im Vorlagen-Baukasten
  // hat es uebrigens schon immer andersherum gemacht, die beiden Seiten zeigten
  // also verschiedene Adressen.
  //
  // Unvollstaendige Einzelfelder stechen den Freitext nicht aus: Wer nur dort
  // etwas gepflegt hat, soll es weiter sehen.
  const einzeln = [p.profile_street, p.profile_zip, p.profile_city].map((x) => x?.trim() ?? '');
  const anschrift = einzeln.every(Boolean)
    ? `${einzeln[0]}, ${einzeln[1]} ${einzeln[2]}`
    : p.profile_address?.trim() ||
      [p.profile_street, [p.profile_zip, p.profile_city].filter(Boolean).join(' ')]
        .filter(Boolean)
        .join(', ');
  return {
    sender_name: p.profile_name ?? '',
    sender_address: anschrift,
    sender_email: p.profile_email ?? '',
    sender_phone: p.profile_phone ?? '',
    sender_tax_number: p.profile_tax_number ?? '',
    sender_w_idnr: p.profile_w_idnr ?? '',
    sender_vat_id: p.profile_vat_id ?? '',
    sender_finanzamt: p.profile_finanzamt ?? '',
    sender_iban: p.profile_iban ?? '',
    sender_bic: p.profile_bic ?? '',
  };
}

// ─── Zahlenfeld ──────────────────────────────────────────────────────────────
//
// Zahlen als Text zu führen, solange jemand tippt, ist der einzige Weg, bei dem
// „1," nicht sofort wieder zu „1" wird. Beim Verlassen des Feldes übernimmt
// wieder die formatierte Zahl.

interface ZahlFeldProps extends Omit<React.ComponentProps<'input'>, 'value' | 'onChange'> {
  wert: number;
  onWert: (n: number) => void;
  /** Feste Nachkommastellen in der Anzeige; ohne Angabe bis zu zwei. */
  nachkomma?: number;
}

function ZahlFeld({ wert, onWert, nachkomma, ...rest }: ZahlFeldProps) {
  const [roh, setRoh] = useState<string | null>(null);
  const anzeige =
    roh ??
    (wert === 0
      ? ''
      : wert.toLocaleString('de-DE', {
        minimumFractionDigits: nachkomma ?? 0,
        maximumFractionDigits: nachkomma ?? 2,
      }));

  return (
    <Input
      inputMode="decimal"
      {...rest}
      value={anzeige}
      onChange={(e) => { setRoh(e.target.value); onWert(parseZahl(e.target.value)); }}
      onFocus={(e) => { setRoh(e.target.value); e.currentTarget.select(); }}
      onBlur={() => setRoh(null)}
    />
  );
}

// ─── Positionstabelle (Desktop) ──────────────────────────────────────────────

/**
 * Spaltenraster – Kopfzeile und Zeilen teilen es sich, sonst verrutscht alles.
 *
 * Die Beschreibung ist `minmax(0,1fr)` und nicht `minmax(96px,1fr)`: Mit einer
 * festen Mindestbreite war die Tabelle breiter als die Eingabespalte und bekam
 * einen waagerechten Rollbalken – ausgerechnet der Betrag stand dann außerhalb
 * des Sichtfelds. Lieber schrumpft die Beschreibung, sie scrollt in sich selbst.
 *
 * Die festen Spalten sind so knapp bemessen, wie ihr längster zu erwartender
 * Wert es zulässt („12.500,00 €" im Betrag), damit für die Beschreibung möglichst
 * viel übrig bleibt – sie ist die einzige Spalte, in der man wirklich schreibt.
 */
// Die Spalten selbst stehen in App.css (.pos-raster): Ist die Eingabespalte
// schmal, rutscht die Beschreibung in eine eigene Zeile über die Zahlen –
// sonst blieben für sie nur ein paar Buchstaben Platz.
const RASTER_EINFACH = 'pos-raster';
const RASTER_ERWEITERT = 'pos-raster pos-raster-erweitert';

/** Zellen sind Eingabefelder und sehen auch so aus. */
const ZELLE = 'h-8 px-2';

interface ZeileProps {
  position: LineItem;
  nummer: number;
  /** Mit den Spalten Einheit und Rabatt */
  erweitert: boolean;
  aendern: (patch: Partial<LineItem>) => void;
  loeschen: () => void;
  tasten: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

function PositionsZeile({ position, nummer, erweitert, aendern, loeschen, tasten }: ZeileProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: position.id });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        erweitert ? RASTER_ERWEITERT : RASTER_EINFACH,
        'group px-2 py-1.5',
        isDragging && 'relative z-10 rounded-md bg-accent shadow-sm',
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        title="Ziehen, um die Reihenfolge zu ändern"
        aria-label={`Position ${nummer} verschieben`}
        className="flex h-8 w-[18px] cursor-grab items-center justify-center text-muted-foreground/40 transition-colors group-hover:text-muted-foreground active:cursor-grabbing"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <Input
        data-zelle
        data-zelle-erste
        value={position.description}
        onChange={(e) => aendern({ description: e.target.value })}
        onKeyDown={tasten}
        list="rechnung-leistungen"
        placeholder={nummer === 1 ? 'Was hast du geleistet?' : 'Weitere Leistung'}
        aria-label={`Beschreibung Position ${nummer}`}
        className={cn(ZELLE, 'pos-text')}
      />
      <ZahlFeld
        data-zelle
        wert={position.quantity}
        onWert={(n) => aendern({ quantity: n })}
        onKeyDown={tasten}
        placeholder="1"
        aria-label="Menge"
        className={cn(ZELLE, 'pos-menge text-right')}
      />
      {erweitert && (
        <Input
          data-zelle
          value={position.unit ?? ''}
          onChange={(e) => aendern({ unit: e.target.value })}
          onKeyDown={tasten}
          placeholder="Std."
          aria-label="Einheit"
          className={ZELLE}
        />
      )}
      <ZahlFeld
        data-zelle
        wert={position.unitPrice}
        onWert={(n) => aendern({ unitPrice: n })}
        onKeyDown={tasten}
        nachkomma={2}
        placeholder="0,00"
        aria-label="Einzelpreis"
        className={cn(ZELLE, 'text-right')}
      />
      {erweitert && (
        <ZahlFeld
          data-zelle
          wert={position.discount ?? 0}
          onWert={(n) => aendern({ discount: n })}
          onKeyDown={tasten}
          placeholder="0"
          aria-label="Rabatt in Prozent"
          className={cn(ZELLE, 'text-right')}
        />
      )}
      <span data-numeric className="truncate text-right text-sm">
        {euro(zeilenBetrag(position))}
      </span>
      <button
        type="button"
        onClick={loeschen}
        title="Position löschen"
        aria-label={`Position ${nummer} löschen`}
        className="pos-weg flex h-8 w-7 items-center justify-center rounded-md text-muted-foreground/50 transition-colors hover:bg-destructive/10 hover:text-destructive"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

// ─── Positionskarte (Handy) ──────────────────────────────────────────────────
//
// Eine Tabelle mit sieben Spalten ist auf einem Telefon nicht zu bedienen.
// Dieselbe Position hier als Karte: Beschreibung groß, darunter die Rechnung
// „Menge × Preis = Betrag" in einer Zeile, Einheit und Rabatt hinter einem
// Aufklapper – die braucht man selten.

function PositionsKarte({
  position, nummer, aendern, loeschen,
}: {
  position: LineItem;
  nummer: number;
  aendern: (patch: Partial<LineItem>) => void;
  loeschen: () => void;
}) {
  const [offen, setOffen] = useState(false);

  return (
    <div className="rounded-xl bg-card p-3">
      <div className="flex items-start gap-2">
        <span className="mt-1 w-5 shrink-0 text-sm tabular-nums text-muted-foreground">{nummer}.</span>
        <textarea
          rows={1}
          value={position.description}
          onChange={(e) => aendern({ description: e.target.value })}
          placeholder="Was hast du geleistet?"
          className="min-h-[26px] w-full resize-none bg-transparent text-[17px] leading-snug font-medium outline-none placeholder:text-muted-foreground/60"
        />
        <button
          type="button"
          onClick={loeschen}
          className="-mr-1 shrink-0 p-1 text-muted-foreground active:opacity-60"
          aria-label={`Position ${nummer} löschen`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2 flex items-center gap-1.5 pl-7 text-[15px]">
        <ZahlFeld
          wert={position.quantity}
          onWert={(n) => aendern({ quantity: n })}
          placeholder="1"
          className="h-9 w-16 text-center text-[15px]"
        />
        <span className="text-muted-foreground">×</span>
        <ZahlFeld
          wert={position.unitPrice}
          onWert={(n) => aendern({ unitPrice: n })}
          nachkomma={2}
          placeholder="0,00"
          className="h-9 w-24 text-right text-[15px]"
        />
        <span className="ml-auto text-[17px] font-semibold tabular-nums">{euro(zeilenBetrag(position))}</span>
      </div>

      {offen && (
        <div className="mt-2 flex items-center gap-2 pl-7">
          <Label className="text-sm text-muted-foreground">Einheit</Label>
          <Input
            value={position.unit ?? ''}
            onChange={(e) => aendern({ unit: e.target.value })}
            placeholder="Std."
            className="h-9 w-24 text-[15px]"
          />
          <Label className="ml-2 text-sm text-muted-foreground">Rabatt</Label>
          <ZahlFeld
            wert={position.discount ?? 0}
            onWert={(n) => aendern({ discount: n })}
            placeholder="0"
            className="h-9 w-16 text-right text-[15px]"
          />
          <span className="text-sm text-muted-foreground">%</span>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOffen((v) => !v)}
        className="mt-1 pl-7 text-sm text-primary active:opacity-60"
      >
        {offen ? 'Weniger' : 'Einheit und Rabatt'}
      </button>
    </div>
  );
}

// ─── Abschnitt des Formulars (Desktop) ───────────────────────────────────────
//
// Die Abschnitte waren Karten zum Auf- und Zuklappen, zwei davon anfangs zu.
// Für eine Seite, auf der man jedes Mal dieselben vier Dinge ausfüllt, ist das
// ein Klick zu viel je Abschnitt. Jetzt steht alles offen untereinander, mit
// einer Überschrift und einer Linie dazwischen. Einklappbar ist nur noch, was
// man selten anfasst (`umschalten` gesetzt).

function Abschnitt({
  titel, kurzfassung, offen = true, umschalten, children, anker, aktion,
}: {
  titel: string;
  /** Was neben der Überschrift steht, solange der Abschnitt zu ist. */
  kurzfassung?: string;
  offen?: boolean;
  umschalten?: () => void;
  children: React.ReactNode;
  anker?: string;
  /** Knopf rechts neben der Überschrift */
  aktion?: React.ReactNode;
}) {
  return (
    <section data-tutorial={anker} className="border-b border-border pb-7 last:border-b-0 last:pb-0">
      <div className="mb-4 flex min-h-7 items-center gap-2">
        {umschalten ? (
          <button
            type="button"
            onClick={umschalten}
            aria-expanded={offen}
            className="-ml-1 flex items-center gap-1 rounded-md px-1 text-left"
          >
            <ChevronDown
              className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', !offen && '-rotate-90')}
            />
            <h2 className="text-base font-semibold">{titel}</h2>
          </button>
        ) : (
          <h2 className="text-base font-semibold">{titel}</h2>
        )}
        {!offen && kurzfassung && (
          <span className="min-w-0 truncate text-sm text-muted-foreground">{kurzfassung}</span>
        )}
        {aktion && <div className="ml-auto shrink-0">{aktion}</div>}
      </div>
      {offen && <div className="space-y-4">{children}</div>}
    </section>
  );
}

// ─── Der Teiler zwischen Eingabe und Vorschau ────────────────────────────────
//
// Eingabe und Vorschau streiten sich um dieselbe Breite: Die Positionstabelle
// hat sieben Spalten und will Platz, das A4-Blatt will ihn genauso. Bei der
// Fensterbreite, mit der die App startet, geht beides nicht zugleich auf.
// Statt die Aufteilung zu erraten, darf sie der Nutzer verschieben – wer gerade
// tippt, zieht nach rechts, wer prüft, nach links.

const TEILER_MIN = 460;
const TEILER_REST = 360;

/**
 * Wie breit das Formular anfangs ist: knapp die Hälfte des Fensters, aber
 * nie schmaler als 520 und nie breiter als 760 Pixel. Vorher waren es fest
 * 520 – auf einem großen Bildschirm blieb das Formular ein schmaler Streifen
 * neben einer riesigen Vorschau.
 */
const startBreite = (gesamt: number) => Math.min(760, Math.max(520, Math.round(gesamt * 0.5)));

/** Hält die Breite in dem Bereich, in dem beide Seiten noch brauchbar sind. */
const einpassen = (roh: number, gesamt: number) =>
  Math.min(Math.max(TEILER_MIN, roh), Math.max(TEILER_MIN, gesamt - TEILER_REST));

function useTeiler(anfang: number) {
  const [breite, setBreite] = useState(anfang);
  const rahmen = useRef<HTMLDivElement | null>(null);
  const selbstGezogen = useRef(false);
  // Der Rahmen kommt als Zustand und nicht nur als Ref: Zieht jemand das Fenster
  // unter die Handy-Grenze und wieder darüber, entsteht die Desktop-Fassung neu.
  // Eine Wirkung mit leerer Abhängigkeitsliste liefe dann nicht noch einmal, und
  // die Aufteilung bliebe für den Rest der Sitzung starr.
  const [gemessen, setGemessen] = useState<HTMLDivElement | null>(null);
  const rahmenRef = useCallback((el: HTMLDivElement | null) => {
    rahmen.current = el;
    setGemessen(el);
  }, []);

  // Wird das Fenster schmaler, muss die Eingabe nachgeben – sonst bliebe von
  // der Vorschau irgendwann nur noch ein Streifen übrig, ohne dass jemand den
  // Teiler angefasst hätte.
  useEffect(() => {
    if (!gemessen) return;
    const messen = () => setBreite((b) => einpassen(
      // Solange niemand am Teiler gezogen hat, folgt die Breite dem Fenster.
      selbstGezogen.current ? b : startBreite(gemessen.clientWidth),
      gemessen.clientWidth,
    ));
    messen();
    const beobachter = new ResizeObserver(messen);
    beobachter.observe(gemessen);
    return () => beobachter.disconnect();
  }, [gemessen]);

  const beginnen = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const vorher = rahmen.current
      ? (rahmen.current.firstElementChild as HTMLElement).getBoundingClientRect().width
      : anfang;
    const gesamt = rahmen.current?.getBoundingClientRect().width ?? 0;
    const startX = e.clientX;

    const bewegen = (ev: MouseEvent) => {
      selbstGezogen.current = true;
      setBreite(einpassen(vorher + ev.clientX - startX, gesamt));
    };
    const loslassen = () => {
      window.removeEventListener('mousemove', bewegen);
      window.removeEventListener('mouseup', loslassen);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    // Ohne diese Sperre markiert das Ziehen den Text, über den die Maus fährt,
    // und die halbe Seite blaut ein, sobald man die Vorschau streift.
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', bewegen);
    window.addEventListener('mouseup', loslassen);
  }, [anfang]);

  return { rahmenRef, breite, beginnen };
}

// ─── Blattvorschau, die sich einpasst ────────────────────────────────────────

/** Pixel je Millimeter bei 96 dpi – der Maßstab, den „100 %" meint. */
const PIXEL_JE_MM = 3.78;

/** A4 ist 297 mm hoch. */
const A4_HOEHE = 297;

/**
 * Misst den verfügbaren Platz, damit „Passend" das Blatt einpasst. Am Rechner
 * zählt auch die Höhe: Man will die ganze Seite sehen, nicht nur ihr oberes
 * Drittel in Plakatgröße. Am Handy bleibt es bei der Breite – dort scrollt man.
 */
function useBlattBreite(rand: number, ganzeSeite = false) {
  // Der Knoten als Zustand statt als Ref: Am Handy steht die Vorschau in einem
  // Blatt, das auf- und zugeht. Nur so merken Messung und Fingergeste, dass es
  // den Bereich jetzt gibt.
  const [knoten, setKnoten] = useState<HTMLDivElement | null>(null);
  const [passend, setPassend] = useState(PIXEL_JE_MM);

  useLayoutEffect(() => {
    if (!knoten) return;
    const messen = () => {
      const nachBreite = (knoten.clientWidth - rand) / A4_BREITE;
      const nachHoehe = (knoten.clientHeight - rand) / A4_HOEHE;
      setPassend(Math.max(0.6, ganzeSeite ? Math.min(nachBreite, nachHoehe) : nachBreite));
    };
    messen();
    const beobachter = new ResizeObserver(messen);
    beobachter.observe(knoten);
    return () => beobachter.disconnect();
  }, [knoten, rand, ganzeSeite]);

  return { knoten, setKnoten, passend };
}

// ─── Die Seite ───────────────────────────────────────────────────────────────

/** Was ein leeres Formular enthält. */
function leereFelder(kleinunternehmer: boolean, zahlungsziel: number): Record<string, string> {
  return {
    doc_date: heute(),
    delivery_date: heute(),
    due_date: inTagen(zahlungsziel),
    payment_terms: zahlungstext(zahlungsziel),
    legal_notice: kleinunternehmer
      ? 'Steuerfreie Leistung eines Kleinunternehmers nach § 19 UStG.'
      : '',
  };
}

export default function WriteInvoice() {
  const isMobile = useIsMobile();
  const steuerregelung = useAppStore((s) => s.steuerregelung);
  const kleinunternehmer = steuerregelung === 'kleinunternehmer';

  const vorlagen = useVorlagenStore((s) => s.vorlagen);
  const setInvoices = useAppStore((s) => s.setInvoices);
  const navigate = useNavigate();

  // Was beim letzten Mal im Formular stand – einmal beim Öffnen gelesen.
  const [entwurf] = useState(ladeEntwurf);

  // Wer aus dem Vorlagen-Baukasten über „Rechnung damit schreiben" kommt, hat
  // sich dort schon für eine Vorlage entschieden. Die Kennung steht in der
  // Adresse; sie hier zu übergehen hieße, ihn zweimal dasselbe fragen.
  const [suchparameter] = useSearchParams();
  const [vorlageId, setVorlageId] = useState<string>(() => {
    const gewuenscht = suchparameter.get('vorlage');
    if (gewuenscht && vorlagen.some((v) => v.id === gewuenscht)) return gewuenscht;
    if (entwurf && vorlagen.some((v) => v.id === entwurf.vorlageId)) return entwurf.vorlageId;
    return vorlagen[0]?.id ?? '';
  });

  // ── Eingaben ──
  const [zahlungsziel, setZahlungsziel] = useState(entwurf?.zahlungsziel ?? 14);
  const [feld, setFeld] = useState<Record<string, string>>(
    () => entwurf?.feld ?? leereFelder(kleinunternehmer, 14),
  );
  const setzeFeld = useCallback((schluessel: string, wert: string) => {
    setFeld((f) => ({ ...f, [schluessel]: wert }));
  }, []);

  const [positionen, setPositionen] = useState<LineItem[]>(() => entwurf?.positionen ?? [neuePosition()]);
  const [nachlass, setNachlass] = useState(entwurf?.nachlass ?? 0);
  const [mwstSatz, setMwstSatz] = useState(entwurf?.mwstSatz ?? (kleinunternehmer ? 0 : 19));
  const [projektId, setProjektId] = useState(entwurf?.projektId ?? '');

  // Frühere Rechnungen: Vorlage für „wie beim letzten Mal" und für die
  // Vorschläge in der Beschreibung.
  const [verlauf, setVerlauf] = useState<VerlaufEintrag[]>([]);
  const [nummernPraefix, setNummernPraefix] = useState('R');
  const [naechsteNummer, setNaechsteNummer] = useState('');
  const [vorschlagIndex, setVorschlagIndex] = useState(-1);
  const [vorschlaegeOffen, setVorschlaegeOffen] = useState(false);

  const [profil, setProfil] = useState<Record<string, string>>({});
  const [kunden, setKunden] = useState<Customer[]>([]);
  const [kundenOffen, setKundenOffen] = useState(false);
  const [kundenSuche, setKundenSuche] = useState('');

  // Die Texte stehen mit sinnvollen Vorgaben da und bleiben deshalb zu, bis
  // man sie braucht. Alles andere ist immer offen.
  const [texteOffen, setTexteOffen] = useState(false);
  // Einheit und Rabatt braucht man selten – die Spalten erscheinen, wenn eine
  // Position sie nutzt oder man sie einblendet.
  const [zusatzSpalten, setZusatzSpalten] = useState(false);

  // ── Vorschau ──
  const [zoom, setZoom] = useState<number | null>(null); // null = einpassen
  const [seiteIndex, setSeiteIndex] = useState(0);
  const [vorschauOffen, setVorschauOffen] = useState(false);

  const [arbeitet, setArbeitet] = useState<'pdf' | 'beleg' | 'pruefung' | null>(null);

  const tabelleRef = useRef<HTMLDivElement>(null);
  /** Kunde aus `?kunde=` – wird übernommen, sobald die Kundenliste da ist. */
  const kundeAusAdresse = useRef<Customer | null>(null);
  const teiler = useTeiler(520);
  const sensoren = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    Promise.all(PROFIL_SCHLUESSEL.map(async (k) => [k, (await getSetting(k)) ?? ''] as const))
      .then((paare) => setProfil(Object.fromEntries(paare)))
      .catch(console.error);
    customers.getAll().then((liste) => {
      setKunden(liste);
      // Von der Kundenseite aus: „Rechnung an diesen Kunden schreiben".
      const gewuenscht = suchparameter.get('kunde');
      const kunde = gewuenscht ? liste.find((c) => c.id === gewuenscht) : undefined;
      if (kunde) kundeAusAdresse.current = kunde;
    }).catch(() => { /* Ohne Kundenliste tippt man den Namen eben. */ });
    ladeVerlauf().then(setVerlauf).catch(() => { /* Ohne Verlauf gibt es eben keine Vorschläge. */ });
    // Persönliche Vorgaben aus den Einstellungen. Ein wiederhergestellter
    // Entwurf behält seine eigenen Werte.
    Promise.all([getSetting('invoice_payment_days'), getSetting('invoice_number_prefix')])
      .then(([tage, praefix]) => {
        if (praefix && praefix.trim()) setNummernPraefix(praefix.trim());
        const n = Number.parseInt(tage ?? '', 10);
        if (!entwurf && Number.isFinite(n) && n >= 0 && n !== 14) {
          setZahlungsziel(n);
          setFeld((f) => ({ ...f, due_date: plusTage(f.doc_date ?? '', n) || f.due_date, payment_terms: zahlungstext(n) }));
        }
      })
      .catch(() => { /* Dann bleibt es bei 14 Tagen und „R". */ });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Entwurf festhalten ──
  // Kurz verzögert, damit nicht jeder Tastendruck einzeln geschrieben wird.
  useEffect(() => {
    const t = setTimeout(() => {
      speichereEntwurf({ feld, positionen, nachlass, mwstSatz, vorlageId, zahlungsziel, projektId });
    }, 400);
    return () => clearTimeout(t);
  }, [feld, positionen, nachlass, mwstSatz, vorlageId, zahlungsziel, projektId]);

  // ── Welche Nummer käme als Nächstes? ──
  // Nur ansehen: Vergeben wird sie erst beim Fertigstellen. Das Jahr richtet
  // sich nach dem Rechnungsdatum, nicht nach dem heutigen Tag.
  const rechnungsjahr = Number.parseInt(isoDatum(feld.doc_date ?? '').slice(0, 4), 10);
  useEffect(() => {
    let aktuell = true;
    peekNextInvoiceNumber(nummernPraefix, rechnungsjahr)
      .then((n) => { if (aktuell) setNaechsteNummer(n); })
      .catch(() => { if (aktuell) setNaechsteNummer(''); });
    return () => { aktuell = false; };
  }, [nummernPraefix, rechnungsjahr, verlauf]);

  // ── Vorlage samt Angaben, die zu dieser einen Rechnung gehören ──
  //
  // Der Steuersatz gehört zur einzelnen Rechnung, nicht zur Vorlage: Dieselbe
  // Vorlage trägt mal 19 %, mal eine Leistung ins Ausland ohne Steuer. Dasselbe
  // gilt für die Spalten Einheit und Rabatt – die mitgelieferten Vorlagen zeigen
  // sie nicht, wer sie hier aber ausfüllt, will sie auch auf dem Blatt sehen.
  // Ohne diese Ergänzung verschwand eine getippte Einheit spurlos und ein
  // Zeilenrabatt kürzte nur den Betrag, ohne sich zu erklären.
  //
  // Alles wird über die Vorlage gelegt, ohne sie zu ändern – gespeichert bleibt
  // sie so, wie der Nutzer sie im Baukasten eingestellt hat.
  const basisVorlage: Rechnungsvorlage | undefined =
    vorlagen.find((v) => v.id === vorlageId) ?? vorlagen[0];

  const brauchtRoh = useMemo(
    () => ({
      einheit: positionen.some((p) => (p.unit ?? '').trim() !== ''),
      rabatt: positionen.some((p) => (p.discount ?? 0) > 0),
    }),
    [positionen],
  );

  const braucht = brauchtRoh;
  /** Ob die Tabelle im Formular die Spalten Einheit und Rabatt zeigt. */
  const erweitert = zusatzSpalten || braucht.einheit || braucht.rabatt;

  const vorlage = useMemo<Rechnungsvorlage | null>(() => {
    if (!basisVorlage) return null;
    return {
      ...basisVorlage,
      bausteine: basisVorlage.bausteine.map((b) => {
        if (b.typ === 'positionen') {
          return {
            ...b,
            mwstSatz,
            summenAusweisen: mwstSatz > 0,
            spalten: mitSpalten(b.spalten, braucht),
          };
        }
        // Ein eigener Betreff schlägt den der Vorlage; leer heißt: Vorlage gilt.
        if (b.typ === 'betreff' && feld.subject?.trim()) {
          return { ...b, inhalt: feld.subject };
        }
        return b;
      }),
    };
  }, [basisVorlage, mwstSatz, braucht, feld.subject]);

  const werte = useMemo(
    () => {
      const w = { ...absenderFelder(profil), ...feld };
      // Ohne eigene Nummer zeigt die Vorschau die, die beim Fertigstellen
      // vergeben würde. Verbraucht wird sie dabei nicht: `merkeRechnungsnummer`
      // zieht aus der lückenlosen Folge, und die darf nicht bei jedem
      // Seitenaufruf weiterzählen.
      if (!w.doc_number?.trim()) w.doc_number = naechsteNummer || '(Nummer folgt)';
      return w;
    },
    [profil, feld, naechsteNummer],
  );

  /** Was ohne eigenen Betreff auf dem Blatt stünde – als Platzhalter im Feld. */
  const betreffVorgabe = useMemo(() => {
    const b = basisVorlage?.bausteine.find((x) => x.typ === 'betreff');
    return b && b.typ === 'betreff' ? fuelle(b.inhalt, werte).trim() : '';
  }, [basisVorlage, werte]);

  const { seiten, summen } = useMemo(() => {
    if (!vorlage) {
      return { seiten: [] as Seite[], summen: { netto: 0, steuer: 0, brutto: 0, rabatt: 0 } };
    }
    return layoutRechnung({ vorlage, werte, positionen, globalerRabatt: nachlass });
  }, [vorlage, werte, positionen, nachlass]);

  const zwischensumme = useMemo(
    () => positionen.reduce((s, p) => s + zeilenBetrag(p), 0),
    [positionen],
  );

  // ── Die Prüfung ──
  //
  // Läuft bei jeder Änderung mit. Das kostet nichts – es sind feste Regeln auf
  // Werten, die ohnehin schon berechnet sind – und es heißt, dass die Anzeige in
  // der Leiste immer stimmt, statt erst beim Klick auf „Buchen" aufzuwachen.
  const pruefEingabe = useMemo<PruefEingabe>(() => ({
    // Bleibt das Feld leer, wird die Nummer beim Fertigstellen vergeben – für
    // die Prüfung ist sie damit vorhanden. Nur wenn es keine Vorschau gibt
    // (Datenbank nicht erreichbar), meldet die Prüfung das Fehlen.
    werte: { ...werte, doc_number: (feld.doc_number ?? '').trim() || naechsteNummer },
    positionen,
    summen,
    seiten,
    kleinunternehmer,
    mitUst: mwstSatz > 0,
    ustSatz: mwstSatz,
    art: vorlage?.art === 'gutschrift' ? 'gutschrift' : 'rechnung',
    land: profil.profile_country || 'DE',
  }), [werte, feld.doc_number, naechsteNummer, positionen, summen, seiten, kleinunternehmer, mwstSatz, vorlage?.art, profil.profile_country]);

  const regelBefunde = useMemo(
    () => (vorlage ? pruefeRechnung(pruefEingabe) : []),
    [vorlage, pruefEingabe],
  );

  const [pruefOffen, setPruefOffen] = useState(false);
  const [kiBefunde, setKiBefunde] = useState<Befund[]>([]);
  const [kiLaeuft, setKiLaeuft] = useState(false);
  const [kiFehler, setKiFehler] = useState<string | null>(null);
  const [kiMoeglich, setKiMoeglich] = useState(false);
  const [kiAutomatisch, setKiAutomatisch] = useState(false);
  // Was nach dem Bericht passieren soll. In einem Ref, nicht im Zustand: Eine
  // Funktion im useState-Setter würde als Updater gedeutet und sofort gerufen.
  const nachDerPruefung = useRef<null | (() => void | Promise<void>)>(null);

  useEffect(() => {
    void kiSchluesselDa().then(setKiMoeglich).catch(() => setKiMoeglich(false));
    void kiBereit().then(setKiAutomatisch).catch(() => setKiAutomatisch(false));
  }, []);

  const gezeigteBefunde = useMemo(
    () => sortiere([...regelBefunde, ...kiBefunde]),
    [regelBefunde, kiBefunde],
  );

  const kiPruefen = async (): Promise<Befund[]> => {
    setKiLaeuft(true);
    setKiFehler(null);
    try {
      const b = await pruefeMitKi(pruefEingabe, regelBefunde);
      setKiBefunde(b);
      setKiAutomatisch(true);
      return b;
    } catch (e) {
      setKiFehler(e instanceof Error ? e.message : String(e));
      return [];
    } finally {
      setKiLaeuft(false);
    }
  };

  /**
   * Führt `aktion` aus – aber erst, nachdem die Rechnung geprüft wurde.
   *
   * Ist nichts zu melden, passiert nichts Sichtbares und die Aktion läuft
   * durch. Eine Prüfung, die auch bei einer tadellosen Rechnung einen Dialog
   * aufmacht, gewöhnt einem das Lesen ab.
   */
  const mitPruefung = async (aktion: () => void | Promise<void>) => {
    if (!vorlage) { toast.error('Keine Vorlage ausgewählt.'); return; }

    const bericht = (weitere: Befund[]) => {
      nachDerPruefung.current = aktion;
      setKiBefunde(weitere);
      setPruefOffen(true);
    };

    // Harte Fehler halten sofort an – dafür braucht es keine KI.
    if (regelBefunde.some((x) => x.schwere === 'fehler')) { bericht([]); return; }

    if (kiAutomatisch) {
      setArbeitet('pruefung');
      const b = await kiPruefen();
      setArbeitet(null);
      if (b.length || regelBefunde.length) { bericht(b); return; }
    } else if (regelBefunde.length) {
      bericht([]);
      return;
    }

    await aktion();
  };

  const trotzdemWeiter = async () => {
    const aktion = nachDerPruefung.current;
    nachDerPruefung.current = null;
    setPruefOffen(false);
    await aktion?.();
  };

  const aktiveSeite = Math.min(seiteIndex, Math.max(0, seiten.length - 1));
  useEffect(() => { if (seiteIndex > seiten.length - 1) setSeiteIndex(0); }, [seiten.length, seiteIndex]);

  // ── Positionen ──
  const positionLoeschen = useCallback((id: string) => {
    // Eine Zeile bleibt immer stehen – ein leerer Positionsblock sieht aus wie
    // ein Fehler, und der erste Klick wäre ohnehin „Position hinzufügen".
    setPositionen((liste) => (liste.length <= 1 ? [neuePosition()] : liste.filter((p) => p.id !== id)));
  }, []);

  const positionAnhaengen = useCallback((fokussieren = false) => {
    const frisch = neuePosition();
    setPositionen((liste) => [...liste, frisch]);
    if (fokussieren) {
      requestAnimationFrame(() => {
        const erste = tabelleRef.current?.querySelectorAll<HTMLInputElement>('[data-zelle-erste]');
        erste?.[erste.length - 1]?.focus();
      });
    }
  }, []);

  const beimZiehen = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setPositionen((liste) => {
      const von = liste.findIndex((p) => p.id === active.id);
      const nach = liste.findIndex((p) => p.id === over.id);
      return von < 0 || nach < 0 ? liste : arrayMove(liste, von, nach);
    });
  };

  /**
   * Eingabetaste und Tabulator springen ins nächste Feld – und am Ende der
   * letzten Zeile in eine neue Zeile. Vorher landete man mit der Eingabetaste
   * nirgendwo und musste zur Maus greifen, um weiterzuschreiben.
   */
  const zellenTasten = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' && !(e.key === 'Tab' && !e.shiftKey)) return;
    const felder = Array.from(tabelleRef.current?.querySelectorAll<HTMLInputElement>('[data-zelle]') ?? []);
    const stelle = felder.indexOf(e.currentTarget);
    const naechstes = felder[stelle + 1];
    if (naechstes) {
      if (e.key === 'Enter') { e.preventDefault(); naechstes.focus(); naechstes.select(); }
      return;
    }
    e.preventDefault();
    positionAnhaengen(true);
  }, [positionAnhaengen]);

  // ── Kunden ──
  const gefilterteKunden = kunden.filter((c) => {
    const q = kundenSuche.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || (c.customer_number ?? '').toLowerCase().includes(q);
  });

  /** Setzt das Zahlungsziel und zieht Fälligkeit und Standardtext nach. */
  const zielSetzen = (tage: number) => {
    const t = Math.max(0, Math.round(tage));
    setZahlungsziel(t);
    setFeld((f) => ({
      ...f,
      due_date: plusTage(f.doc_date ?? '', t) || f.due_date,
      // Ein selbst formulierter Text bleibt stehen.
      payment_terms: istStandardZahlungstext(f.payment_terms ?? '') ? zahlungstext(t) : f.payment_terms,
    }));
  };

  /** Neues Rechnungsdatum: Die Fälligkeit wandert mit, solange sie niemand von Hand gesetzt hat. */
  const datumSetzen = (wert: string) => {
    setFeld((f) => {
      const bisher = plusTage(f.doc_date ?? '', zahlungsziel);
      const folgt = !f.due_date || f.due_date === bisher;
      const neu = plusTage(wert, zahlungsziel);
      return { ...f, doc_date: wert, ...(folgt && neu ? { due_date: neu } : {}) };
    });
  };

  const kundeUebernehmen = (c: Customer) => {
    const anschrift = [c.street, [c.zip, c.city].filter(Boolean).join(' ')].filter(Boolean).join('\n');
    const tage = c.payment_days || zahlungsziel;
    setZahlungsziel(tage);
    setFeld((f) => ({
      ...f,
      receiver_name: c.name,
      receiver_address: anschrift,
      customer_number: c.customer_number ?? '',
      due_date: plusTage(f.doc_date ?? '', tage) || inTagen(tage),
      payment_terms: istStandardZahlungstext(f.payment_terms ?? '') ? zahlungstext(tage) : f.payment_terms,
    }));
    setKundenOffen(false);
    setKundenSuche('');
    setVorschlaegeOffen(false);
    setVorschlagIndex(-1);
  };

  useEffect(() => {
    if (kundeAusAdresse.current) {
      kundeUebernehmen(kundeAusAdresse.current);
      kundeAusAdresse.current = null;
    }
  }, [kunden]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vorschläge direkt unter dem Namensfeld – ohne Umweg über den Dialog.
  const kundenVorschlaege = useMemo(() => {
    const q = (feld.receiver_name ?? '').trim().toLowerCase();
    if (!q) return [];
    return kunden
      .filter((c) => c.name.toLowerCase().includes(q) && c.name.toLowerCase() !== q)
      .slice(0, 6);
  }, [kunden, feld.receiver_name]);

  const namenTasten = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!vorschlaegeOffen || kundenVorschlaege.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setVorschlagIndex((i) => (i + 1) % kundenVorschlaege.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setVorschlagIndex((i) => (i <= 0 ? kundenVorschlaege.length - 1 : i - 1));
    } else if (e.key === 'Enter' && vorschlagIndex >= 0) {
      e.preventDefault();
      kundeUebernehmen(kundenVorschlaege[vorschlagIndex]);
    } else if (e.key === 'Escape') {
      setVorschlaegeOffen(false);
    }
  };

  /** Die letzte Rechnung an den eingetragenen Empfänger, falls es eine gibt. */
  const letzte = useMemo(() => letzteAn(verlauf, feld.receiver_name ?? ''), [verlauf, feld.receiver_name]);
  const leistungen = useMemo(() => bekannteLeistungen(verlauf), [verlauf]);

  /** Positionen, Steuersatz und Texte der früheren Rechnung übernehmen – Daten und Nummer bleiben neu. */
  const ausVerlaufUebernehmen = (v: VerlaufEintrag) => {
    setPositionen(v.positionen.map((p) => ({ ...p, id: neuePosition().id })));
    setNachlass(v.nachlass);
    setMwstSatz(v.mwstSatz);
    if (v.projektId) setProjektId(v.projektId);
    setFeld((f) => ({
      ...f,
      subject: v.feld.subject ?? f.subject ?? '',
      notes: v.feld.notes ?? f.notes ?? '',
      legal_notice: v.feld.legal_notice ?? f.legal_notice ?? '',
    }));
    toast.success(`Positionen aus ${v.nummer} übernommen`);
  };

  /**
   * Wählt jemand eine bekannte Leistung aus den Vorschlägen, kommen Einheit
   * und Preis gleich mit – aber nur in Felder, die noch leer sind.
   */
  const positionAendernMitVorschlag = useCallback((id: string, patch: Partial<LineItem>) => {
    setPositionen((liste) => liste.map((p) => {
      if (p.id !== id) return p;
      const neu = { ...p, ...patch };
      if (patch.description !== undefined && patch.description !== p.description) {
        const bekannt = leistungen.find((l) => l.description === patch.description);
        if (bekannt) {
          if (!neu.unitPrice) neu.unitPrice = bekannt.unitPrice;
          if (!(neu.unit ?? '').trim()) neu.unit = bekannt.unit ?? '';
        }
      }
      return neu;
    }));
  }, [leistungen]);

  /** Formular leeren – mit einem Weg zurück, falls es ein Versehen war. */
  const neuBeginnen = () => {
    const vorher = { feld, positionen, nachlass, mwstSatz, projektId };
    setFeld(leereFelder(kleinunternehmer, zahlungsziel));
    setPositionen([neuePosition()]);
    setNachlass(0);
    setMwstSatz(kleinunternehmer ? 0 : 19);
    setProjektId('');
    verwerfeEntwurf();
    toast('Formular geleert', {
      action: {
        label: 'Rückgängig',
        onClick: () => {
          setFeld(vorher.feld);
          setPositionen(vorher.positionen);
          setNachlass(vorher.nachlass);
          setMwstSatz(vorher.mwstSatz);
          setProjektId(vorher.projektId);
        },
      },
    });
  };

  // ── Speichern ──

  /** Dateiname ohne Zeichen, die Windows in Namen nicht erlaubt. */
  const dateiname = (nummer: string) =>
    [nummer, feld.receiver_name].filter((x) => x && x.trim()).join(' ').replace(/[\\/:*?"<>|]/g, '_').trim() || 'Rechnung';

  /**
   * Speichert das Blatt als PDF, ohne zu buchen und ohne eine Nummer zu
   * vergeben – zum Gegenlesen oder Vorabschicken. Steht keine eigene Nummer im
   * Feld, trägt das PDF „Entwurf": Die Vorschau-Nummer ist noch nicht vergeben
   * und darf nicht auf einem Papier stehen, das die App nicht kennt.
   */
  const pdfSpeichern = async () => {
    if (!vorlage) return;
    setArbeitet('pdf');
    try {
      const eigene = (feld.doc_number ?? '').trim();
      const blatt = eigene
        ? seiten
        : layoutRechnung({ vorlage, werte: { ...werte, doc_number: 'Entwurf' }, positionen, globalerRabatt: nachlass }).seiten;
      const pfad = await saveDialog({
        defaultPath: `${dateiname(eigene || 'Entwurf')}.pdf`,
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (!pfad) return;
      await writeFile(pfad, await pdfBytes(blatt, vorlage.gestaltung.schriftart));
      toast.success(eigene ? 'PDF gespeichert' : 'Entwurf als PDF gespeichert', {
        description: eigene ? undefined : 'Noch ohne Rechnungsnummer und nicht gebucht.',
      });
    } catch (e) {
      toast.error('Das PDF ließ sich nicht speichern: ' + String(e));
    } finally {
      setArbeitet(null);
    }
  };

  /**
   * Fertigstellen: Nummer vergeben, PDF schreiben, XRechnung und PDF ins
   * Archiv legen, als Einnahme buchen – in einem Zug.
   *
   * Vorher waren das vier Schritte mit zwei Dialogen: Nummer von Hand
   * „vorschlagen" (die Folge zählte dabei sofort weiter, auch wenn die
   * Rechnung nie fertig wurde), PDF speichern, dann ein zweites Fenster, das
   * dieselben Angaben noch einmal abfragte und sich überspringen ließ – die
   * Rechnung war dann verschickt, aber nirgends gebucht.
   *
   * Die Reihenfolge ist Absicht: Erst der Speicherort (dort kann man noch
   * abbrechen), dann die Nummer. So bleibt keine Lücke in der Folge, wenn man
   * es sich im Dateidialog anders überlegt.
   */
  const bucht = useRef(false);
  const fertigstellen = async () => {
    // Ein zweiter Klick, bevor der Knopf gesperrt ist, würde doppelt buchen
    if (!vorlage || bucht.current) return;
    bucht.current = true;
    setArbeitet('beleg');
    try {
      const eigene = (feld.doc_number ?? '').trim();
      if (eigene && !(await isInvoiceNumberUnique(eigene))) {
        toast.error(`Die Nummer ${eigene} gibt es schon.`, {
          description: 'Trag eine andere ein oder lass das Feld leer – dann wird die nächste freie vergeben.',
        });
        return;
      }

      const pfad = await saveDialog({
        defaultPath: `${dateiname(eigene || naechsteNummer)}.pdf`,
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (!pfad) return;

      const datum = isoDatum(feld.doc_date ?? '');
      // Nur nachsehen. Verbraucht ist die Nummer erst, wenn der Beleg gebucht ist,
      // sonst entstünde bei jedem Fehler danach eine Lücke in der Folge.
      const nummer = eigene || (await peekNextInvoiceNumber(nummernPraefix, Number.parseInt(datum.slice(0, 4), 10)));
      const fertig = layoutRechnung({
        vorlage,
        werte: { ...werte, doc_number: nummer },
        positionen,
        globalerRabatt: nachlass,
      });
      await writeFile(pfad, await pdfBytes(fertig.seiten, vorlage.gestaltung.schriftart));

      const runden = (n: number) => Math.round(n * 100) / 100;
      const jetzt = new Date().toISOString();
      const beleg = {
        id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: datum,
        year: Number.parseInt(datum.slice(0, 4), 10),
        month: Number.parseInt(datum.slice(5, 7), 10),
        // Mit Umsatzsteuer ausgewiesen → steuerpflichtig, sonst steuerfrei.
        // Vorher stand hier fest „steuerpflichtig", auch beim Kleinunternehmer.
        category: (fertig.summen.steuer > 0 ? 'umsatz_pflichtig' : 'umsatz_steuerfrei') as 'umsatz_pflichtig' | 'umsatz_steuerfrei',
        description: nummer,
        partner: feld.receiver_name ?? '',
        netto: runden(fertig.summen.netto),
        fee: 0,
        ust: runden(fertig.summen.steuer),
        brutto: runden(fertig.summen.brutto),
        type: 'einnahme' as const,
        currency: 'EUR',
        pdf_path: '',
        note: (feld.subject ?? '').trim(),
        created_at: jetzt,
        updated_at: jetzt,
        is_locked: false,
        pdf_sha256: '',
        delivery_date: /^\d{2}\.\d{2}\.\d{4}$/.test((feld.delivery_date ?? '').trim()) ? isoDatum(feld.delivery_date ?? '') : '',
        storno_of: '',
        project_id: projektId,
        xrechnung_path: '',
      };

      // Die XRechnung ist seit 2025 das eigentliche Original und kommt ins
      // Archiv. Scheitert sie (unvollständiges Profil), wird trotzdem gebucht –
      // mit Hinweis, was fehlt.
      const absender = profil.profile_name ?? '';
      if (absender) {
        try {
          beleg.xrechnung_path = await saveXRechnungToAppData(beleg, {
            sellerName: absender,
            sellerStreet: profil.profile_street ?? '',
            sellerZip: profil.profile_zip ?? '',
            sellerCity: profil.profile_city ?? '',
            sellerCountry: profil.profile_country || 'DE',
            taxNumber: profil.profile_tax_number ?? '',
            vatId: profil.profile_vat_id ?? '',
            sellerEmail: profil.profile_email ?? '',
          });
        } catch (fehler) {
          toast.warning('Die E-Rechnung (XRechnung) wurde nicht abgelegt', {
            description: 'Meist fehlt eine Angabe im Profil. ' + String(fehler),
          });
        }
      }

      // Das PDF wandert zusätzlich ins Archiv, damit die Sicherung vollständig
      // ist, auch wenn die gespeicherte Datei später verschoben wird.
      try {
        beleg.pdf_path = await copyPdfToAppData(pfad, `${dateiname(nummer).replace(/\s+/g, '_')}-${Date.now()}.pdf`);
      } catch { /* Nicht kritisch – der Beleg steht auch ohne Kopie. */ }

      await insertInvoice(beleg);
      // Klappt das nicht, überspringt die nächste Vergabe die gebuchte Nummer trotzdem.
      try { await merkeRechnungsnummer(nummer); } catch { /* siehe oben */ }
      try { setInvoices(await getAllInvoices()); } catch { /* Die Liste lädt beim nächsten Öffnen neu. */ }

      setVerlauf(await merkeRechnung({
        nummer,
        datum,
        kunde: feld.receiver_name ?? '',
        brutto: beleg.brutto,
        feld, positionen, nachlass, mwstSatz, vorlageId, zahlungsziel, projektId,
      }));

      // Leeres Formular für die nächste Rechnung.
      setFeld(leereFelder(kleinunternehmer, zahlungsziel));
      setPositionen([neuePosition()]);
      setNachlass(0);
      setProjektId('');
      verwerfeEntwurf();

      toast.success(`${nummer} ist fertig und gebucht`, {
        description: `${euro(beleg.brutto)} an ${beleg.partner || 'ohne Empfänger'}`,
        action: { label: 'Beleg öffnen', onClick: () => navigate(`/invoices/${beleg.id}`) },
        duration: 8000,
      });
    } catch (e) {
      toast.error('Die Rechnung ließ sich nicht fertigstellen: ' + String(e));
    } finally {
      bucht.current = false;
      setArbeitet(null);
    }
  };

  // ── Gemeinsame Bausteine beider Fassungen ──

  // Der Stand der Prüfung, immer sichtbar. Er soll nicht erst beim Klick auf
  // „Buchen" auftauchen: Wer beim Schreiben sieht, dass etwas fehlt, ergänzt es
  // nebenbei, statt am Ende zurückspringen zu müssen.
  const pruefchip = (() => {
    const n = zaehle(regelBefunde);
    // Ein leeres Formular ist kein Fehler – erst melden, wenn etwas dasteht.
    const stand = !hatInhalt({ feld, positionen })
      ? { text: 'Noch leer', klasse: 'text-muted-foreground', symbol: <Info className="h-3.5 w-3.5" /> }
      : n.fehler > 0
      // Während man schreibt, ist eine fehlende Angabe kein „Fehler" – rot und
      // laut wird es erst im Prüfbericht vor dem Fertigstellen.
      ? { text: n.fehler === 1 ? '1 Angabe offen' : `${n.fehler} Angaben offen`, klasse: 'text-warning', symbol: <AlertTriangle className="h-3.5 w-3.5" /> }
      : n.warnungen > 0
        ? { text: `${n.warnungen} ${n.warnungen === 1 ? 'Warnung' : 'Warnungen'}`, klasse: 'text-warning', symbol: <AlertTriangle className="h-3.5 w-3.5" /> }
        : n.hinweise > 0
          ? { text: `${n.hinweise} ${n.hinweise === 1 ? 'Hinweis' : 'Hinweise'}`, klasse: 'text-muted-foreground', symbol: <Info className="h-3.5 w-3.5" /> }
          : { text: 'Vollständig', klasse: 'text-positive', symbol: <ShieldCheck className="h-3.5 w-3.5" /> };
    return (
      <button
        type="button"
        onClick={() => { nachDerPruefung.current = null; setKiBefunde([]); setKiFehler(null); setPruefOffen(true); }}
        className={cn(
          'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors hover:bg-muted',
          stand.klasse,
        )}
        title="Prüfbericht öffnen"
      >
        {stand.symbol}
        {stand.text}
      </button>
    );
  })();

  const pruefbericht = (
    <Pruefbericht
      offen={pruefOffen}
      onClose={() => { nachDerPruefung.current = null; setPruefOffen(false); }}
      befunde={gezeigteBefunde}
      kiLaeuft={kiLaeuft}
      kiFehler={kiFehler}
      kiMoeglich={kiMoeglich && !kiAutomatisch}
      onKiPruefen={() => void kiPruefen()}
      weiterLabel={nachDerPruefung.current ? 'Trotzdem fortfahren' : 'Schließen'}
      onWeiter={() => void trotzdemWeiter()}
    />
  );

  const kundenwahl = (
    <ResponsiveModal
      open={kundenOffen}
      onClose={() => setKundenOffen(false)}
      title="Kunde wählen"
      description="Name, Anschrift und Zahlungsziel werden übernommen."
    >
      <div className="space-y-3">
        <Input
          autoFocus
          value={kundenSuche}
          onChange={(e) => setKundenSuche(e.target.value)}
          placeholder="Suchen…"
          className="h-10"
        />
        {gefilterteKunden.length === 0 ? (
          <p className="px-1 py-6 text-center text-sm text-muted-foreground">
            {kunden.length === 0 ? 'Noch keine Kunden angelegt.' : 'Kein Kunde gefunden.'}
          </p>
        ) : (
          <div className="max-h-[50vh] overflow-y-auto">
            <ListGroup>
              {gefilterteKunden.map((c) => (
                <ListRow
                  key={c.id}
                  label={c.name}
                  hint={[c.customer_number, c.city].filter(Boolean).join(' · ') || undefined}
                  onClick={() => kundeUebernehmen(c)}
                />
              ))}
            </ListGroup>
          </div>
        )}
      </div>
    </ResponsiveModal>
  );

  // Vorschläge für die Beschreibung einer Position (aus früheren Rechnungen).
  const leistungsliste = (
    <datalist id="rechnung-leistungen">
      {leistungen.map((l) => (
        <option key={l.id} value={l.description}>
          {l.unitPrice ? euro(l.unitPrice) : ''}
        </option>
      ))}
    </datalist>
  );

  // „Wie beim letzten Mal" – erscheint, sobald der Empfänger schon einmal eine Rechnung bekommen hat.
  const letzteZeile = letzte && (
    <div className="flex items-center gap-3 rounded-lg bg-muted px-3 py-2 text-sm">
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        Zuletzt {letzte.nummer} · {euro(letzte.brutto)}
      </span>
      <button type="button" onClick={() => ausVerlaufUebernehmen(letzte)} className="shrink-0 font-medium text-primary hover:underline">
        Positionen übernehmen
      </button>
    </div>
  );

  const steuerwahl = (
    <Select value={String(mwstSatz)} onValueChange={(v) => setMwstSatz(Number(v))}>
      <SelectTrigger className="h-8 w-[124px]" aria-label="Umsatzsteuer">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="0">Keine USt</SelectItem>
        <SelectItem value="7">7 % USt</SelectItem>
        <SelectItem value="19">19 % USt</SelectItem>
      </SelectContent>
    </Select>
  );

  // ─────────────────────────────────────────────────────────────────────────
  // Handy
  // ─────────────────────────────────────────────────────────────────────────

  if (isMobile) {
    return (
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-4 pb-6">
          <PageHeader
            title="Rechnung schreiben"
            startExpanded
            className="mb-4"
            actions={
              // Nur das Symbol: Mit Beschriftung daneben blieb für den großen
              // Titel zu wenig Platz, und er brach als „Rechnung schre…" ab.
              <Button variant="outline" size="icon" onClick={() => setVorschauOffen(true)} aria-label="Vorschau">
                <Eye className="h-4 w-4" />
              </Button>
            }
          />

          <FormGroup title="Vorlage" footer="Absender, Steuernummer und Bankverbindung kommen aus den Einstellungen.">
            <FormRow label="Gestaltung">
              <Select value={basisVorlage?.id ?? ''} onValueChange={setVorlageId}>
                <SelectTrigger className="h-9 w-auto max-w-52 min-w-32 border-0 bg-transparent shadow-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {vorlagen.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </FormRow>
            <FormRow label="Absender">
              <Link to="/settings" className="text-[15px] text-primary">
                {profil.profile_name || 'In den Einstellungen ergänzen'}
              </Link>
            </FormRow>
          </FormGroup>

          <FormGroup title="Empfänger">
            <FormRow label="Aus Kunden">
              <button type="button" onClick={() => setKundenOffen(true)} className="text-[17px] text-primary active:opacity-60">
                Wählen
              </button>
            </FormRow>
            {letzte && (
              <FormRow label={`Wie ${letzte.nummer}`}>
                <button type="button" onClick={() => ausVerlaufUebernehmen(letzte)} className="text-[17px] text-primary active:opacity-60">
                  Positionen übernehmen
                </button>
              </FormRow>
            )}
            <FormRow label="Name">
              <input
                className={FIELD}
                value={feld.receiver_name ?? ''}
                onChange={(e) => setzeFeld('receiver_name', e.target.value)}
                placeholder="Firma oder Person"
              />
            </FormRow>
            <FormFullRow>
              <textarea
                rows={3}
                value={feld.receiver_address ?? ''}
                onChange={(e) => setzeFeld('receiver_address', e.target.value)}
                placeholder={'Straße und Hausnummer\nPLZ Ort'}
                className="w-full resize-none bg-transparent text-[17px] leading-snug outline-none placeholder:text-muted-foreground/60"
              />
            </FormFullRow>
          </FormGroup>

          <FormGroup title="Rechnung" footer="Lass die Nummer leer – die nächste freie wird beim Fertigstellen vergeben.">
            <FormRow label="Nummer">
              <input
                className={FIELD}
                value={feld.doc_number ?? ''}
                onChange={(e) => setzeFeld('doc_number', e.target.value)}
                placeholder={naechsteNummer || 'automatisch'}
              />
            </FormRow>
            <FormRow label="Datum">
              <input className={FIELD} inputMode="numeric" value={feld.doc_date ?? ''} onChange={(e) => datumSetzen(e.target.value)} placeholder="TT.MM.JJJJ" />
            </FormRow>
            <FormRow label="Leistung">
              <input className={FIELD} value={feld.delivery_date ?? ''} onChange={(e) => setzeFeld('delivery_date', e.target.value)} placeholder="Tag oder Zeitraum" />
            </FormRow>
            <FormFullRow>
              <div className="flex flex-wrap gap-2">
                {[['Heute', heute()], [monatsname(-1), monatsname(-1)], [monatsname(0), monatsname(0)]].map(([text, wert]) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => setzeFeld('delivery_date', wert)}
                    className="min-h-9 rounded-full bg-muted px-3.5 text-[15px] active:opacity-70"
                  >
                    {text}
                  </button>
                ))}
              </div>
            </FormFullRow>
            <FormRow label="Zahlungsziel">
              <ZahlFeld wert={zahlungsziel} onWert={zielSetzen} placeholder="0" className="h-9 w-14 text-right text-[17px]" />
              <span className="ml-1 text-[17px] text-muted-foreground">Tage</span>
            </FormRow>
            <FormRow label="Fällig bis">
              <input className={FIELD} inputMode="numeric" value={feld.due_date ?? ''} onChange={(e) => setzeFeld('due_date', e.target.value)} placeholder="TT.MM.JJJJ" />
            </FormRow>
          </FormGroup>

          <section className="space-y-1.5">
            <h2 className="px-4 text-sm font-medium text-muted-foreground">Positionen</h2>
            <div className="space-y-2">
              {positionen.map((p, i) => (
                <PositionsKarte
                  key={p.id}
                  position={p}
                  nummer={i + 1}
                  aendern={(patch) => positionAendernMitVorschlag(p.id, patch)}
                  loeschen={() => positionLoeschen(p.id)}
                />
              ))}
            </div>
            <Button variant="outline" className="h-11 w-full gap-1.5" onClick={() => positionAnhaengen()}>
              <Plus className="h-4 w-4" />
              Position hinzufügen
            </Button>
          </section>

          <FormGroup title="Summe">
            <FormRow label="Zwischensumme">
              <span className="text-[17px] tabular-nums text-muted-foreground">{euro(zwischensumme)}</span>
            </FormRow>
            <FormRow label="Nachlass">
              <ZahlFeld wert={nachlass} onWert={setNachlass} placeholder="0" className="h-9 w-16 text-right text-[17px]" />
              <span className="ml-1 text-[17px] text-muted-foreground">%</span>
            </FormRow>
            <FormRow label="Umsatzsteuer" hint={kleinunternehmer ? 'Kleinunternehmer' : undefined}>
              {steuerwahl}
            </FormRow>
            <FormRow label="Gesamt">
              <span className="text-[17px] font-semibold tabular-nums">{euro(summen.brutto)}</span>
            </FormRow>
          </FormGroup>

          <FormGroup title="Texte">
            <FormRow label="Betreff">
              <input
                className={FIELD}
                value={feld.subject ?? ''}
                onChange={(e) => setzeFeld('subject', e.target.value)}
                placeholder={betreffVorgabe || 'Rechnung'}
              />
            </FormRow>
            <FormFullRow>
              <Label className="mb-1 block text-sm text-muted-foreground">Anschreiben</Label>
              <textarea
                rows={3}
                value={feld.notes ?? ''}
                onChange={(e) => setzeFeld('notes', e.target.value)}
                placeholder="Vielen Dank für den Auftrag …"
                className="w-full resize-none bg-transparent text-[17px] leading-snug outline-none placeholder:text-muted-foreground/60"
              />
            </FormFullRow>
            <FormFullRow>
              <Label className="mb-1 block text-sm text-muted-foreground">Zahlungsbedingungen</Label>
              <input
                className="w-full bg-transparent text-[17px] outline-none placeholder:text-muted-foreground/60"
                value={feld.payment_terms ?? ''}
                onChange={(e) => setzeFeld('payment_terms', e.target.value)}
                placeholder="Zahlbar innerhalb von 14 Tagen"
              />
            </FormFullRow>
            <FormFullRow>
              <Label className="mb-1 block text-sm text-muted-foreground">Steuerhinweis</Label>
              <textarea
                rows={2}
                value={feld.legal_notice ?? ''}
                onChange={(e) => setzeFeld('legal_notice', e.target.value)}
                placeholder="z. B. Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG)"
                className="w-full resize-none bg-transparent text-[17px] leading-snug outline-none placeholder:text-muted-foreground/60"
              />
            </FormFullRow>
          </FormGroup>
        </div>

        {/* Feste Leiste: Was am Ende dasteht, und die zwei Wege hinaus.
            Ohne eigenen Abstand für die Safe-Area – die Leiste sitzt ÜBER der
            Navigationsleiste des Layouts, und die hält den unteren Rand des
            Geräts bereits frei. Beides zusammen ergäbe einen toten Streifen. */}
        <div className="shrink-0 border-t border-border bg-background px-4 pt-2.5 pb-2.5">
          <div className="mb-2 flex items-baseline justify-between">
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-sm text-muted-foreground">
                {positionen.length} {positionen.length === 1 ? 'Position' : 'Positionen'}
              </span>
              {pruefchip}
            </div>
            <span className="text-xl font-bold tabular-nums">{euro(summen.brutto)}</span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="h-11 gap-1.5 px-4" onClick={() => void pdfSpeichern()} disabled={arbeitet !== null} aria-label="Entwurf als PDF speichern">
              <FileDown className="h-4 w-4" />
              Entwurf
            </Button>
            <Button className="h-11 flex-1 gap-1.5" onClick={() => void mitPruefung(fertigstellen)} disabled={arbeitet !== null}>
              <Check className="h-4 w-4" />
              {arbeitet === 'beleg' ? 'Einen Moment …' : 'Fertigstellen'}
            </Button>
          </div>
        </div>

        <ResponsiveModal open={vorschauOffen} onClose={() => setVorschauOffen(false)} title="Vorschau" closeLabel="Fertig">
          <VorschauBlatt seiten={seiten} schriftart={vorlage?.gestaltung.schriftart ?? 'Helvetica'} seiteIndex={aktiveSeite} onSeite={setSeiteIndex} rand={16} />
        </ResponsiveModal>

        {pruefbericht}
        {kundenwahl}
        {leistungsliste}
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Desktop
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-full min-h-0 flex-col">
      <h1 className="sr-only">Rechnung schreiben</h1>
      <PageActions>
        <Select value={basisVorlage?.id ?? ''} onValueChange={setVorlageId}>
          <SelectTrigger className="h-8 w-[160px] shrink-0 text-sm" aria-label="Vorlage">
            <SelectValue placeholder="Vorlage" />
          </SelectTrigger>
          <SelectContent>
            {vorlagen.map((v) => (
              <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button variant="ghost" className="shrink-0 text-muted-foreground" onClick={neuBeginnen} title="Alle Eingaben verwerfen">
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Leeren</span>
        </Button>

          {pruefchip}
          <Button variant="outline" onClick={() => void pdfSpeichern()} disabled={arbeitet !== null} title="PDF zum Gegenlesen – ohne Nummer, nicht gebucht">
            <FileDown className="h-4 w-4" />
            {arbeitet === 'pdf' ? 'Speichere …' : 'Entwurf als PDF'}
          </Button>
          <Button onClick={() => void mitPruefung(fertigstellen)} disabled={arbeitet !== null} title="Nummer vergeben, PDF speichern und als Einnahme buchen">
            <Check className="h-4 w-4" />
            {arbeitet === 'beleg' ? 'Einen Moment …' : arbeitet === 'pruefung' ? 'Prüfe …' : 'Fertigstellen'}
          </Button>
      </PageActions>

      <div ref={teiler.rahmenRef} className="flex min-h-0 flex-1">
        {/* ── Eingabe ── */}
        <div
          data-tutorial="write-invoice-sidebar"
          style={{ width: teiler.breite }}
          className="shrink-0 overflow-y-auto"
        >
          <div className="max-w-[720px] space-y-6 p-6 [&_label]:text-sm">
          <Abschnitt
            titel="Empfänger"
            aktion={
              kunden.length > 0 ? (
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setKundenOffen(true)}>
                  <Users className="h-3.5 w-3.5" />
                  Alle Kunden
                </Button>
              ) : undefined
            }
          >
            <div className="relative space-y-1.5">
              <Label htmlFor="rechnung-empfaenger" className="text-xs text-muted-foreground">Name</Label>
              <Input
                id="rechnung-empfaenger"
                autoComplete="off"
                role="combobox"
                aria-expanded={vorschlaegeOffen && kundenVorschlaege.length > 0}
                aria-controls="rechnung-kundenvorschlaege"
                value={feld.receiver_name ?? ''}
                onChange={(e) => { setzeFeld('receiver_name', e.target.value); setVorschlaegeOffen(true); setVorschlagIndex(-1); }}
                onFocus={() => setVorschlaegeOffen(true)}
                onBlur={() => setVorschlaegeOffen(false)}
                onKeyDown={namenTasten}
                placeholder="Firma oder Person – tippen, um Kunden zu finden"
                
              />
              {vorschlaegeOffen && kundenVorschlaege.length > 0 && (
                <div
                  id="rechnung-kundenvorschlaege"
                  role="listbox"
                  className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-border bg-popover py-1 text-popover-foreground shadow-lg"
                >
                  {kundenVorschlaege.map((c, i) => (
                    <button
                      key={c.id}
                      type="button"
                      role="option"
                      aria-selected={i === vorschlagIndex}
                      // mousedown statt click: Das Feld verliert sonst vorher den
                      // Fokus und die Liste ist weg, bevor der Klick ankommt.
                      onMouseDown={(e) => { e.preventDefault(); kundeUebernehmen(c); }}
                      onMouseEnter={() => setVorschlagIndex(i)}
                      className={cn(
                        'flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-sm',
                        i === vorschlagIndex && 'bg-accent',
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {[c.customer_number, c.city].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {letzteZeile}
            <div className="space-y-1.5">
              <Label htmlFor="rechnung-anschrift" className="text-xs text-muted-foreground">Anschrift</Label>
              <textarea
                id="rechnung-anschrift"
                rows={3}
                value={feld.receiver_address ?? ''}
                onChange={(e) => setzeFeld('receiver_address', e.target.value)}
                placeholder={'Straße und Hausnummer\nPLZ Ort'}
                className="w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </div>
          </Abschnitt>

          <Abschnitt titel="Rechnung">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rechnung-nummer" className="text-xs text-muted-foreground">Nummer</Label>
                <Input
                  id="rechnung-nummer"
                  value={feld.doc_number ?? ''}
                  onChange={(e) => setzeFeld('doc_number', e.target.value)}
                  placeholder={naechsteNummer || 'automatisch'}
                  
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rechnung-datum" className="text-xs text-muted-foreground">Datum</Label>
                <Input
                  id="rechnung-datum"
                  value={feld.doc_date ?? ''}
                  onChange={(e) => datumSetzen(e.target.value)}
                  placeholder="TT.MM.JJJJ"
                  
                />
              </div>
            </div>
            {!(feld.doc_number ?? '').trim() && (
              <p className="text-sm leading-snug text-muted-foreground">
                Die Nummer wird beim Fertigstellen vergeben. Trag nur dann selbst eine ein, wenn sie abweichen soll.
              </p>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="rechnung-leistung" className="text-xs text-muted-foreground">Leistung erbracht</Label>
              <div className="flex gap-2">
                <Input
                  id="rechnung-leistung"
                  value={feld.delivery_date ?? ''}
                  onChange={(e) => setzeFeld('delivery_date', e.target.value)}
                  placeholder="Tag oder Zeitraum, z. B. Oktober 2026"
                  className="h-8 min-w-0 flex-1"
                />
                {/* Die drei häufigsten Angaben als ein Klick. */}
                {[['Heute', heute()], [monatsname(-1), monatsname(-1)]].map(([text, wert]) => (
                  <Button
                    key={text}
                    type="button"
                    variant="outline"
                    className="h-8 shrink-0 px-2.5 font-normal"
                    onClick={() => setzeFeld('delivery_date', wert)}
                  >
                    {text}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rechnung-ziel" className="text-xs text-muted-foreground">Zahlungsziel</Label>
                <div className="flex items-center gap-2">
                  <ZahlFeld id="rechnung-ziel" wert={zahlungsziel} onWert={zielSetzen} placeholder="0" className="h-8 w-16 text-right" />
                  <span className="text-sm text-muted-foreground">Tage</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rechnung-faellig" className="text-xs text-muted-foreground">Fällig bis</Label>
                <Input
                  id="rechnung-faellig"
                  value={feld.due_date ?? ''}
                  onChange={(e) => setzeFeld('due_date', e.target.value)}
                  placeholder="TT.MM.JJJJ"
                  
                />
              </div>
            </div>
          </Abschnitt>

          <Abschnitt titel="Positionen" anker="write-invoice-items">
            <div className="@container overflow-hidden rounded-lg border border-border bg-card">
              <div
                className={cn(
                  erweitert ? RASTER_ERWEITERT : RASTER_EINFACH,
                  'pos-kopf border-b border-border bg-muted/60 px-2 py-2 text-sm text-muted-foreground',
                )}
              >
                <span />
                <span className="pos-kopf-text truncate pl-2">Beschreibung</span>
                <span className="truncate pr-2 text-right">Menge</span>
                {erweitert && <span className="truncate pl-2">Einheit</span>}
                <span className="truncate pr-2 text-right">Einzelpreis</span>
                {erweitert && <span className="truncate pr-2 text-right">Rabatt %</span>}
                <span className="truncate text-right">Betrag</span>
                <span />
              </div>

              <div ref={tabelleRef} className="divide-y divide-border">
                <DndContext sensors={sensoren} collisionDetection={closestCenter} onDragEnd={beimZiehen}>
                  <SortableContext items={positionen.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                    {positionen.map((p, i) => (
                      <PositionsZeile
                        key={p.id}
                        position={p}
                        nummer={i + 1}
                        erweitert={erweitert}
                        aendern={(patch) => positionAendernMitVorschlag(p.id, patch)}
                        loeschen={() => positionLoeschen(p.id)}
                        tasten={zellenTasten}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Button variant="outline" onClick={() => positionAnhaengen(true)}>
                <Plus className="h-4 w-4" />
                Position hinzufügen
              </Button>
              {!braucht.einheit && !braucht.rabatt && (
                <button
                  type="button"
                  onClick={() => setZusatzSpalten((v) => !v)}
                  className="text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  {zusatzSpalten ? 'Einheit und Rabatt ausblenden' : 'Einheit und Rabatt einblenden'}
                </button>
              )}
            </div>

            {/* Summenblock – rechtsbündig, so wie er auch auf dem Blatt steht. */}
            <div className="flex justify-end pt-1">
              <div className="w-[300px] space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Zwischensumme</span>
                  <span className="tabular-nums">{euro(zwischensumme)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    Nachlass
                    <ZahlFeld wert={nachlass} onWert={setNachlass} placeholder="0" className="h-8 w-14 text-right" aria-label="Nachlass in Prozent" />
                    %
                  </span>
                  <span className="tabular-nums">{summen.rabatt > 0 ? `− ${euro(summen.rabatt)}` : '–'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {steuerwahl}
                  <span className="tabular-nums">{euro(summen.steuer)}</span>
                </div>
                <div className="flex items-center justify-between border-t border-border pt-2.5 text-base font-semibold">
                  <span>Gesamt</span>
                  <span className="tabular-nums">{euro(summen.brutto)}</span>
                </div>
              </div>
            </div>
          </Abschnitt>

          <Abschnitt
            titel="Texte und Zuordnung"
            offen={texteOffen}
            umschalten={() => setTexteOffen((v) => !v)}
            kurzfassung={[feld.subject, feld.notes ? 'mit Anschreiben' : '', projektId ? 'mit Projekt' : ''].filter(Boolean).join(' · ') || 'Standardtexte'}
          >
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Betreff</Label>
              <Input
                value={feld.subject ?? ''}
                onChange={(e) => setzeFeld('subject', e.target.value)}
                placeholder={betreffVorgabe || 'Rechnung'}
                
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Anschreiben</Label>
              <textarea
                rows={3}
                value={feld.notes ?? ''}
                onChange={(e) => setzeFeld('notes', e.target.value)}
                placeholder="Vielen Dank für den Auftrag. Wie besprochen berechne ich …"
                className="w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Zahlungsbedingungen</Label>
              <Input
                value={feld.payment_terms ?? ''}
                onChange={(e) => setzeFeld('payment_terms', e.target.value)}
                placeholder="Zahlbar innerhalb von 14 Tagen ohne Abzug."
                
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Steuerhinweis</Label>
              <textarea
                rows={2}
                value={feld.legal_notice ?? ''}
                onChange={(e) => setzeFeld('legal_notice', e.target.value)}
                placeholder="z. B. Steuerfreie Leistung eines Kleinunternehmers nach § 19 UStG."
                className="w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Kundennummer</Label>
                <Input
                  value={feld.customer_number ?? ''}
                  onChange={(e) => setzeFeld('customer_number', e.target.value)}
                  placeholder="optional"
                  
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Projekt</Label>
                <ProjectSelector value={projektId} onChange={setProjektId} />
              </div>
            </div>
          </Abschnitt>

          {/* Der Absender – als Hinweis, nicht als zehn Eingabefelder. */}
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Settings2 className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">
              Absender: {profil.profile_name || 'noch nicht hinterlegt'}
            </span>
            <Link to="/settings" className="shrink-0 text-primary hover:underline">Ändern</Link>
          </div>
          </div>
        </div>

        {/* ── Teiler ── */}
        <div
          onMouseDown={teiler.beginnen}
          title="Aufteilung verschieben"
          className="w-px shrink-0 cursor-col-resize bg-border transition-colors after:absolute after:inset-y-0 after:-left-1.5 after:w-3 hover:bg-primary active:bg-primary relative"
        />

        {/* ── Vorschau ── */}
        <div className="relative flex min-w-0 flex-1 flex-col bg-muted">
          {/* Größe der Vorschau: gehört zur Vorschau, nicht in die Kopfleiste. */}
          <div className="absolute top-3 right-4 z-10 flex items-center gap-0.5 rounded-lg border border-border bg-background p-0.5 shadow-sm">
            <Button variant="ghost" size="icon-sm" title="Kleiner" aria-label="Vorschau verkleinern"
              onClick={() => setZoom((z) => Math.max(35, Math.round((z ?? 100) - 15)))}>
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <button
              type="button"
              onClick={() => setZoom((z) => (z === null ? 100 : null))}
              title={zoom === null ? 'Auf 100 % stellen' : 'Ins Fenster einpassen'}
              className="h-7 min-w-12 rounded-md px-1.5 text-xs tabular-nums text-muted-foreground hover:bg-muted"
            >
              {zoom === null ? 'Passend' : `${zoom} %`}
            </button>
            <Button variant="ghost" size="icon-sm" title="Größer" aria-label="Vorschau vergrößern"
              onClick={() => setZoom((z) => Math.min(300, Math.round((z ?? 100) + 15)))}>
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
          <VorschauBlatt
            seiten={seiten}
            schriftart={vorlage?.gestaltung.schriftart ?? 'Helvetica'}
            seiteIndex={aktiveSeite}
            onSeite={setSeiteIndex}
            zoom={zoom}
            rand={72}
          />
        </div>
      </div>

      {pruefbericht}
      {kundenwahl}
      {leistungsliste}
    </div>
  );
}

// ─── Vorschaufläche mit Blätterleiste ────────────────────────────────────────

function VorschauBlatt({
  seiten, schriftart, seiteIndex, onSeite, zoom = null, rand,
}: {
  seiten: Seite[];
  schriftart: string;
  seiteIndex: number;
  onSeite: (i: number) => void;
  /** Prozent, oder null zum Einpassen. */
  zoom?: number | null;
  rand: number;
}) {
  const isMobile = useIsMobile();
  const { knoten, setKnoten, passend } = useBlattBreite(rand, !isMobile);

  // Am Handy steht keine Zoomleiste zur Verfügung – dort passt das Blatt in die
  // Breite und der Fließtext ist gut vier Pixel groß. Lesbar wird das erst
  // dadurch, dass man wie in jedem Dokumentenbetrachter mit zwei Fingern
  // hineingehen kann; ein Doppeltipper bringt einen wieder aufs ganze Blatt.
  const [fingerZoom, setFingerZoom] = useState<number | null>(null);
  const massstab = fingerZoom !== null
    ? (PIXEL_JE_MM * fingerZoom) / 100
    : zoom === null ? passend : (PIXEL_JE_MM * zoom) / 100;

  const doppeltippen = useCallback(() => {
    setFingerZoom((v) => (v === null ? 100 : null));
  }, []);

  useKneifzoom({
    knoten,
    massstab,
    prozent: Math.round((massstab / PIXEL_JE_MM) * 100),
    setzeProzent: setFingerZoom,
    aufDoppeltippen: doppeltippen,
    min: 25,
    max: 300,
    aktiv: isMobile,
  });

  const gezeigt = seiten.length > 0 ? [seiten[Math.min(seiteIndex, seiten.length - 1)]] : [];

  return (
    <>
      {/* Der Innenabstand ist die Hälfte des Randes, den die Einpassung
          abzieht – so bleibt links und rechts genau so viel Luft, wie
          gerechnet wurde, und das Blatt scrollt nicht seitwärts. */}
      <div
        ref={setKnoten}
        className="min-h-0 flex-1 overflow-auto"
        style={{ padding: rand / 2, ...(isMobile ? { touchAction: 'pan-x pan-y' as const } : null) }}
      >
        {/* Mittig, mit feinem Schatten – ein Blatt auf dem Tisch. */}
        <div className="mx-auto w-fit shadow-[0_1px_3px_rgb(0_0_0/0.12),0_8px_24px_rgb(0_0_0/0.10)]">
          <Blattvorschau seiten={gezeigt} schriftart={schriftart} massstab={massstab} />
        </div>
      </div>
      {seiten.length > 1 && (
        <div className="flex shrink-0 items-center justify-center gap-2 border-t border-border bg-background/80 py-1.5">
          <Button variant="ghost" size="icon" className="h-7 w-7" disabled={seiteIndex === 0}
            onClick={() => onSeite(Math.max(0, seiteIndex - 1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Badge variant="secondary" className="tabular-nums">
            Seite {seiteIndex + 1} von {seiten.length}
          </Badge>
          <Button variant="ghost" size="icon" className="h-7 w-7" disabled={seiteIndex >= seiten.length - 1}
            onClick={() => onSeite(Math.min(seiten.length - 1, seiteIndex + 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </>
  );
}
