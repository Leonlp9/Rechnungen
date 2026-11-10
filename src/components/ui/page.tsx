// Bausteine, aus denen jede Seite zusammengesetzt ist.
//
// Vorher baute jede Seite ihren Aufbau selbst: mal Karten mit Schatten, mal
// Kästen in Kästen, Kennzahlen als vier einzelne Kacheln, Überschriften in
// fünf Größen. Hier steht einmal, wie eine Seite aussieht – und alle Seiten
// benutzen dasselbe:
//
//   Page        Rahmen mit einheitlicher Breite und einheitlichen Abständen
//   Section     Abschnitt: Überschrift, optional ein Satz dazu, rechts eine Aktion
//   Panel       die eine Art von Fläche (feine Kante, kein Schatten)
//   StatStrip   Kennzahlen nebeneinander in EINER Fläche, durch Linien getrennt
//   Meter       Fortschrittsbalken
//   EmptyState  leerer Zustand mit dem nächsten sinnvollen Schritt
//   DefList     Beschriftung links, Wert rechts – für Angaben und Summen
//
// Die Bausteine tragen `data-`-Griffe, damit die Designs (Apple, One UI,
// Windows) sie umformen können, ohne dass eine Seite davon wissen muss.

import { cn } from '@/lib/utils';

// ─── Rahmen ──────────────────────────────────────────────────────────────────

export function Page({
  children,
  width = 'normal',
  className,
}: {
  children: React.ReactNode;
  /** `normal` für Seiten zum Lesen, `wide` für Tabellen über die ganze Breite */
  width?: 'normal' | 'wide' | 'narrow';
  className?: string;
}) {
  return (
    <div
      data-page
      className={cn(
        'mx-auto w-full space-y-6 md:space-y-8',
        width === 'normal' && 'max-w-[1120px]',
        width === 'narrow' && 'max-w-3xl',
        className,
      )}
    >
      {children}
    </div>
  );
}

// ─── Abschnitt ───────────────────────────────────────────────────────────────

export function Section({
  title,
  description,
  action,
  children,
  className,
  ...rest
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Knopf oder Link rechts neben der Überschrift */
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
} & Omit<React.ComponentProps<'section'>, 'title'>) {
  return (
    <section data-section className={cn('space-y-3', className)} {...rest}>
      {(title || action) && (
        <div className="flex min-h-8 items-end gap-3 px-1 md:px-0">
          <div className="min-w-0 flex-1">
            {title && <h2 className="text-[17px] leading-6 font-semibold md:text-[15px]">{title}</h2>}
            {description && <p className="mt-0.5 text-[14px] leading-snug text-muted-foreground md:text-[13px]">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

// ─── Fläche ──────────────────────────────────────────────────────────────────

export function Panel({
  children,
  className,
  padded = false,
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  /** Innenabstand für freien Inhalt; Listen und Tabellen bringen ihren eigenen mit */
  padded?: boolean;
} & React.ComponentProps<'div'>) {
  return (
    <div
      data-panel
      className={cn('overflow-hidden rounded-xl border border-border bg-card text-card-foreground', padded && 'p-4 md:p-5', className)}
      {...rest}
    >
      {children}
    </div>
  );
}

// ─── Kennzahlen ──────────────────────────────────────────────────────────────

export function StatStrip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      data-stat-strip
      className={cn(
        // Am Handy zwei Spalten mit Linien dazwischen, am Rechner eine Reihe.
        'grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card md:flex',
        '[&>*]:border-border [&>*:nth-child(even)]:border-l [&>*:nth-child(n+3)]:border-t',
        'md:[&>*]:flex-1 md:[&>*]:border-t-0 md:[&>*:not(:first-child)]:border-l',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
  onClick,
  info,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Kleine Zeile unter der Zahl */
  hint?: React.ReactNode;
  /** Nur setzen, wenn die Farbe etwas bedeutet (Einnahme, Verlust) */
  tone?: 'positive' | 'negative';
  onClick?: () => void;
  /** Erklärsymbol neben der Beschriftung */
  info?: React.ReactNode;
}) {
  const inhalt = (
    <>
      <div className="flex items-center gap-1 text-[13px] text-muted-foreground">
        <span className="truncate">{label}</span>
        {info}
      </div>
      <div
        data-numeric
        className={cn(
          'mt-1 truncate text-[22px] leading-7 font-semibold tracking-tight md:text-2xl md:leading-8',
          tone === 'positive' && 'text-positive',
          tone === 'negative' && 'text-destructive',
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 text-[13px] text-muted-foreground max-md:line-clamp-2 md:truncate">{hint}</div>}
    </>
  );
  const klasse = 'min-w-0 px-4 py-3.5 text-left md:px-5 md:py-4';
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(klasse, 'transition-colors hover:bg-muted/50')}>
      {inhalt}
    </button>
  ) : (
    <div className={klasse}>{inhalt}</div>
  );
}

// ─── Fortschritt ─────────────────────────────────────────────────────────────

export function Meter({
  value,
  max,
  tone = 'primary',
  label,
  className,
}: {
  value: number;
  max: number;
  tone?: 'primary' | 'positive' | 'warning' | 'negative';
  /** Für Vorleseprogramme */
  label?: string;
  className?: string;
}) {
  const anteil = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        className={cn(
          'h-full rounded-full',
          tone === 'primary' && 'bg-primary',
          tone === 'positive' && 'bg-positive',
          tone === 'warning' && 'bg-warning',
          tone === 'negative' && 'bg-destructive',
        )}
        style={{ width: `${anteil * 100}%` }}
      />
    </div>
  );
}

// ─── Leerer Zustand ──────────────────────────────────────────────────────────

export function EmptyState({
  icon,
  title,
  text,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  text?: React.ReactNode;
  /** Der nächste sinnvolle Schritt */
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div data-empty className={cn('flex flex-col items-center gap-3 px-6 py-14 text-center', className)}>
      {icon && <div className="text-muted-foreground [&_svg]:h-7 [&_svg]:w-7 [&_svg]:stroke-[1.5]">{icon}</div>}
      <div className="space-y-1">
        <p className="text-[15px] font-semibold">{title}</p>
        {text && <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">{text}</p>}
      </div>
      {action}
    </div>
  );
}

// ─── Beschriftung und Wert ───────────────────────────────────────────────────

export function DefList({ children, className }: { children: React.ReactNode; className?: string }) {
  return <dl className={cn('divide-y divide-border', className)}>{children}</dl>;
}

export function DefRow({
  label,
  value,
  hint,
  strong,
  onClick,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Zweite, leisere Zeile unter der Beschriftung */
  hint?: React.ReactNode;
  /** Summenzeile */
  strong?: boolean;
  onClick?: () => void;
}) {
  const inhalt = (
    <>
      <dt className="min-w-0 flex-1">
        <span className={cn('block truncate', strong && 'font-semibold')}>{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{hint}</span>}
      </dt>
      <dd data-numeric className={cn('shrink-0 text-right', strong ? 'font-semibold' : 'text-foreground')}>{value}</dd>
    </>
  );
  const klasse = 'flex min-h-11 w-full items-center gap-4 px-4 py-2.5 text-left text-[15px] md:min-h-10 md:text-sm';
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(klasse, 'transition-colors hover:bg-muted/50')}>{inhalt}</button>
  ) : (
    <div className={klasse}>{inhalt}</div>
  );
}
