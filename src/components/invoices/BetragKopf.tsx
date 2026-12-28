// Der gebuchte Betrag, einmal und groß. Bei Fremdwährung steht darunter,
// was auf dem Beleg steht und mit welchem Kurs gerechnet wurde.

import { AlertTriangle } from 'lucide-react';
import { fmtOriginal, normalizeCurrency } from '@/lib/currency';
import { fmtCurrency } from '@/lib/utils';
import { useStichtagskurs } from '@/hooks/useStichtagskurs';
import type { Invoice } from '@/types';

interface Props {
  invoice: Invoice;
  type: Invoice['type'];
  /** Aktuelle Formularwerte, Betrag in Belegwährung */
  brutto: number;
  currency: string;
  date: string;
  privacyMode: boolean;
}

const fmtKurs = (rate: number) =>
  rate.toLocaleString('de-DE', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const fmtDatum = (d: string) =>
  new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function BetragKopf({ invoice, type, brutto, currency, date, privacyMode }: Props) {
  const code = normalizeCurrency(currency);
  const fremd = code !== 'EUR';
  // Solange Währung und Datum stimmen, gilt der mit dem Beleg eingefrorene Kurs.
  const eingefroren =
    fremd &&
    code === normalizeCurrency(invoice.currency) &&
    date === invoice.date &&
    invoice.fx_source !== 'pending' &&
    !!invoice.fx_rate;
  const kurs = useStichtagskurs(code, date, fremd && !eingefroren);

  const rate = !fremd ? 1 : eingefroren ? invoice.fx_rate! : kurs.kind === 'ok' ? kurs.rate : null;
  const kursDatum = eingefroren ? invoice.fx_date : kurs.kind === 'ok' ? kurs.rateDate : '';
  const wert = (type === 'ausgabe' ? -1 : 1) * (brutto || 0) || 0;

  return (
    <div>
      <p className="font-heading text-3xl font-semibold leading-tight tabular-nums">
        {rate !== null
          ? fmtCurrency(wert * rate, privacyMode).replace('-', '−')
          : privacyMode ? '••••' : fmtOriginal(wert, code).replace('-', '−')}
      </p>
      {fremd && rate !== null && (
        <p className="mt-0.5 text-sm text-muted-foreground">
          {privacyMode ? '••••' : fmtOriginal(brutto || 0, code)}, Kurs {fmtKurs(rate)}
          {kursDatum && ` vom ${fmtDatum(kursDatum)}`}
          {eingefroren && invoice.fx_source === 'manual' && ' (manuell gesetzt)'}
        </p>
      )}
      {fremd && rate === null && (kurs.kind === 'error' ? (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Kurs nicht abrufbar. Der Beleg wird umgerechnet, sobald wieder Netz da ist. Bis dahin zählt der {code}-Betrag.</span>
        </p>
      ) : (
        <p className="mt-0.5 text-sm text-muted-foreground">Kurs wird ermittelt …</p>
      ))}
    </div>
  );
}
