// Ein Formularfeld am Rechner: Beschriftung, Bedienelement, optional ein Satz
// Erklärung oder eine Fehlermeldung – immer mit denselben Abständen.
//
// Vorher stand an jeder Stelle `<div><Label/><Input/></div>` mit eigenem
// Abstand (oder keinem), mal fett, mal grau, mal mit Sternchen. Auf dem Handy
// bleibt es bei den Formularzeilen aus `form-list.tsx`.

import { useId } from 'react';
import { cn } from '@/lib/utils';

export function Field({
  label,
  hint,
  error,
  optional,
  className,
  children,
}: {
  label: React.ReactNode;
  /** Ein Satz Erklärung unter dem Feld */
  hint?: React.ReactNode;
  /** Fehlermeldung – ersetzt die Erklärung */
  error?: React.ReactNode;
  /** Kennzeichnet freiwillige Angaben. Pflicht ist der Normalfall und bleibt unmarkiert. */
  optional?: boolean;
  className?: string;
  /** Genau ein Bedienelement; es bekommt `id` und `aria-describedby` gereicht */
  children: React.ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}) {
  const auto = useId();
  const id = children.props.id ?? auto;
  const hinweisId = hint || error ? `${id}-hinweis` : undefined;
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-[13px] text-muted-foreground">
        {label}
        {optional && <span className="text-muted-foreground/70"> (freiwillig)</span>}
      </label>
      {/* Das Feld bekommt die Kennung über cloneElement, damit Beschriftung und
          Hinweis für Vorleseprogramme dazugehören. */}
      <FieldControl id={id} describedBy={hinweisId} invalid={!!error}>{children}</FieldControl>
      {(error || hint) && (
        <p id={hinweisId} className={cn('text-[13px] leading-snug', error ? 'text-destructive' : 'text-muted-foreground')}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

import { cloneElement } from 'react';

function FieldControl({
  id, describedBy, invalid, children,
}: {
  id: string;
  describedBy?: string;
  invalid: boolean;
  children: React.ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}) {
  return cloneElement(children, {
    id,
    'aria-describedby': describedBy,
    ...(invalid ? { 'aria-invalid': true } : null),
  });
}

/** Mehrzeiliges Textfeld im Aussehen der übrigen Eingabefelder. */
export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="input"
      className={cn(
        'w-full min-w-0 resize-y rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm',
        className,
      )}
      {...props}
    />
  );
}
