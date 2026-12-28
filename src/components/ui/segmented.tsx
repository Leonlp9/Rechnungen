// Segmentierte Auswahl („segmented control").
//
// Bisher war das an jeder Stelle ein eigenes Stück Markup – mal mit Rahmen,
// mal ohne, mit unterschiedlichen Radien und Schriftgrößen. Hier einmal in
// iOS-Maßen: Spur 32 pt hoch, Radius 9 pt, der ausgewählte Reiter als
// erhabene Kachel mit 7 pt Radius, Beschriftung 13 pt halbfett.
//
// Die Farben bleiben themenneutral; `.apple26` legt über `[data-segmented]`
// die Systemfarben darüber (siehe App.css).

import { cn } from '@/lib/utils';

interface Props<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  className?: string;
}

export function Segmented<T extends string>({ value, onChange, options, className }: Props<T>) {
  return (
    <div data-segmented className={cn('flex shrink-0 overflow-hidden rounded-md border border-input bg-background', className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            data-selected={selected || undefined}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-8 flex-1 px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-offset-[-2px] md:min-h-0 [&+button]:border-l [&+button]:border-input',
              selected ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
