// Bausteine für Einstellungsseiten am Desktop.
//
// Eine Einstellung ist eine Zeile: links, was sie tut (mit einem Satz
// Erklärung, wenn es einen braucht), rechts das Bedienelement. Mehrere Zeilen
// stehen in einem Abschnitt mit Überschrift, getrennt durch feine Linien –
// so, wie es die Systemeinstellungen von Windows und macOS halten. Vorher war
// jede Einstellungsseite eine Karte mit eigenem Aufbau.

import { cn } from '@/lib/utils';

export function SettingsSection({
  title,
  description,
  children,
  className,
  ...rest
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
} & Omit<React.ComponentProps<'section'>, 'title'>) {
  return (
    <section className={cn('space-y-2', className)} {...rest}>
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
      </div>
      <div data-settings-group className="divide-y divide-border rounded-xl border border-border bg-card">{children}</div>
    </section>
  );
}

export function SettingsRow({
  label,
  hint,
  children,
  stacked = false,
  htmlFor,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  /** Das Bedienelement */
  children?: React.ReactNode;
  /** Bedienelement unter statt neben der Beschriftung (für breite Inhalte) */
  stacked?: boolean;
  htmlFor?: string;
}) {
  return (
    <div className={cn('px-4 py-3', stacked ? 'space-y-3' : 'flex min-h-[52px] items-center gap-6')}>
      <div className="min-w-0 flex-1">
        <label htmlFor={htmlFor} className="block text-sm font-medium">{label}</label>
        {hint && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{hint}</p>}
      </div>
      {children && <div className={cn(!stacked && 'shrink-0')}>{children}</div>}
    </div>
  );
}
