// Woraus Überblick und Eigene Tafel bestehen. Beide benutzen dieselben Teile,
// damit eine Kennzahl, eine Liste und ein Diagramm überall gleich aussehen.
//
//   KpiKarte       Name, Zahl, Vergleich, darunter ein kleines Bild
//   Baustein       Überschrift über einer Fläche, füllt die Höhe der Zeile
//   BalkenVerlauf  Balken je Tag, Monat oder Jahr mit Ablesezeile
//   LinienVerlauf  ein Stand über die Zeit mit Ablesezeile
//   Rangliste      Beträge nach Größe, mit Balken – statt Kreisdiagrammen
//   …Zeile         Zeilen für Listen
//
// Regeln: ganze Euro, keine Zahl ohne Bezug, Grün für Einnahmen, Grau für
// Ausgaben, Rot nur bei Verlust oder überschrittener Grenze.

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { useAppStore } from '@/store';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { Meter, Panel, Section } from '@/components/ui/page';
import { CATEGORY_LABELS } from '@/types';
import type { Invoice } from '@/types';
import { cn, fmtCurrency, fmtEurChart } from '@/lib/utils';

export const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const MONATE_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

export const FARBE_EIN = 'var(--chart-2)';
export const FARBE_AUS = 'var(--chart-5)';
export const FARBE_STAND = 'var(--foreground)';

export interface Reihe { name: string; farbe: string }
export const EIN_AUS: Reihe[] = [{ name: 'Einnahmen', farbe: FARBE_EIN }, { name: 'Ausgaben', farbe: FARBE_AUS }];

export type Geld = (n: number) => string;

/** Ganze Euro; bei ausgeblendeten Beträgen Punkte. */
export function useGeld(): Geld {
  const privat = useAppStore((s) => s.privacyMode);
  return (n) => (privat ? '••••' : fmtEurChart(Math.abs(n) < 0.5 ? 0 : n).replace('-', '−'));
}

/** 12.345 → „12 T€", 800 → „800 €" – für die Achsen. */
export function achsenwert(n: number): string {
  const b = Math.abs(n);
  const v = n < 0 ? '−' : '';
  if (b >= 10_000) return `${v}${Math.round(b / 1000)} T€`;
  if (b >= 1000) return `${v}${(b / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} T€`;
  return `${v}${Math.round(b)} €`;
}

/** Rundet die Obergrenze der Achse auf eine glatte Zahl. */
export function glatteObergrenze(max: number): number {
  if (max <= 0) return 100;
  const stufe = Math.pow(10, Math.floor(Math.log10(max)));
  for (const f of [1, 2, 2.5, 5, 10]) if (max <= f * stufe) return f * stufe;
  return 10 * stufe;
}

export function summen(belege: Invoice[]) {
  let ein = 0;
  let aus = 0;
  for (const b of belege) {
    if (b.type === 'einnahme') ein += b.brutto;
    else if (b.type === 'ausgabe') aus += b.brutto;
  }
  return { ein, aus, uebrig: ein - aus };
}

// ─── Rahmen ──────────────────────────────────────────────────────────────────

export function Baustein({ titel, info, aktion, laden, leer, className, children }: {
  titel: string;
  info?: string;
  aktion?: React.ReactNode;
  laden?: boolean;
  /** Satz, der statt des Inhalts erscheint, wenn es nichts zu zeigen gibt */
  leer?: string | false;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Section
      title={<span className="flex items-center gap-1"><span className="truncate">{titel}</span>{info && <InfoTooltip text={info} side="top" />}</span>}
      action={aktion}
      className="flex h-full min-w-0 flex-1 flex-col"
    >
      <Panel className={cn('flex flex-1 flex-col', !laden && !leer && className)}>
        {laden ? (
          <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : leer ? (
          <p className="m-auto max-w-sm px-4 py-10 text-center text-sm leading-relaxed text-muted-foreground">{leer}</p>
        ) : children}
      </Panel>
    </Section>
  );
}

export function AlleKnopf({ ziel, text = 'Alle' }: { ziel: string; text?: string }) {
  const navigate = useNavigate();
  return (
    <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => navigate(ziel)}>
      {text}<ChevronRight className="h-3.5 w-3.5" />
    </Button>
  );
}

