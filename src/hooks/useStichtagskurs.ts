import { useEffect, useState } from 'react';
import { getRate, normalizeCurrency } from '@/lib/currency';

export type KursState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; rate: number; rateDate: string }
  | { kind: 'error'; message: string };

/** Kurs zum Belegdatum. Bei Euro, ohne Datum oder mit `aktiv = false` bleibt er „idle". */
export function useStichtagskurs(currency: string, date: string, aktiv = true): KursState {
  const code = normalizeCurrency(currency);
  const [state, setState] = useState<KursState>({ kind: 'idle' });

  useEffect(() => {
    if (!aktiv || code === 'EUR' || !date) {
      setState({ kind: 'idle' });
      return;
    }
    let cancelled = false;
    setState({ kind: 'loading' });
    getRate(code, date)
      .then((r) => { if (!cancelled) setState({ kind: 'ok', rate: r.rate, rateDate: r.rateDate }); })
      .catch((e) => {
        if (!cancelled) setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
      });
    return () => { cancelled = true; };
  }, [aktiv, code, date]);

  return state;
}
