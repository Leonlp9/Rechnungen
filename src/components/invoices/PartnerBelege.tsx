// Linke Spalte der Beleg-Ansicht: alle Belege derselben Person oder Firma.

import { useEffect, useRef } from 'react';
import { Lock } from 'lucide-react';
import { cn, fmtCurrency } from '@/lib/utils';
import type { Invoice } from '@/types';

const schluessel = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');

/** Belege desselben Partners, neueste zuerst. Groß-/Kleinschreibung und
 *  Leerzeichen zählen nicht. Ohne Namen steht jeder Beleg für sich. */
export function belegeVonPartner(invoices: Invoice[], aktuell: Invoice): Invoice[] {
  const key = schluessel(aktuell.partner);
  return invoices
    .filter((i) => i.id === aktuell.id || (key !== '' && schluessel(i.partner) === key))
    .sort((a, b) => b.date.localeCompare(a.date));
}

interface Props {
  partner: string;
  belege: Invoice[];
  aktivId: string;
  privacyMode: boolean;
  onSelect: (id: string) => void;
}

export function PartnerBelege({ partner, belege, aktivId, privacyMode, onSelect }: Props) {
  const aktivRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { aktivRef.current?.scrollIntoView({ block: 'nearest' }); }, [aktivId]);

  return (
    <nav aria-label={`Belege von ${partner || 'Ohne Namen'}`} className="hidden w-60 shrink-0 flex-col border-r border-border lg:flex">
      <div className="px-4 pb-2 pt-4">
        <p className="truncate text-sm font-semibold" title={partner}>{partner || 'Ohne Namen'}</p>
        <p className="text-xs text-muted-foreground">{belege.length === 1 ? '1 Beleg' : `${belege.length} Belege`}</p>
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {belege.map((b) => {
          const aktiv = b.id === aktivId;
          return (
            <button
              key={b.id}
              ref={aktiv ? aktivRef : undefined}
              type="button"
              aria-current={aktiv || undefined}
              onClick={() => { if (!aktiv) onSelect(b.id); }}
              className={cn(
                'block w-full rounded-md px-2 py-2 text-left transition-colors focus-visible:outline-offset-[-2px]',
                aktiv ? 'bg-accent' : 'hover:bg-muted',
              )}
            >
              <span className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-medium" title={b.description}>{b.description || 'Ohne Beschreibung'}</span>
                <span className="shrink-0 tabular-nums">
                  {fmtCurrency(b.type === 'ausgabe' ? -b.brutto || 0 : b.brutto, privacyMode).replace('-', '−')}
                </span>
              </span>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {b.date.split('-').reverse().join('.')}
                {b.is_locked && <Lock className="h-3 w-3" aria-label="Festgeschrieben" />}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