export function Legende({ reihen }: { reihen: Reihe[] }) {
  return (
    <div className="flex h-8 items-center gap-4 text-sm text-muted-foreground">
      {reihen.map((r) => (
        <span key={r.name} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: r.farbe }} />{r.name}</span>
      ))}
    </div>
  );
}

// ─── Kennzahl ────────────────────────────────────────────────────────────────

export function KpiKarte({ label, wert, hinweis, info, negativ, laden, onClick, children }: {
  label: string;
  wert: string;
  hinweis?: React.ReactNode;
  info?: React.ReactNode;
  negativ?: boolean;
  laden?: boolean;
  onClick?: () => void;
  children?: React.ReactNode;
}) {
  if (laden) return <Skeleton className="h-full min-h-[152px] w-full rounded-xl" />;
  const inhalt = (
    <>
      <span className="flex items-center gap-1 text-sm text-muted-foreground"><span className="truncate">{label}</span>{info}</span>
      <span data-numeric className={cn('mt-1 block truncate text-2xl leading-8 font-semibold tracking-tight md:text-[26px]', negativ && 'text-destructive')}>{wert}</span>
      <span className="mt-0.5 block text-sm text-muted-foreground md:truncate">{hinweis}</span>
      {children && <span className="mt-auto block h-12 w-full pt-3">{children}</span>}
    </>
  );
  const klasse = 'flex h-full w-full min-w-0 flex-col rounded-xl border border-border bg-card px-4 py-3.5 text-left';
  return onClick
    ? <button type="button" onClick={onClick} className={cn(klasse, 'transition-colors hover:bg-muted/50')}>{inhalt}</button>
    : <div className={klasse}>{inhalt}</div>;
}

/** Stand übers Jahr: durchgezogen das gewählte, gestrichelt das Jahr davor. */
export function Linie({ jetzt, vorher, jahr, farbe }: { jetzt: number[]; vorher?: number[]; jahr: number; farbe: string }) {
  const alle = [...jetzt, ...(vorher ?? [])];
  const min = Math.min(0, ...alle);
  const spanne = Math.max(0, ...alle) - min || 1;
  const x = (i: number) => (i / 12) * 100;
  const y = (v: number) => 100 - ((v - min) / spanne) * 100;
  const pfad = (w: number[]) => w.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join(' ');
  const ende = jetzt.length - 1;
  return (
    <span className="relative mr-1 block h-full" title={`Stand übers Jahr: durchgezogen ${jahr}${vorher ? `, gestrichelt ${jahr - 1}` : ''}`}>
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <path d={`${pfad(jetzt)} L${x(ende)} ${y(0)} L0 ${y(0)} Z`} fill={farbe} opacity={0.1} />
        {vorher && <path d={pfad(vorher)} fill="none" stroke="var(--muted-foreground)" strokeWidth={1.25} strokeDasharray="3 3" opacity={0.7} vectorEffect="non-scaling-stroke" />}
        <path d={pfad(jetzt)} fill="none" stroke={farbe} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span aria-hidden className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card" style={{ left: `${x(ende)}%`, top: `${y(jetzt[ende])}%`, background: farbe }} />
    </span>
  );
}

/** Kleine Balken je Monat oder Jahr. Der betrachtete Zeitraum ist kräftig. */
export function MiniBalken({ werte, aktiv, farbe, titel }: { werte: number[]; aktiv?: number; farbe: string; titel: string }) {
  const max = Math.max(0, ...werte);
  const min = Math.min(0, ...werte);
  const spanne = max - min || 1;
  return (
    <span className="relative flex h-full items-stretch gap-[3px]" title={titel}>
      {werte.map((w, i) => (
        <span key={i} className="relative min-w-0 max-w-6 flex-1">
          <span
            className="absolute inset-x-0 rounded-[2px]"
            style={{
              top: `${((max - Math.max(0, w)) / spanne) * 100}%`,
              height: w === 0 ? 1 : `max(2px, ${(Math.abs(w) / spanne) * 100}%)`,
              background: w === 0 ? 'var(--border)' : farbe,
              opacity: w === 0 || aktiv === undefined || i === aktiv ? 1 : 0.3,
            }}
          />
        </span>
      ))}
    </span>
  );
}

