// Entwurf und Verlauf für „Rechnung schreiben".
//
// Entwurf: Was gerade im Formular steht. Vorher lag das nur im Speicher der
// Seite – wer kurz in die Belege wechselte, um etwas nachzusehen, fand danach
// ein leeres Formular vor. Jetzt wird jede Änderung im Gerät festgehalten und
// beim nächsten Öffnen wiederhergestellt.
//
// Verlauf: Die zuletzt fertiggestellten Rechnungen mit ihren Positionen. Die
// Belegtabelle kennt von einer Rechnung nur Summe und PDF, nicht die Zeilen –
// „dieselbe Rechnung wie letzten Monat" ließ sich deshalb nie übernehmen. Der
// Verlauf steht in der Einstellungstabelle der Datenbank und wandert damit in
// jede Sicherung.
//
// Beides ist reine Ergänzung: Fehlt der Eintrag oder ist er unlesbar, verhält
// sich die Seite wie zuvor.

import type { LineItem } from '@/types/template';
import { getSetting, setSetting } from '@/lib/db';

export interface RechnungsEntwurf {
  feld: Record<string, string>;
  positionen: LineItem[];
  nachlass: number;
  mwstSatz: number;
  vorlageId: string;
  /** Zahlungsziel in Tagen – daraus ergibt sich „Fällig bis" */
  zahlungsziel?: number;
  projektId?: string;
}

const ENTWURF_KEY = 'Klevr-rechnung-entwurf';
const VERLAUF_KEY = 'rechnung.verlauf';
const VERLAUF_LAENGE = 40;

function istPosition(p: unknown): p is LineItem {
  const x = p as Partial<LineItem> | null;
  return !!x && typeof x.id === 'string' && typeof x.description === 'string'
    && typeof x.quantity === 'number' && typeof x.unitPrice === 'number';
}

/** Prüft, ob ein gespeicherter Stand brauchbar ist – sonst lieber leer anfangen. */
function alsEntwurf(roh: unknown): RechnungsEntwurf | null {
  const e = roh as Partial<RechnungsEntwurf> | null;
  if (!e || typeof e !== 'object') return null;
  if (!e.feld || typeof e.feld !== 'object') return null;
  if (!Array.isArray(e.positionen) || !e.positionen.every(istPosition) || e.positionen.length === 0) return null;
  return {
    feld: Object.fromEntries(
      Object.entries(e.feld).filter(([, v]) => typeof v === 'string'),
    ) as Record<string, string>,
    positionen: e.positionen,
    nachlass: typeof e.nachlass === 'number' ? e.nachlass : 0,
    mwstSatz: typeof e.mwstSatz === 'number' ? e.mwstSatz : 0,
    vorlageId: typeof e.vorlageId === 'string' ? e.vorlageId : '',
    zahlungsziel: typeof e.zahlungsziel === 'number' ? e.zahlungsziel : undefined,
    projektId: typeof e.projektId === 'string' ? e.projektId : undefined,
  };
}

/** Steht in dem Stand überhaupt etwas, das sich aufzuheben lohnt? */
export function hatInhalt(e: Pick<RechnungsEntwurf, 'feld' | 'positionen'>): boolean {
  if ((e.feld.receiver_name ?? '').trim() || (e.feld.receiver_address ?? '').trim()) return true;
  if ((e.feld.subject ?? '').trim() || (e.feld.notes ?? '').trim()) return true;
  return e.positionen.some((p) => p.description.trim() !== '' || p.unitPrice !== 0);
}

export function ladeEntwurf(): RechnungsEntwurf | null {
  try {
    const roh = localStorage.getItem(ENTWURF_KEY);
    if (!roh) return null;
    const e = alsEntwurf(JSON.parse(roh));
    return e && hatInhalt(e) ? e : null;
  } catch {
    return null;
  }
}

export function speichereEntwurf(e: RechnungsEntwurf): void {
  try {
    if (hatInhalt(e)) localStorage.setItem(ENTWURF_KEY, JSON.stringify(e));
    else localStorage.removeItem(ENTWURF_KEY);
  } catch { /* Voller oder gesperrter Speicher: dann eben ohne Entwurf. */ }
}

export function verwerfeEntwurf(): void {
  try { localStorage.removeItem(ENTWURF_KEY); } catch { /* siehe oben */ }
}

// ─── Verlauf ─────────────────────────────────────────────────────────────────

export interface VerlaufEintrag extends RechnungsEntwurf {
  nummer: string;
  /** ISO-Datum der Rechnung */
  datum: string;
  kunde: string;
  brutto: number;
}

export async function ladeVerlauf(): Promise<VerlaufEintrag[]> {
  try {
    const roh = await getSetting(VERLAUF_KEY);
    if (!roh) return [];
    const liste = JSON.parse(roh) as unknown;
    if (!Array.isArray(liste)) return [];
    const gut: VerlaufEintrag[] = [];
    for (const x of liste) {
      const e = alsEntwurf(x);
      const v = x as Partial<VerlaufEintrag>;
      if (e && typeof v.nummer === 'string' && typeof v.kunde === 'string') {
        gut.push({
          ...e,
          nummer: v.nummer,
          datum: typeof v.datum === 'string' ? v.datum : '',
          kunde: v.kunde,
          brutto: typeof v.brutto === 'number' ? v.brutto : 0,
        });
      }
    }
    return gut;
  } catch {
    return [];
  }
}

/** Setzt die Rechnung an den Anfang des Verlaufs; ältere fallen hinten heraus. */
export async function merkeRechnung(eintrag: VerlaufEintrag): Promise<VerlaufEintrag[]> {
  const bisher = await ladeVerlauf();
  const neu = [eintrag, ...bisher.filter((x) => x.nummer !== eintrag.nummer)].slice(0, VERLAUF_LAENGE);
  try {
    await setSetting(VERLAUF_KEY, JSON.stringify(neu));
  } catch { /* Der Verlauf ist eine Bequemlichkeit – die Rechnung selbst ist gebucht. */ }
  return neu;
}

/** Die jüngste Rechnung an diesen Kunden, falls es eine gibt. */
export function letzteAn(verlauf: VerlaufEintrag[], kunde: string): VerlaufEintrag | undefined {
  const name = kunde.trim().toLowerCase();
  if (!name) return undefined;
  return verlauf.find((v) => v.kunde.trim().toLowerCase() === name);
}

/**
 * Alle je berechneten Leistungen, jüngste zuerst und ohne Doppelte – als
 * Vorschläge für die Beschreibung einer neuen Position.
 */
export function bekannteLeistungen(verlauf: VerlaufEintrag[]): LineItem[] {
  const gesehen = new Set<string>();
  const liste: LineItem[] = [];
  for (const v of verlauf) {
    for (const p of v.positionen) {
      const text = p.description.trim();
      if (!text || gesehen.has(text.toLowerCase())) continue;
      gesehen.add(text.toLowerCase());
      liste.push(p);
    }
  }
  return liste.slice(0, 60);
}
