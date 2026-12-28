// Woraus sich der Gewinn zusammensetzt – als eine Rechnung von oben nach unten.

import { useMemo } from 'react';
import { useDashboardContext } from './DashboardContext';
import { fmtCurrency } from '@/lib/utils';
import { CATEGORY_LABELS } from '@/types';
import type { Category, Invoice } from '@/types';
import { istBetriebsausgabe, laeuftUeberAfa } from '@/lib/steuer/kategorien';
import { DefList, DefRow } from '@/components/ui/page';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: 'cash' | 'afa';
}

function jeKategorie(belege: Invoice[]): [string, number][] {
  const m = new Map<string, number>();
  for (const i of belege) m.set(i.category, (m.get(i.category) ?? 0) + i.brutto);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

export function BetriebsergebnisDialog({ open, onOpenChange, variant }: Props) {
  const { privacyMode, yearInvoices, selectedYear, euer, betriebsergebnis, saldo } = useDashboardContext();
  const steuer = variant === 'afa';
  const fmt = (v: number) => fmtCurrency(v, privacyMode);

  const { ein, aus, ohneAbzug, privat } = useMemo(() => {
    const privatSumme = yearInvoices.filter((i) => i.type === 'ausgabe' && !istBetriebsausgabe(i.category)).reduce((s, i) => s + i.brutto, 0);
    if (!steuer) {
      return {
        ein: jeKategorie(yearInvoices.filter((i) => i.type === 'einnahme')),
        aus: jeKategorie(yearInvoices.filter((i) => i.type === 'ausgabe' && istBetriebsausgabe(i.category))),
        ohneAbzug: 0, privat: privatSumme,
      };
    }
    // Die Beträge kommen aus dem Steuermodul: Dort ist schon berücksichtigt,
    // was nur zum Teil zählt (Bewirtung, privat Genutztes).
    const zaehlt = (liste: typeof euer.ausgabenNachKategorie) => liste
      .filter((k) => k.steuerlich !== 0 && !laeuftUeberAfa(k.category))
      .map((k): [string, number] => [k.category, k.steuerlich])
      .sort((a, b) => b[1] - a[1]);
    // Kilometerpauschale und echte Fahrzeugkosten schließen sich aus.
    const auto = euer.ausgabenNachKategorie.find((k) => k.category === 'fahrzeugkosten');
    return {
      ein: zaehlt(euer.einnahmenNachKategorie), aus: zaehlt(euer.ausgabenNachKategorie),
      ohneAbzug: auto && auto.steuerlich === 0 ? auto.betrag : 0, privat: privatSumme,
    };
  }, [yearInvoices, steuer, euer]);

  const name = (c: string) => CATEGORY_LABELS[c as Category] ?? c;
  const minus = (n: number) => `−${fmt(n)}`;
  const block = 'overflow-hidden rounded-lg border border-border';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle>{steuer ? 'Gewinn' : 'Betrieblich übrig'} {selectedYear}</DialogTitle></DialogHeader>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {steuer
            ? 'So rechnet das Finanzamt: Anschaffungen zählen nur mit der Abschreibung dieses Jahres.'
            : 'So viel Geld blieb aus dem Betrieb übrig. Anschaffungen zählen mit dem vollen Kaufpreis.'}
        </p>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Einnahmen</h3>
          <div className={block}><DefList>{ein.length ? ein.map(([c, v]) => <DefRow key={c} label={name(c)} value={fmt(v)} />) : <DefRow label="Keine" value={fmt(0)} />}</DefList></div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Betriebsausgaben</h3>
          <div className={block}>
            <DefList>
              {aus.map(([c, v]) => <DefRow key={c} label={name(c)} value={minus(v)} />)}
              {steuer && euer.afaJahresbetrag > 0 && <DefRow label="Abschreibung der Anschaffungen" value={minus(euer.afaJahresbetrag)} />}
              {steuer && euer.kmPauschaleBetrag > 0 && <DefRow label="Kilometerpauschale" value={minus(euer.kmPauschaleBetrag)} />}
              {steuer && euer.verpflegungsmehraufwand > 0 && <DefRow label="Verpflegung auf Reisen" value={minus(euer.verpflegungsmehraufwand)} />}
              {steuer && euer.zahlungsgebuehren > 0 && <DefRow label="Zahlungsgebühren" value={minus(euer.zahlungsgebuehren)} />}
              {ohneAbzug > 0 && <DefRow label={`${name('fahrzeugkosten')} über ${fmt(ohneAbzug)}`} hint="nicht abgezogen, das Fahrzeug ist privat, dafür gilt die Kilometerpauschale" value={fmt(0)} />}
            </DefList>
          </div>
        </section>

        <div className={block}><DefRow strong label={steuer ? 'Gewinn' : 'Betrieblich übrig'} value={fmt(steuer ? euer.gewinn : betriebsergebnis)} /></div>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Zum Vergleich</h3>
          <div className={block}>
            <DefList>
              {steuer
                ? <DefRow label="Betrieblich übrig" hint="Anschaffungen mit dem vollen Kaufpreis" value={fmt(betriebsergebnis)} />
                : <DefRow label="Gewinn für die Steuer" hint="Anschaffungen nur mit der Abschreibung" value={fmt(euer.gewinn)} />}
              <DefRow label="Übrig nach allem" hint={privat > 0 ? `auch nach ${fmt(privat)} für Privates und Vorsorge` : 'Einnahmen minus alle Ausgaben'} value={fmt(saldo)} />
            </DefList>
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}