/** Zwei kleine Angaben statt eines Bildes. */
export function ZweiWerte({ zeilen }: { zeilen: [string, string][] }) {
  return (
    <span className="flex h-full flex-col justify-end gap-0.5 text-xs text-muted-foreground">
      {zeilen.map(([name, wert]) => (
        <span key={name} className="flex justify-between gap-2"><span className="truncate">{name}</span><span data-numeric>{wert}</span></span>
      ))}
    </span>
  );
}

/** Anteil als Balken mit Beschriftung darunter. */
export function MeterFuss({ value, max, tone, links, rechts }: {
  value: number; max: number; tone?: React.ComponentProps<typeof Meter>['tone']; links: string; rechts?: string;
}) {
  return (
    <span className="flex h-full flex-col justify-end gap-2">
      <Meter value={value} max={max} tone={tone} label={links} />
      <span className="flex justify-between gap-2 text-xs text-muted-foreground max-md:hidden">
        <span className="truncate">{links}</span>{rechts && <span data-numeric className="shrink-0">{rechts}</span>}
      </span>
    </span>
  );
}

/** Abstand zu einem früheren Zeitraum. Farbe nur, wenn mehr auch besser ist. */
export function Vergleich({ jetzt, vorher, zu, ohne, geld, mehrIstGut, genau }: {
  jetzt: number;
  vorher?: number;
  /** „2025" oder „im Mai" */
  zu: string;
  /** Satz, wenn es nichts zu vergleichen gibt */
  ohne?: string;
  geld: Geld;
  mehrIstGut?: boolean;
  /** Erklärt beim Zeigen, womit genau verglichen wird */
  genau?: string;
}) {
  if (vorher === undefined) return <>{ohne ?? `${zu} gibt es keine Belege`}</>;
  const diff = Math.round(jetzt - vorher);
  if (diff === 0) return <>genau wie {zu}</>;
  const Pfeil = diff > 0 ? ArrowUp : ArrowDown;
  return (
    <span title={`${genau ?? `Verglichen mit demselben Tag ${zu}`}: ${geld(vorher)}`}>
      <Pfeil aria-hidden className={cn('mr-1 inline h-3.5 w-3.5 align-[-2px]', mehrIstGut && (diff > 0 ? 'text-positive' : 'text-destructive'))} />
      {geld(Math.abs(diff))} {diff > 0 ? 'mehr' : 'weniger'} als {zu}
    </span>
  );
}

// ─── Diagramme ───────────────────────────────────────────────────────────────

const STANDARDHOEHE = 'min-h-48 md:min-h-56';

function Hilfslinien({ stufen, oben, unten }: { stufen: number[]; oben: number; unten: number }) {
  const privat = useAppStore((s) => s.privacyMode);
  return (
    <>
      {stufen.map((s) => (
        <div
          key={s}
          className="pointer-events-none absolute inset-x-0 flex -translate-y-1/2 items-center gap-2"
          style={{ top: `calc(${((oben - s) / (oben - unten)) * 100}% * 0.86)` }}
        >
          <span className="w-11 shrink-0 text-right text-xs text-muted-foreground" data-numeric>{privat ? '' : achsenwert(s)}</span>
          <span className={cn('h-px flex-1', s === 0 && unten < 0 ? 'bg-muted-foreground/50' : 'bg-border')} />
        </div>
      ))}
    </>
  );
}

function Ablesezeile({ name, werte, knopf }: { name: string; werte: { name: string; wert: string; negativ?: boolean }[]; knopf?: React.ReactNode }) {
  return (
    <div className="mt-3 flex min-h-8 flex-wrap items-center gap-x-5 gap-y-1 border-t border-border pt-3 text-sm text-muted-foreground">
      <span className="font-medium text-foreground md:min-w-20">{name}</span>
      {werte.map((w) => (
        <span key={w.name}>{w.name} <span data-numeric className={w.negativ ? 'text-destructive' : 'text-foreground'}>{w.wert}</span></span>
      ))}
      {knopf && <span className="ml-auto max-md:hidden">{knopf}</span>}
    </div>
  );
}

/** Jede wievielte Beschriftung unter die Achse passt. */
const schrittweite = (n: number) => (n <= 12 ? 1 : n <= 31 ? 5 : Math.ceil(n / 8));

export interface Gruppe { name: string; kurz: string; werte: number[] }

