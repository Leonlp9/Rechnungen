// Vorgaben für „Rechnung schreiben".
//
// Was hier steht, füllt jede neue Rechnung vor: wie viele Tage der Kunde Zeit
// hat und womit die Rechnungsnummer beginnt. Beides liegt in der
// Einstellungstabelle der Datenbank und gehört damit zur Sicherung.

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { FormGroup, FormRow, FIELD } from '@/components/ui/form-list';
import { ListGroup, ListRow } from '@/components/ui/list-group';
import { SettingsRow, SettingsSection } from '@/components/settings/SettingsRow';
import { getSetting, peekNextInvoiceNumber, setSetting } from '@/lib/db';
import { useIsMobile } from '@/hooks/useIsMobile';

export function RechnungenTab() {
  const isMobile = useIsMobile();
  const [tage, setTage] = useState('14');
  const [praefix, setPraefix] = useState('R');
  const [naechste, setNaechste] = useState('');

  useEffect(() => {
    Promise.all([getSetting('invoice_payment_days'), getSetting('invoice_number_prefix')])
      .then(([t, p]) => {
        if (t && /^\d+$/.test(t)) setTage(t);
        if (p && p.trim()) setPraefix(p.trim());
      })
      .catch(() => { /* Dann stehen die Vorgaben da. */ });
  }, []);

  useEffect(() => {
    let aktuell = true;
    peekNextInvoiceNumber(praefix.trim() || 'R')
      .then((n) => { if (aktuell) setNaechste(n); })
      .catch(() => { if (aktuell) setNaechste(''); });
    return () => { aktuell = false; };
  }, [praefix]);

  const speichereTage = async () => {
    const n = Math.max(0, Math.min(365, Number.parseInt(tage, 10) || 0));
    setTage(String(n));
    try {
      await setSetting('invoice_payment_days', String(n));
    } catch (e) {
      toast.error('Das Zahlungsziel ließ sich nicht speichern: ' + String(e));
    }
  };

  const speicherePraefix = async () => {
    // Nur Zeichen, die in Dateinamen und in der E-Rechnung unproblematisch sind.
    const sauber = praefix.trim().replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'R';
    setPraefix(sauber);
    try {
      await setSetting('invoice_number_prefix', sauber);
    } catch (e) {
      toast.error('Der Nummernkreis ließ sich nicht speichern: ' + String(e));
    }
  };

  const nummernHinweis = naechste
    ? `Die nächste Rechnung bekommt ${naechste}. Jedes Kürzel zählt für sich und beginnt jedes Jahr bei 001.`
    : 'Jedes Kürzel zählt für sich und beginnt jedes Jahr bei 001.';

  if (isMobile) {
    return (
      <div className="space-y-8">
        <FormGroup title="Neue Rechnungen" footer="Kunden mit eigenem Zahlungsziel behalten ihres.">
          <FormRow label="Zahlungsziel">
            <input
              className={FIELD}
              inputMode="numeric"
              value={tage}
              onChange={(e) => setTage(e.target.value.replace(/\D/g, ''))}
              onBlur={() => void speichereTage()}
              aria-label="Zahlungsziel in Tagen"
            />
            <span className="ml-1.5 text-[17px] text-muted-foreground">Tage</span>
          </FormRow>
        </FormGroup>
        <FormGroup title="Rechnungsnummer" footer={nummernHinweis}>
          <FormRow label="Kürzel">
            <input
              className={FIELD}
              value={praefix}
              onChange={(e) => setPraefix(e.target.value)}
              onBlur={() => void speicherePraefix()}
              aria-label="Kürzel der Rechnungsnummer"
            />
          </FormRow>
        </FormGroup>
        <ListGroup>
          <ListRow label="Vorlagen" hint="Aussehen deiner Rechnungen" to="/invoice-designer" />
          <ListRow label="Kunden" hint="Anschriften und Zahlungsziele" to="/customers" />
        </ListGroup>
      </div>
    );
  }

  return (
    <>
      <SettingsSection title="Neue Rechnungen" description="Womit eine neue Rechnung vorbelegt ist. Im Formular lässt sich alles ändern.">
        <SettingsRow label="Zahlungsziel" hint="Kunden mit eigenem Zahlungsziel behalten ihres." htmlFor="einst-zahlungsziel">
          <div className="flex items-center gap-2">
            <Input
              id="einst-zahlungsziel"
              inputMode="numeric"
              value={tage}
              onChange={(e) => setTage(e.target.value.replace(/\D/g, ''))}
              onBlur={() => void speichereTage()}
              className="w-16 text-right"
            />
            <span className="text-sm text-muted-foreground">Tage</span>
          </div>
        </SettingsRow>
        <SettingsRow label="Kürzel der Rechnungsnummer" hint={nummernHinweis} htmlFor="einst-praefix">
          <Input
            id="einst-praefix"
            value={praefix}
            onChange={(e) => setPraefix(e.target.value)}
            onBlur={() => void speicherePraefix()}
            className="w-24"
          />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Dazu gehört">
        {[
          { to: '/invoice-designer', label: 'Vorlagen', hint: 'Aussehen deiner Rechnungen: Kopf, Spalten, Fußzeile' },
          { to: '/customers', label: 'Kunden', hint: 'Anschriften und Zahlungsziele' },
        ].map((x) => (
          <Link key={x.to} to={x.to} className="flex min-h-[52px] items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/60">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{x.label}</span>
              <span className="mt-0.5 block text-[13px] text-muted-foreground">{x.hint}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
      </SettingsSection>
    </>
  );
}