export function BalkenVerlauf({ gruppen, reihen = EIN_AUS, geld, aktiv, onWaehlen, uebrig, knopf, hoehe = STANDARDHOEHE }: {
  gruppen: Gruppe[];
  reihen?: Reihe[];
  geld: Geld;
  /** Hervorgehobener Balken; ohne Zeigen steht er in der Ablesezeile */
  aktiv: number;
  onWaehlen?: (i: number) => void;
  /** Erste minus zweite Reihe als „Übrig" mit ausgeben */
  uebrig?: boolean;
  knopf?: React.ReactNode;
  hoehe?: string;
}) {
  const [zeigt, setZeigt] = useState<number | null>(null);
  const oben = glatteObergrenze(Math.max(0, ...gruppen.flatMap((g) => g.werte)));
  const schritt = schrittweite(gruppen.length);
  const eng = gruppen.length > 12;
  const gruppe = gruppen[zeigt ?? aktiv] ?? gruppen[gruppen.length - 1];
  const rest = uebrig && gruppe ? gruppe.werte[0] - gruppe.werte[1] : 0;
  return (
    <div className="flex flex-1 flex-col px-3 pt-5 pb-3 md:px-5">
      <div className={cn('relative flex-1', hoehe)} onMouseLeave={() => setZeigt(null)}>
        <Hilfslinien stufen={[oben, oben / 2, 0]} oben={oben} unten={0} />
        <div className="absolute inset-y-0 right-0 left-[3.25rem] flex">
          {gruppen.map((g, i) => {
            const gewaehlt = i === aktiv;
            return (
              <button
                key={i}
                type="button"
                onClick={() => (onWaehlen ? onWaehlen(i) : setZeigt(i))}
                onMouseEnter={() => setZeigt(i)}
                onFocus={() => setZeigt(i)}
                onBlur={() => setZeigt(null)}
                aria-pressed={onWaehlen ? gewaehlt : undefined}
                aria-label={`${g.name}: ${reihen.map((r, k) => `${r.name} ${geld(g.werte[k])}`).join(', ')}`}
                className={cn('group flex min-w-0 flex-1 flex-col rounded-md transition-colors', gewaehlt && !eng ? 'bg-muted' : 'hover:bg-muted/60')}
              >
                <span className={cn('flex h-[86%] w-full items-end justify-center', eng ? 'gap-px px-px' : 'gap-[3px] px-[12%]')}>
                  {reihen.map((r, k) => (
                    <span
                      key={r.name}
                      className={cn('rounded-t-[3px]', reihen.length > 1 ? 'w-1/2 max-w-4' : 'w-full max-w-8')}
                      style={{ background: r.farbe, height: `${Math.max(g.werte[k] > 0 ? 1.5 : 0, (g.werte[k] / oben) * 100)}%` }}
                    />
                  ))}
                </span>
                <span className={cn('flex h-[14%] items-center justify-center text-xs whitespace-nowrap', gewaehlt && !eng ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                  {i % schritt === 0 && <span className={eng ? 'w-0 overflow-visible [direction:ltr] flex justify-center' : undefined}>{g.kurz}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {gruppe && (
        <Ablesezeile
          name={gruppe.name}
          knopf={knopf}
          werte={[
            ...reihen.map((r, k) => ({ name: reihen.length > 1 ? r.name : '', wert: geld(gruppe.werte[k]) })),
            ...(uebrig ? [{ name: 'Übrig', wert: geld(rest), negativ: rest < 0 }] : []),
          ]}
        />
      )}
    </div>
  );
}

export interface Punkt { name: string; kurz: string; wert: number | null; vorher?: number; erwartet?: boolean }

/** Ein Stand über die Zeit. Erwartetes ist gestrichelt, das Vorjahr dünn. */
export function LinienVerlauf({ punkte, geld, vorherName, hoehe = STANDARDHOEHE, wertName = 'Stand' }: {
  punkte: Punkt[];
  geld: Geld;
  vorherName?: string;
  hoehe?: string;
  wertName?: string;
}) {
  const [zeigt, setZeigt] = useState<number | null>(null);
  const alle = punkte.flatMap((p) => [p.wert, p.vorher]).filter((v): v is number => typeof v === 'number');
  const oben = Math.max(...alle) > 0 ? glatteObergrenze(Math.max(...alle)) : 0;
  const unten = Math.min(...alle) < 0 ? -glatteObergrenze(-Math.min(...alle)) : 0;
  const spanne = oben - unten || 1;
  // Liegt eine Grenze zu dicht an der Null, stünden die Zahlen übereinander.
  const stufen = unten < 0 && oben > 0
    ? [oben, 0, unten].filter((v) => v === 0 || Math.abs(v) / spanne > 0.12)
    : [oben, (oben + unten) / 2, unten];
  const n = punkte.length;
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const y = (v: number) => ((oben - v) / spanne) * 100;
  const pfad = (von: number, bis: number, feld: 'wert' | 'vorher') => punkte
    .slice(von, bis + 1)
    .map((p, k) => (typeof p[feld] === 'number' ? `${x(von + k).toFixed(2)} ${y(p[feld] as number).toFixed(2)}` : null))
    .filter(Boolean)
    .map((s, k) => `${k ? 'L' : 'M'}${s}`).join(' ');
  const letzter = punkte.reduce((m, p, i) => (p.wert !== null && !p.erwartet ? i : m), 0);
  const ende = punkte.reduce((m, p, i) => (p.wert !== null ? i : m), 0);
  const schritt = schrittweite(n);
  const i = zeigt ?? letzter;
  const punkt = punkte[i];
  const zeige = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setZeigt(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
  };
  const ist = pfad(0, letzter, 'wert');
  return (
    <div className="flex flex-1 flex-col px-3 pt-5 pb-3 md:px-5">
      <div className={cn('relative flex-1', hoehe)}>
        <Hilfslinien stufen={stufen} oben={oben} unten={unten} />
        <div className="absolute inset-y-0 right-4 left-[4.25rem]">
          <div className="absolute inset-x-0 top-0 h-[86%] touch-pan-y" onPointerMove={zeige} onPointerDown={zeige} onPointerLeave={() => setZeigt(null)}>
            <svg role="img" aria-label={`${wertName}: zuletzt ${geld(punkte[letzter]?.wert ?? 0)}`} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
              <path d={`${ist} L${x(letzter)} ${y(0)} L${x(0)} ${y(0)} Z`} fill={FARBE_STAND} opacity={0.07} />
              {vorherName && <path d={pfad(0, n - 1, 'vorher')} fill="none" stroke={FARBE_AUS} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
              <path d={ist} fill="none" stroke={FARBE_STAND} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              {ende > letzter && <path d={pfad(letzter, ende, 'wert')} fill="none" stroke={FARBE_STAND} strokeWidth={2} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
              {zeigt !== null && <line x1={x(i)} x2={x(i)} y1={0} y2={100} stroke="var(--muted-foreground)" strokeWidth={1} opacity={0.5} vectorEffect="non-scaling-stroke" />}
            </svg>
            {typeof punkt?.wert === 'number' && (
              <span aria-hidden className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card" style={{ left: `${x(i)}%`, top: `${y(punkt.wert)}%`, background: FARBE_STAND }} />
            )}
          </div>
          {punkte.map((p, k) => (k % schritt === 0) && (
            <span key={k} className="absolute bottom-0 flex h-[14%] -translate-x-1/2 items-center text-xs whitespace-nowrap text-muted-foreground" style={{ left: `${x(k)}%` }}>{p.kurz}</span>
          ))}
        </div>
      </div>
      {punkt && (
        <Ablesezeile
          name={punkt.name}
          werte={[
            ...(punkt.wert !== null ? [{ name: punkt.erwartet ? 'Voraussichtlich' : wertName, wert: geld(punkt.wert), negativ: punkt.wert < 0 }] : []),
            ...(vorherName && punkt.vorher !== undefined ? [{ name: vorherName, wert: geld(punkt.vorher), negativ: punkt.vorher < 0 }] : []),
          ]}
        />
      )}
    </div>
  );
}

export interface Rang { id: string; name: string; betrag: number; ziel?: string; zusatz?: string }

/** Beträge nach Größe. Was nicht mehr hineinpasst, steht als Summe darunter. */
export function Rangliste({ zeilen, geld, max = 5, children }: { zeilen: Rang[]; geld: Geld; max?: number; children?: React.ReactNode }) {
  const navigate = useNavigate();
  const sortiert = [...zeilen].sort((a, b) => b.betrag - a.betrag);
  const top = sortiert.slice(0, max);
  const rest = sortiert.slice(max).reduce((s, z) => s + z.betrag, 0);
  return (
    <div className="space-y-3 px-4 py-3.5">
      {top.map((z) => {
        const inhalt = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className={cn('truncate', z.ziel && 'group-hover/zeile:underline')}>{z.name}</span>
              <span data-numeric className="shrink-0 text-muted-foreground">{z.zusatz && <span className="mr-2">{z.zusatz}</span>}<span className="text-foreground">{geld(z.betrag)}</span></span>
            </span>
            <Meter value={z.betrag} max={top[0].betrag} label={z.name} className="mt-1.5" />
          </>
        );
        return z.ziel
          ? <button key={z.id} type="button" onClick={() => navigate(z.ziel!)} className="group/zeile block w-full text-left">{inhalt}</button>
          : <div key={z.id}>{inhalt}</div>;
      })}
      {rest >= 1 && <SummenZeile name="Alles Übrige" wert={geld(rest)} />}
      {children}
    </div>
  );
}

export function SummenZeile({ name, wert }: { name: string; wert: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
      <span>{name}</span><span data-numeric>{wert}</span>
    </div>
  );
}

// ─── Zeilen ──────────────────────────────────────────────────────────────────

export function GrenzZeile({ titel, wert, max, text, tone, geld }: {
  titel: string;
  wert: number;
  max: number;
  text?: string;
  tone?: React.ComponentProps<typeof Meter>['tone'];
  geld: Geld;
}) {
  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="truncate font-medium">{titel}</span>
        <span data-numeric className="shrink-0 text-muted-foreground"><span className="text-foreground">{geld(wert)}</span> von {geld(max)}</span>
      </div>
      <Meter value={wert} max={max} tone={tone} label={titel} className="mt-2" />
      {text && <p className="mt-2 text-sm leading-snug text-muted-foreground">{text}</p>}
    </div>
  );
}

export function BlickZeile({ icon, titel, text, wert, onClick }: {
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
        {text && <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{text}</span>}
      </span>
      {wert && <span data-numeric className="shrink-0 self-center text-sm">{wert}</span>}
      {onClick && <ChevronRight className="h-4 w-4 shrink-0 self-center text-muted-foreground" />}
    </>
  );
  const klasse = 'flex w-full items-start gap-3 px-4 py-3 text-left';
  return onClick
    ? <button type="button" onClick={onClick} className={cn(klasse, 'transition-colors hover:bg-muted/50')}>{inhalt}</button>
    : <div className={klasse}>{inhalt}</div>;
}

/** Zwei Textzeilen links, ein Betrag rechts. */
export function ListenZeile({ titel, text, wert, gut, leise, onClick, onContextMenu }: {
  titel: string;
  text: React.ReactNode;
  wert: string;
  gut?: boolean;
  leise?: boolean;
  onClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}) {
  const inhalt = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{titel}</span>
        <span className="mt-0.5 block truncate text-sm text-muted-foreground">{text}</span>
      </span>
      <span data-numeric className={cn('shrink-0 text-sm font-medium', gut && 'text-positive', leise && 'text-muted-foreground')}>{wert}</span>
    </>
  );
  const klasse = 'flex w-full items-center gap-3 px-4 py-2.5 text-left';
  return onClick
    ? <button type="button" onClick={onClick} onContextMenu={onContextMenu} className={cn(klasse, 'transition-colors hover:bg-muted/50')}>{inhalt}</button>
    : <div className={klasse}>{inhalt}</div>;
}

export function BelegZeile({ inv, privacyMode, onClick, onContextMenu }: {
  inv: Invoice; privacyMode: boolean; onClick: () => void; onContextMenu?: (e: React.MouseEvent) => void;
}) {
  const zeichen = inv.type === 'einnahme' ? '+' : inv.type === 'ausgabe' ? '−' : '';
  return (
    <ListenZeile
      titel={inv.partner || 'Ohne Namen'}
      text={`${format(new Date(inv.date), 'd. MMM', { locale: de })} · ${inv.description || CATEGORY_LABELS[inv.category]}`}
      wert={`${zeichen}${fmtCurrency(inv.brutto, privacyMode)}`}
      gut={inv.type === 'einnahme'}
      leise={inv.type === 'info'}
      onClick={onClick}
      onContextMenu={onContextMenu}
    />
  );
}
