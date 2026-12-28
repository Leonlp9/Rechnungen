// Prüft den ganzen Bestand im Zusammenhang: Belege, Fahrten, Kontoumsätze und
// die Angaben aus den Einstellungen. Alles hier ist gerechnet, nichts geraten –
// es läuft sofort, offline und ohne KI. Was Ermessen braucht, macht `ki.ts`.

import { CATEGORY_LABELS, type Category, type Invoice } from '@/types';
import type { BankTransactionRow, Fahrt } from '@/lib/db';
import { detectIssues } from '@/hooks/useDataIssues';
import { istBetriebsausgabe, laeuftUeberAfa, zaehltZumUmsatz } from '@/lib/steuer/kategorien';
import { kleinunternehmerStatus, type SteuerProfil } from '@/lib/steuer/gewinn';
import { erstattungsRechnung, type AutoWahl } from './autobelege';
import { werteFuer } from '@/lib/steuer/jahreswerte';
import { steuerLautRechnung } from './steuerzeile';
import { laufnummer, vergleiche } from './belegnummer';

export type Art = 'doppelt' | 'fehlt' | 'falsch' | 'tipp';
export type Schwere = 'wichtig' | 'pruefen' | 'hinweis';

export interface Posten {
  id: string;
  name: string;
  text: string;
  betrag: number;
  belege: string[];
  /** Beschriftung des Knopfs, der die Zeile wegräumt */
  weg: string;
  /** Zeigt den Knopf „Ausland" (§ 13b) */
  ausland?: boolean;
}

export interface Befund {
  /** Bleibt gleich, solange dieselben Belege betroffen sind – daran hängt „Passt so". */
  id: string;
  art: Art;
  schwere: Schwere;
  titel: string;
  text: string;
  belege: string[];
  /** Zeilen ohne eigenen Beleg: Fahrten, Kontoumsätze */
  zeilen?: string[];
  /** Einzelne Zeilen, die sich getrennt erledigen lassen */
  posten?: Posten[];
  /** Kategorien, auf die man alle Belege mit einem Klick stellen kann */
  umstellen?: Category[];
  /** Reisetage, die man mit einem Klick eintragen kann */
  reise?: { voll: number; teil: number };
  /** Belege fürs Auto: was je Beleg eingestellt ist */
  autoWahl?: Record<string, AutoWahl>;
  /** Um wie viel Geld es geht */
  betrag?: number;
  /** Seite, auf der man es behebt */
  ziel?: { pfad: string; name: string };
  quelle: 'regel' | 'ki';
}

export interface PruefDaten {
  invoices: Invoice[];
  fahrten: Fahrt[];
  bank: BankTransactionRow[];
  jahr: number;
  heute: Date;
  profil: SteuerProfil;
  angestellt: boolean;
  gruendungsjahr: number;
  reiseTage: number;
  entwuerfe: number;
  /** Mit „Passt so" weggeräumte Meldungen und Zeilen */
  ignoriert?: Set<string>;
  /** Von Hand eingestellt, je Beleg */
  autoWahl?: Record<string, AutoWahl>;
}

const TAG = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const euro = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const zeit = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).getTime();
const tageZwischen = (a: string, b: string) => Math.round(Math.abs(zeit(a) - zeit(b)) / TAG);
const datum = (iso: string) => new Date(zeit(iso)).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const norm = (s: string) => (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const ortNorm = (s: string) => norm(s).split(' ').sort().join(' ');
const summe = (l: Invoice[]) => round2(l.reduce((s, i) => s + i.brutto, 0));
const anzahl = (n: number, eins: string, viele: string) => (n === 1 ? `1 ${eins}` : `${n} ${viele}`);
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** Kurzer, fester Fingerabdruck – die Liste der Belege kann lang sein. */
function kennung(regel: string, teile: string[]): string {
  let h = 5381;
  for (const z of [...teile].sort().join('|')) h = ((h * 33) ^ z.charCodeAt(0)) >>> 0;
  return `${regel}-${teile.length}-${h.toString(36)}`;
}

// ─── Doppelt ─────────────────────────────────────────────────────────────────

function doppelteBelege(alle: Invoice[], jahr: number): Befund[] {
  const befunde: Befund[] = [];
  const gruppen = new Map<string, Invoice[]>();
  for (const i of alle) {
    if (i.type === 'info' || i.brutto === 0) continue;
    const k = `${i.type}|${norm(i.partner)}|${i.brutto.toFixed(2)}`;
    gruppen.set(k, [...(gruppen.get(k) ?? []), i]);
  }
  for (const gruppe of gruppen.values()) {
    if (gruppe.length < 2) continue;
    const gleich = new Set<Invoice>();
    const unklar = new Set<Invoice>();
    for (let a = 0; a < gruppe.length; a++) {
      for (let b = a + 1; b < gruppe.length; b++) {
        const v = vergleiche(gruppe[a], gruppe[b]);
        if (v === 'derselbe') { gleich.add(gruppe[a]); gleich.add(gruppe[b]); }
        // Ohne Nummer zählt nur, was am selben oder nächsten Tag liegt. Sonst
        // wäre jedes Abo mit festem Betrag verdächtig.
        else if (v === 'unklar' && tageZwischen(gruppe[a].date, gruppe[b].date) <= 1) {
          unklar.add(gruppe[a]); unklar.add(gruppe[b]);
        }
      }
    }
    const melde = (liste: Invoice[], sicher: boolean) => {
      if (liste.length < 2 || !liste.some((i) => i.year === jahr)) return;
      befunde.push({
        id: kennung('doppelt', liste.map((i) => i.id)), art: 'doppelt', schwere: sicher ? 'wichtig' : 'pruefen',
        titel: `${liste[0].partner}: ${sicher ? 'derselbe Beleg' : 'vielleicht derselbe Beleg'} ${liste.length === 2 ? 'zweimal' : `${liste.length}-mal`}`,
        text: sicher
          ? 'Betrag und Belegnummer oder Datei stimmen überein. Lösche alle bis auf einen.'
          : 'Betrag und Tag stimmen überein, und in den PDFs steht keine Nummer, die sie unterscheidet. Öffne sie und vergleiche.',
        belege: liste.map((i) => i.id), betrag: round2(liste[0].brutto * (liste.length - 1)), quelle: 'regel',
      });
    };
    melde([...gleich], true);
    melde([...unklar].filter((i) => !gleich.has(i)), false);
  }
  return befunde;
}

/** Kosten, die mit der Kilometerpauschale schon abgegolten sind. */
const FAHRZEUG = /\b(tankstelle|tankf[uü]llung|tanken|super e(5|10)|superbenzin|diesel|adblue|hauptuntersuchung|t[uü]v|kfz|autoversicherung|reifenwechsel|winterreifen|sommerreifen|[oö]lwechsel|inspektion|autowerkstatt|autow[aä]sche|waschanlage|adac)\b/i;

function fahrzeugUndPauschale(belege: Invoice[], dienst: Fahrt[], d: PruefDaten): Befund[] {
  const km = dienst.reduce((s, f) => s + f.km, 0);
  const befunde: Befund[] = [];
  const gebucht = belege.filter((i) => i.type === 'ausgabe' && i.category === 'fahrzeugkosten');
  const woanders = belege.filter((i) => i.type === 'ausgabe' && i.category !== 'fahrzeugkosten'
    && istBetriebsausgabe(i.category) && FAHRZEUG.test(`${i.partner} ${i.description}`));

  if (!d.profil.fahrzeugImBetriebsvermoegen && woanders.length > 0 && km > 0) {
    befunde.push({
      id: kennung('auto-doppelt', woanders.map((i) => i.id)), art: 'doppelt', schwere: 'wichtig',
      titel: 'Autokosten zusätzlich zur Kilometerpauschale',
      text: `Für deine Dienstfahrten zählt schon die Pauschale. Diese ${anzahl(woanders.length, 'Ausgabe wird', 'Ausgaben werden')} trotzdem noch einmal abgezogen, weil die Kategorie nicht „${CATEGORY_LABELS.fahrzeugkosten}" ist. Stell sie darauf um, dann zählt es nur einmal.`,
      belege: woanders.map((i) => i.id), betrag: summe(woanders), quelle: 'regel',
    });
  }
  if (!d.profil.fahrzeugImBetriebsvermoegen && gebucht.length > 0) {
    const pauschale = round2(km * d.profil.kmPauschale);
    const wahl: Record<string, AutoWahl> = {};
    const rechnungen = new Map<string, string>();
    for (const i of gebucht) {
      const r = erstattungsRechnung(i, d.invoices);
      wahl[i.id] = d.autoWahl?.[i.id] ?? (r ? 'erstattet' : 'pauschale');
      if (r && wahl[i.id] === 'erstattet') rechnungen.set(r.id, r.description || r.partner);
    }
    const erstattet = gebucht.filter((i) => wahl[i.id] === 'erstattet');
    befunde.push(km > 0 ? {
      id: kennung('auto-pauschale', gebucht.map((i) => i.id)), art: 'doppelt', schwere: 'hinweis',
      titel: 'Autokosten und Kilometerpauschale',
      text: `Deine Dienstfahrten zählen voll mit ${euro(pauschale)} Pauschale. Darin stecken Tanken, TÜV und Werkstatt schon, deshalb zieht Klevr diese Belege nicht noch einmal ab.${
        erstattet.length > 0
          ? ` Erstattet bekommen hast du ${euro(summe(erstattet))}${rechnungen.size > 0 ? ` über ${[...rechnungen.values()].join(', ')}` : ''}. ${rechnungen.size > 0 ? 'Das Geld zählt dort als Einnahme' : 'Das Geld muss als Einnahme gebucht sein'}, die Fahrten bleiben trotzdem drin.`
          : ''} Stell bei jedem Beleg ein, was zutrifft.`,
      belege: gebucht.map((i) => i.id), autoWahl: wahl, betrag: summe(gebucht), quelle: 'regel',
    } : {
      id: kennung('auto-ohne-fahrt', gebucht.map((i) => i.id)), art: 'fehlt', schwere: 'pruefen',
      titel: 'Autokosten, aber keine Dienstfahrt',
      text: 'Beim privaten Auto zählen nur gefahrene Dienstkilometer, die Belege selbst nicht. Im Fahrtenbuch steht für dieses Jahr keine. Trag die Fahrten nach, falls es welche gab.',
      belege: gebucht.map((i) => i.id), betrag: summe(gebucht), ziel: { pfad: '/fahrtenbuch', name: 'Fahrtenbuch' }, quelle: 'regel',
    });
  }
  return befunde;
}

const fahrtText = (f: Fahrt) => `${datum(f.datum)}: ${f.abfahrt} nach ${f.ziel}, ${f.km.toLocaleString('de-DE')} km`;

/** Luftlinie in Kilometern */
function luftlinie(f: Fahrt): number | null {
  if (!f.abfahrt_lat || !f.abfahrt_lon || !f.ziel_lat || !f.ziel_lon) return null;
  const r = Math.PI / 180;
  const h = Math.sin(((f.ziel_lat - f.abfahrt_lat) * r) / 2) ** 2
    + Math.cos(f.abfahrt_lat * r) * Math.cos(f.ziel_lat * r) * Math.sin(((f.ziel_lon - f.abfahrt_lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function pruefeFahrten(fahrten: Fahrt[]): Befund[] {
  const ziel = { pfad: '/fahrtenbuch', name: 'Fahrtenbuch' };
  const befunde: Befund[] = [];
  const gruppen = new Map<string, Fahrt[]>();
  for (const f of fahrten) {
    const k = `${f.datum}|${ortNorm(f.abfahrt)}|${ortNorm(f.ziel)}`;
    gruppen.set(k, [...(gruppen.get(k) ?? []), f]);
  }
  for (const g of gruppen.values()) {
    if (g.length < 2) continue;
    befunde.push({
      id: kennung('fahrt-doppelt', g.map((f) => String(f.id))), art: 'doppelt', schwere: 'pruefen',
      titel: 'Dieselbe Fahrt mehrfach am selben Tag',
      text: 'Start, Ziel und Tag sind gleich. Bist du die Strecke wirklich so oft in diese Richtung gefahren?',
      belege: [], zeilen: g.map(fahrtText), ziel, quelle: 'regel',
    });
  }
  const komisch = fahrten.filter((f) => {
    const l = luftlinie(f);
    return l !== null && l > 3 && (f.km < l * 0.98 || f.km > l * 2.5);
  });
  if (komisch.length > 0) befunde.push({
    id: kennung('fahrt-km', komisch.map((f) => String(f.id))), art: 'falsch', schwere: 'pruefen',
    titel: 'Kilometer passen nicht zur Strecke',
    text: 'Eingetragen ist weniger als die Luftlinie oder mehr als das Zweieinhalbfache davon.',
    belege: [], zeilen: komisch.map(fahrtText), ziel, quelle: 'regel',
  });
  const ohneZweck = fahrten.filter((f) => f.art === 'dienst' && !f.zweck?.trim());
  if (ohneZweck.length > 0) befunde.push({
    id: kennung('fahrt-zweck', ohneZweck.map((f) => String(f.id))), art: 'fehlt', schwere: 'pruefen',
    titel: 'Dienstfahrten ohne Zweck',
    text: 'Ohne Grund für die Fahrt kann das Finanzamt sie streichen.',
    belege: [], zeilen: ohneZweck.map(fahrtText), ziel, quelle: 'regel',
  });
  return befunde;
}

// ─── Fehlt ───────────────────────────────────────────────────────────────────

/** Monatliche Zahlungen mit gleichem Betrag: Lücken dazwischen und am Ende. */
function lueckenInAbos(alle: Invoice[], jahr: number, heute: Date): Befund[] {
  const befunde: Befund[] = [];
  const reihen: Invoice[][] = [];
  const sortiert = alle
    .filter((i) => i.type === 'ausgabe' && i.brutto > 0 && i.category !== 'privat' && i.category !== 'privatentnahme' && !i.storno_of)
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const i of sortiert) {
    const reihe = reihen.find((r) => norm(r[0].partner) === norm(i.partner) && r[0].category === i.category
      && Math.abs(r[r.length - 1].brutto - i.brutto) <= r[r.length - 1].brutto * 0.02);
    if (reihe) reihe.push(i); else reihen.push([i]);
  }
  for (const r of reihen) {
    if (r.length < 3) continue;
    const abstaende = r.slice(1).map((x, n) => tageZwischen(x.date, r[n].date));
    const monatlich = abstaende.filter((t) => t >= 26 && t <= 35).length;
    if (monatlich < 2 || monatlich < abstaende.length * 0.6) continue;
    const fehlt: Date[] = [];
    abstaende.forEach((tage, n) => {
      // Folgen die Nummern direkt aufeinander, gab es dazwischen keine Rechnung
      const a = laufnummer(r[n]);
      const b = laufnummer(r[n + 1]);
      if (b && (b.nr === 1 || (a?.reihe === b.reihe && b.nr === a.nr + 1))) return;
      const monate = Math.round(tage / 30.4);
      const start = new Date(zeit(r[n].date));
      for (let m = 1; m < monate; m++) fehlt.push(new Date(start.getFullYear(), start.getMonth() + m, 1));
    });
    const letzter = r[r.length - 1];
    const kasse = letzter.category === 'krankenkasse';
    const seither = (heute.getTime() - zeit(letzter.date)) / TAG;
    // Ein beendetes Abo ist keine Lücke. Die Krankenkasse läuft dagegen immer weiter.
    if (seither > 38 && (kasse || seither <= 75)) {
      const start = new Date(zeit(letzter.date));
      for (let m = 1; m <= Math.floor((seither - 7) / 30.4); m++) fehlt.push(new Date(start.getFullYear(), start.getMonth() + m, 1));
    }
    const imJahr = fehlt.filter((f) => f.getFullYear() === jahr);
    if (imJahr.length === 0) continue;
    befunde.push({
      id: kennung(`luecke-${letzter.id}`, imJahr.map((f) => f.toISOString())), art: 'fehlt', schwere: kasse ? 'wichtig' : 'pruefen',
      titel: `${letzter.partner}: ${anzahl(imJahr.length, 'Beleg fehlt', 'Belege fehlen')} vermutlich`,
      text: `Sonst kommt jeden Monat einer über ${euro(letzter.brutto)}. Der letzte ist vom ${datum(letzter.date)}. Keiner da für ${imJahr.map((f) => MONATE[f.getMonth()]).join(', ')}.${kasse ? ' Die Beiträge zählen in der Steuererklärung.' : ''}`,
      belege: [letzter.id], betrag: round2(letzter.brutto * imJahr.length), quelle: 'regel',
    });
  }
  return befunde;
}

/** Anbieter, die je Kunde durchzählen: Fehlt eine Nummer, fehlt ein Beleg. */
function lueckenBeimAnbieter(alle: Invoice[], jahr: number): Befund[] {
  const reihen = new Map<string, { nr: number; inv: Invoice }[]>();
  for (const inv of alle) {
    const l = laufnummer(inv);
    if (l) reihen.set(l.reihe, [...(reihen.get(l.reihe) ?? []), { nr: l.nr, inv }]);
  }
  const befunde: Befund[] = [];
  for (const [reihe, liste] of reihen) {
    liste.sort((a, b) => a.nr - b.nr);
    const namen: string[] = [];
    const nachbarn = new Set<string>();
    liste.slice(1).forEach((x, n) => {
      const davor = liste[n];
      if (x.nr - davor.nr < 2 || x.inv.year !== jahr) return;
      for (let nr = davor.nr + 1; nr < x.nr; nr++) namen.push(`${reihe}-${String(nr).padStart(4, '0')}`);
      nachbarn.add(davor.inv.id); nachbarn.add(x.inv.id);
    });
    if (liste.length < 3 || namen.length === 0 || namen.length > 20) continue;
    befunde.push({
      id: kennung('anbieter', namen), art: 'fehlt', schwere: 'pruefen',
      titel: `${liste[0].inv.partner}: ${anzahl(namen.length, 'Rechnung fehlt', 'Rechnungen fehlen')}`,
      text: `Der Anbieter zählt deine Rechnungen durch. ${namen.join(', ')} ${namen.length === 1 ? 'ist' : 'sind'} nicht da. Lade sie im Kundenkonto herunter. Unten stehen die Belege davor und danach.`,
      belege: [...nachbarn], quelle: 'regel',
    });
  }
  return befunde;
}

/** Wie viele gleiche Beträge am selben Tag sich als verschiedene Käufe erwiesen haben */
export function verschiedeneKaeufe(alle: Invoice[], jahr: number): number {
  const gruppen = new Map<string, Invoice[]>();
  for (const i of alle) {
    if (i.year !== jahr || i.type === 'info') continue;
    const k = `${i.type}|${norm(i.partner)}|${i.brutto.toFixed(2)}|${i.date}`;
    gruppen.set(k, [...(gruppen.get(k) ?? []), i]);
  }
  return [...gruppen.values()].filter((g) => g.length > 1 && g.every((a, n) => g.slice(n + 1).every((b) => vergleiche(a, b) === 'verschieden')))
    .reduce((s, g) => s + g.length, 0);
}

function rechnungsnummern(alle: Invoice[], jahr: number): Befund[] {
  const da = new Map<string, Set<number>>();
  const breite = new Map<string, number>();
  for (const i of alle) {
    if (i.type !== 'einnahme') continue;
    const kopf = `${i.description} ${i.note} ${(i.pdf_text ?? '').slice(0, 1500)}`;
    for (const t of kopf.matchAll(new RegExp(`\\b([A-Z]{1,4})-${jahr}-(\\d{2,5})\\b`, 'g'))) {
      da.set(t[1], (da.get(t[1]) ?? new Set()).add(Number(t[2])));
      breite.set(t[1], t[2].length);
    }
  }
  const befunde: Befund[] = [];
  for (const [prefix, nummern] of da) {
    if (nummern.size < 2) continue;
    const fehlt: number[] = [];
    for (let n = Math.min(...nummern); n < Math.max(...nummern); n++) if (!nummern.has(n)) fehlt.push(n);
    if (fehlt.length === 0 || fehlt.length > 50) continue;
    const namen = fehlt.map((n) => `${prefix}-${jahr}-${String(n).padStart(breite.get(prefix)!, '0')}`);
    befunde.push({
      id: kennung('nummern', namen), art: 'fehlt', schwere: 'pruefen',
      titel: fehlt.length === 1 ? 'Eine Rechnungsnummer fehlt' : `${fehlt.length} Rechnungsnummern fehlen`,
      text: `${namen.join(', ')} ${fehlt.length === 1 ? 'steht' : 'stehen'} auf keinem Beleg. Hast du so eine Rechnung verschickt, muss sie wieder rein, auch wenn du sie hier gelöscht hast. Wurde die Nummer nie benutzt, reicht eine Notiz mit dem Grund.`,
      belege: [], ziel: { pfad: '/write-invoice', name: 'Rechnungen' }, quelle: 'regel',
    });
  }
  return befunde;
}

const TANKEN = /\b(jet|aral|shell|esso|total ?energies|star tankstelle|tankstelle|agip|avia|hem)\b/i;

/** Aus dem Verwendungszweck den Namen holen, den man wiedererkennt */
function kontoName(info: string): string {
  const t = (info ?? '').replace(/\s+/g, ' ').trim();
  const einkauf = t.match(/ihr einkauf bei ([^,]+)/i)?.[1]?.trim();
  if (einkauf) return `${einkauf} über PayPal`;
  if (/debitk|debitmastercard|visa debit/i.test(t)) return 'Kartenzahlung ohne Namen';
  return t.slice(0, 60) || 'Ohne Verwendungszweck';
}

function kontoOhneBeleg(alle: Invoice[], d: PruefDaten): Befund[] {
  const offen = d.bank.filter((b) => {
    if (b.matched_invoice_id || !b.amount || Number(b.booking_date.slice(0, 4)) !== d.jahr) return false;
    if (d.ignoriert?.has(`bank-${b.id}`)) return false;
    if (/umbuchung|abrechnung \d/i.test(b.remittance_info ?? '')) return false;
    // Tanken steckt beim privaten Auto in der Pauschale, da fehlt kein Beleg
    if (b.amount < 0 && !d.profil.fahrzeugImBetriebsvermoegen && TANKEN.test(b.remittance_info ?? '')) return false;
    const nah = alle.filter((i) => (i.type === 'einnahme') === (b.amount > 0) && i.type !== 'info' && tageZwischen(i.date, b.booking_date) <= 10);
    // Eine Überweisung kann zwei Belege zusammen bezahlen
    if (nah.some((x, n) => nah.slice(n + 1).some((y) => Math.abs(x.brutto + y.brutto - Math.abs(b.amount)) < 0.011))) return false;
    // PayPal und Karten buchen oft Wochen später ab
    return !alle.some((i) => Math.abs(Math.abs(i.brutto) - Math.abs(b.amount)) < 0.011
      && (i.type === 'einnahme') === (b.amount > 0) && tageZwischen(i.date, b.booking_date) <= 45);
  });
  if (offen.length === 0) return [];
  return [{
    id: kennung('konto', offen.map((b) => b.id)), art: 'fehlt', schwere: 'pruefen',
    titel: `${anzahl(offen.length, 'Kontobuchung', 'Kontobuchungen')} ohne Beleg`,
    text: 'War es fürs Geschäft, lade die Rechnung hoch. War es privat, klick auf „Privat", dann ist die Buchung weg.',
    belege: [],
    posten: offen.map((b) => ({
      id: `bank-${b.id}`, name: kontoName(b.remittance_info ?? ''), text: datum(b.booking_date), betrag: b.amount, belege: [], weg: 'Privat',
    })),
    betrag: round2(offen.reduce((n, b) => n + Math.abs(b.amount), 0)), quelle: 'regel',
  }];
}

/** Belege desselben Anbieters zu einer Zeile zusammenfassen */
function jeAnbieter(regel: string, belege: Invoice[]): { id: string; name: string; liste: Invoice[] }[] {
  const gruppen = new Map<string, Invoice[]>();
  for (const i of belege) gruppen.set(norm(i.partner), [...(gruppen.get(norm(i.partner)) ?? []), i]);
  return [...gruppen].map(([k, liste]) => ({ id: `${regel}-${k}`, name: liste[0].partner, liste }));
}

const KEINE_RECHNUNG = /dies ist keine rechnung|zahlungsbeleg|zahlung erhalten|transfer confirmation|payment confirmation|bestellbest[äa]tigung|auftragsbest[äa]tigung|order confirmation|proforma/i;
const IST_RECHNUNG = /rechnungsn(ummer|r)|i\s?nv\s?oi\s?ce\s*(number|nu|#|no\b)/i;

/** Abgelegt ist nur, dass gezahlt wurde, nicht wofür */
function keineRechnung(belege: Invoice[], ignoriert?: Set<string>): Befund[] {
  const offen = belege.filter((i) => i.type === 'ausgabe' && istBetriebsausgabe(i.category)
    && KEINE_RECHNUNG.test(i.pdf_text ?? '') && !IST_RECHNUNG.test(i.pdf_text ?? ''));
  const gruppen = jeAnbieter('zahlung', offen).filter((g) => !ignoriert?.has(g.id));
  if (gruppen.length === 0) return [];
  const liste = gruppen.flatMap((g) => g.liste);
  return [{
    id: kennung('zahlung', liste.map((i) => i.id)), art: 'fehlt', schwere: 'pruefen',
    titel: `${anzahl(liste.length, 'Beleg ist', 'Belege sind')} keine Rechnung`,
    text: 'Abgelegt ist nur eine Bestellung, ein Kontoauszug oder eine Zahlungsbestätigung. Fürs Finanzamt brauchst du die Rechnung. Lade sie beim Anbieter herunter oder frag danach.',
    belege: [],
    posten: gruppen.map((g) => ({ id: g.id, name: g.name, text: anzahl(g.liste.length, 'Beleg', 'Belege'), betrag: -summe(g.liste), belege: g.liste.map((i) => i.id), weg: 'Passt so' })),
    betrag: summe(liste), quelle: 'regel',
  }];
}

function reisen(belege: Invoice[], fahrten: Fahrt[], d: PruefDaten): Befund[] {
  const befunde: Befund[] = [];
  const hotel = belege.filter((i) => i.type === 'ausgabe' && i.category === 'reisekosten'
    && !/\b(bahn|flug|airline|lufthansa|ryanair|eurowings|flixbus|taxi|uber)\b/i.test(`${i.partner} ${i.description}`)
    && !fahrten.some((f) => f.art === 'dienst' && tageZwischen(f.datum, i.date) <= 4));
  if (hotel.length > 0) befunde.push({
    id: kennung('reise-ohne-fahrt', hotel.map((i) => i.id)), art: 'fehlt', schwere: 'pruefen',
    titel: 'Reisekosten ohne Fahrt',
    text: 'Rund um diese Belege steht keine Dienstfahrt im Fahrtenbuch. Bist du mit dem Auto gefahren, fehlt dir die Kilometerpauschale.',
    belege: hotel.map((i) => i.id), ziel: { pfad: '/fahrtenbuch', name: 'Fahrtenbuch' }, quelle: 'regel',
  });

  // Hinfahrt an einem Tag, Rückfahrt an einem späteren: eine Reise mit Übernachtung
  const dienst = fahrten.filter((f) => f.art === 'dienst').sort((a, b) => a.datum.localeCompare(b.datum));
  const mehrtaegig: string[] = [];
  let volleTage = 0;
  dienst.forEach((hin) => {
    const zurueck = dienst.find((f) => f.datum > hin.datum && tageZwischen(f.datum, hin.datum) <= 14
      && ortNorm(f.abfahrt) === ortNorm(hin.ziel) && ortNorm(f.ziel) === ortNorm(hin.abfahrt));
    const vorherDaheim = dienst.some((f) => f.datum === hin.datum && f !== hin
      && ortNorm(f.abfahrt) === ortNorm(hin.ziel) && ortNorm(f.ziel) === ortNorm(hin.abfahrt));
    if (zurueck && !vorherDaheim) volleTage += tageZwischen(zurueck.datum, hin.datum) - 1;
    if (zurueck && !vorherDaheim) mehrtaegig.push(`${datum(hin.datum)} bis ${datum(zurueck.datum)}: ${hin.ziel}`);
  });
  const teilTage = mehrtaegig.length * 2;
  const satz = werteFuer(d.jahr);
  if (mehrtaegig.length > 0 && d.reiseTage === 0) befunde.push({
    id: kennung('verpflegung', mehrtaegig), art: 'tipp', schwere: 'pruefen',
    titel: 'Essen auf Reisen noch nicht abgesetzt',
    text: `Bei Dienstreisen mit Übernachtung kannst du eine Pauschale fürs Essen absetzen, ganz ohne Beleg. Hier sind das ${anzahl(volleTage, 'voller Tag', 'volle Tage')} und ${teilTage} Tage mit An- oder Abreise. Klevr rechnet dafür mit den Sätzen für Deutschland, im Ausland gelten eigene. Hat jemand anderes dein Essen bezahlt, gibt es weniger.`,
    belege: [], zeilen: mehrtaegig, reise: { voll: volleTage, teil: teilTage },
    betrag: round2(volleTage * satz.verpflegungVollerTag + teilTage * satz.verpflegungTeilTag), quelle: 'regel',
  });
  return befunde;
}

// ─── Falsch ──────────────────────────────────────────────────────────────────

/** Anbieter, die aus dem Ausland abrechnen */
const AUSLAND = /\b(vidiq|github|fiverr|google cloud|google payment|google ireland|openai|adobe|discord|canva|notion|figma|vercel|netlify|cloudflare|digitalocean|amazon web services|aws|dropbox|zoom|slack|shopify|stripe|patreon|epidemic sound|artlist|envato|tebex|midjourney|elevenlabs|cursor|meta platforms|tiktok|linkedin|upwork|microsoft ireland)\b/i;
const RC_TEXT = /reverse[\s-]*charge|steuerschuldnerschaft des leistungsempf|§\s*13b/i;

const steuerAufRechnung = (i: Invoice) => steuerLautRechnung(i.pdf_text, i.brutto_original || i.brutto);

/** Was die Rechnungen selbst zur Steuer sagen */
function steuerHinweis(liste: Invoice[]): string {
  if (liste.some((i) => RC_TEXT.test(i.pdf_text ?? ''))) return 'laut Rechnung zahlst du die Steuer selbst';
  if (liste.some((i) => steuerAufRechnung(i) === 0)) return 'auf der Rechnung stehen 0 € Steuer';
  if (liste.every((i) => (i.pdf_text ?? '').length < 80)) return 'Rechnung nicht lesbar';
  return 'keine Steuer auf der Rechnung gefunden';
}

function auslandsleistungen(belege: Invoice[], alle: Invoice[], ignoriert?: Set<string>): Befund[] {
  // Weist ein Anbieter auf anderen Rechnungen deutsche Umsatzsteuer aus, schuldet
  // er sie selbst. Auf seinen Zahlungsbestätigungen steht sie nur nicht (Google Cloud).
  const mitSteuer = new Set(alle.filter((i) => i.type === 'ausgabe' && i.ust > 0).map((i) => norm(i.partner)));
  const kandidaten = belege.filter((i) => i.type === 'ausgabe' && i.brutto > 0 && !i.ust && !i.reverse_charge && !i.storno_of
    && istBetriebsausgabe(i.category) && !laeuftUeberAfa(i.category) && i.category !== 'reisekosten' && i.category !== 'fahrzeugkosten'
    && !mitSteuer.has(norm(i.partner))
    && (AUSLAND.test(i.partner) || RC_TEXT.test(i.pdf_text ?? '') || (i.currency && i.currency !== 'EUR')));
  // Steht auf der Rechnung doch Steuer, hat der Anbieter sie berechnet
  const berechnet = kandidaten.filter((i) => (steuerAufRechnung(i) ?? 0) > 0);
  const offen = kandidaten.filter((i) => !berechnet.includes(i));
  const befunde: Befund[] = berechnet.length === 0 ? [] : [{
    id: kennung('steuer', berechnet.map((i) => i.id)), art: 'falsch', schwere: 'pruefen',
    titel: `${anzahl(berechnet.length, 'Beleg', 'Belege')}: Steuer steht auf der Rechnung, fehlt aber im Beleg`,
    text: 'Der Anbieter hat dir die Umsatzsteuer schon berechnet. Du musst sie nicht noch einmal zahlen. Trag sie im Beleg nach.',
    belege: berechnet.map((i) => i.id), quelle: 'regel',
  }];
  const gruppen = jeAnbieter('13b', offen).filter((g) => !ignoriert?.has(g.id)).map((g) => ({
    ...g,
    // Nur aus der Währung oder ohne lesbare PDF weiß man das Land nicht
    sicher: g.liste.some((i) => RC_TEXT.test(i.pdf_text ?? '') || (AUSLAND.test(i.partner) && (i.pdf_text ?? '').length >= 80)),
  })).sort((x, y) => Number(y.sicher) - Number(x.sicher) || summe(y.liste) - summe(x.liste));
  if (gruppen.length === 0) return befunde;
  const netto = (l: Invoice[]) => round2(l.reduce((n, i) => n + (i.netto || i.brutto), 0));
  const steuer = round2(netto(gruppen.filter((g) => g.sicher).flatMap((g) => g.liste)) * 0.19);
  return [...befunde, {
    id: kennung('13b', offen.map((i) => i.id)), art: 'falsch', schwere: steuer > 0 ? 'wichtig' : 'pruefen',
    titel: `${anzahl(gruppen.length, 'Anbieter', 'Anbieter')} aus dem Ausland ohne Umsatzsteuer`,
    text: `Kaufst du fürs Geschäft bei einer Firma im Ausland, musst du die Umsatzsteuer meist selbst ans Finanzamt zahlen, auch als Kleinunternehmer (§ 13b UStG).${steuer > 0 ? ` Hier wären das etwa ${euro(steuer)}.` : ''} Klick auf „Ausland", dann rechnet Klevr sie mit.${gruppen.some((g) => !g.sicher) ? ' Wo „Land unklar" steht, schau vorher auf die Rechnung.' : ''}`,
    belege: [],
    posten: gruppen.map((g) => ({
      id: g.id, name: g.name, text: `${anzahl(g.liste.length, 'Beleg', 'Belege')}${g.sicher ? '' : ', Land unklar'}, ${steuerHinweis(g.liste)}`,
      betrag: -summe(g.liste), belege: g.liste.map((i) => i.id), weg: 'Kein Ausland', ausland: true,
    })),
    betrag: steuer, quelle: 'regel',
  }];
}

function widerspruechlichSortiert(belege: Invoice[]): Befund[] {
  const gruppen = new Map<string, Invoice[]>();
  for (const i of belege) {
    if (i.type !== 'ausgabe') continue;
    const anfang = norm(i.description).split(' ').slice(0, 3).join(' ');
    if (anfang.length < 6) continue;
    const k = `${norm(i.partner)}|${anfang}`;
    gruppen.set(k, [...(gruppen.get(k) ?? []), i]);
  }
  const befunde: Befund[] = [];
  for (const g of gruppen.values()) {
    const privat = g.filter((i) => i.category === 'privat' || i.category === 'privatentnahme');
    const betrieb = g.filter((i) => istBetriebsausgabe(i.category));
    if (!privat.length || !betrieb.length) continue;
    befunde.push({
      id: kennung('gemischt', g.map((i) => i.id)), art: 'falsch', schwere: 'pruefen',
      titel: `${g[0].partner}: mal privat, mal betrieblich`,
      text: `Dieselbe Sache steht ${privat.length}-mal als privat und ${betrieb.length}-mal als „${CATEGORY_LABELS[betrieb[0].category as Category]}". Betrieblich darf nur sein, was wirklich für den Betrieb war.`,
      belege: [...betrieb, ...privat].map((i) => i.id), umstellen: ['privat', betrieb[0].category as Category], betrag: summe(betrieb), quelle: 'regel',
    });
  }
  return befunde;
}

function kleinunternehmer(belege: Invoice[], d: PruefDaten): Befund[] {
  if (d.profil.steuerregelung !== 'kleinunternehmer') return [];
  const befunde: Befund[] = [];
  const mitSteuer = belege.filter((i) => i.type === 'einnahme' && i.ust > 0 && zaehltZumUmsatz(i.category) && i.category !== 'erstattungen');
  if (mitSteuer.length > 0) befunde.push({
    id: kennung('ku-ust', mitSteuer.map((i) => i.id)), art: 'falsch', schwere: 'wichtig',
    titel: 'Umsatzsteuer trotz Kleinunternehmer',
    text: 'Hier steht Umsatzsteuer auf einer Einnahme. Steht sie auch auf der Rechnung, schuldest du sie dem Finanzamt. Prüf die Rechnung und berichtige sie wenn nötig.',
    belege: mitSteuer.map((i) => i.id), betrag: round2(mitSteuer.reduce((s, i) => s + i.ust, 0)), quelle: 'regel',
  });
  const falsch = belege.filter((i) => i.type === 'einnahme' && i.category === 'umsatz_pflichtig' && !(i.ust > 0));
  if (falsch.length > 0) befunde.push({
    id: kennung('ku-kategorie', falsch.map((i) => i.id)), art: 'falsch', schwere: 'pruefen',
    titel: `${anzahl(falsch.length, 'Einnahme steht', 'Einnahmen stehen')} als steuerpflichtig`,
    text: `Als Kleinunternehmer gehört das zu „${CATEGORY_LABELS.umsatz_steuerfrei}".`,
    belege: falsch.map((i) => i.id), umstellen: ['umsatz_steuerfrei'], quelle: 'regel',
  });
  const ku = kleinunternehmerStatus(d.invoices, d.jahr, d.gruendungsjahr);
  if (ku.vorjahrUeberschritten || ku.folge !== 'bleibt') befunde.push({
    id: `ku-grenze-${d.jahr}-${ku.folge}-${ku.vorjahrUeberschritten}`, art: 'falsch', schwere: 'wichtig',
    titel: 'Grenze für Kleinunternehmer überschritten',
    text: ku.vorjahrUeberschritten
      ? `${d.jahr - 1} waren es ${euro(ku.umsatzVorjahr)} Umsatz, erlaubt sind ${euro(ku.grenzeVorjahr)}. Damit gilt für ${d.jahr} die normale Umsatzsteuer.`
      : `${d.jahr} sind es ${euro(ku.umsatzLaufend)} Umsatz. ${ku.folge === 'sofort' ? 'Ab diesem Umsatz musst du Umsatzsteuer berechnen.' : `Ab ${d.jahr + 1} musst du Umsatzsteuer berechnen.`}`,
    belege: [], ziel: { pfad: '/steuerbericht', name: 'Auswertung' }, quelle: 'regel',
  });
  return befunde;
}

function belegdaten(belege: Invoice[], d: PruefDaten): Befund[] {
  const befunde: Befund[] = [];
  const melde = (regel: string, art: Art, schwere: Schwere, liste: Invoice[], titel: string, text: string) => {
    if (liste.length > 0) befunde.push({ id: kennung(regel, liste.map((i) => i.id)), art, schwere, titel, text, belege: liste.map((i) => i.id), quelle: 'regel' });
  };
  const echt = belege.filter((i) => i.type !== 'info');
  const morgen = new Date(d.heute.getTime() + TAG).toISOString().slice(0, 10);
  melde('fx', 'falsch', 'wichtig', echt.filter((i) => i.fx_source === 'pending'),
    'Fremdwährung noch nicht umgerechnet', 'Der Betrag wird gerade so gezählt, als wären es Euro. Der Kurs lässt sich auf der Übersicht nachladen.');
  melde('summe', 'falsch', 'wichtig', echt.filter((i) => Math.abs(i.netto + i.ust - i.brutto) > 0.02),
    'Beträge gehen nicht auf', 'Netto plus Umsatzsteuer ergibt nicht den Gesamtbetrag.');
  melde('null', 'falsch', 'pruefen', echt.filter((i) => i.brutto === 0), 'Belege über 0 €', 'Hier fehlt wohl der Betrag, oder es ist gar keine Einnahme oder Ausgabe.');
  melde('minus', 'falsch', 'pruefen', echt.filter((i) => i.brutto < 0 && !i.storno_of), 'Negativer Betrag ohne Storno', 'Ist das eine Erstattung, gehört sie als Einnahme gebucht.');
  melde('zukunft', 'falsch', 'pruefen', echt.filter((i) => i.date > morgen), 'Datum liegt in der Zukunft', 'Stimmt das Jahr und der Monat?');
  melde('satz', 'falsch', 'pruefen', echt.filter((i) => i.netto > 1 && i.ust / i.netto > 0.275), 'Umsatzsteuer zu hoch', 'So einen hohen Steuersatz gibt es in der EU nicht.');
  melde('name', 'fehlt', 'pruefen', echt.filter((i) => !i.partner?.trim()), 'Belege ohne Namen', 'Trag ein, von wem oder an wen die Zahlung war.');
  melde('pdf', 'fehlt', 'pruefen', echt.filter((i) => !i.pdf_path && !i.storno_of),
    'Belege ohne Datei', 'Ohne Rechnung oder Quittung kann das Finanzamt die Ausgabe streichen.');

  // Was der Hinweis oben rechts schon kennt, nach Art gebündelt
  const bekannt = new Map<string, { text: string; fehler: boolean; belege: Invoice[] }>();
  for (const i of detectIssues(belege)) {
    if (d.angestellt && i.title === 'Falsche Kategorie für Typ') continue;
    const e = bekannt.get(i.title) ?? { text: i.description, fehler: i.severity === 'error', belege: [] };
    e.belege.push(i.invoice);
    bekannt.set(i.title, e);
  }
  for (const [titel, e] of bekannt) melde(`bekannt-${titel}`, 'falsch', e.fehler ? 'wichtig' : 'pruefen', e.belege, titel, e.text);
  return befunde;
}

// ─── Alles zusammen ──────────────────────────────────────────────────────────

const RANG: Record<Schwere, number> = { wichtig: 0, pruefen: 1, hinweis: 2 };

export const sortiere = (l: Befund[]) => [...l].sort((a, b) => RANG[a.schwere] - RANG[b.schwere] || (b.betrag ?? 0) - (a.betrag ?? 0));

export function pruefeBestand(d: PruefDaten): Befund[] {
  // Storno und Original heben sich auf und sind keine Befunde
  const storniert = new Set(d.invoices.map((i) => i.storno_of).filter(Boolean));
  const alle = d.invoices.filter((i) => !i.storno_of && !storniert.has(i.id));
  const belege = alle.filter((i) => i.year === d.jahr);
  const fahrten = d.fahrten.filter((f) => Number(f.datum.slice(0, 4)) === d.jahr);

  const befunde = [
    ...doppelteBelege(alle, d.jahr),
    ...pruefeFahrten(fahrten),
    ...lueckenInAbos(alle, d.jahr, d.heute),
    ...lueckenBeimAnbieter(d.invoices, d.jahr),
    ...kontoOhneBeleg(alle, d),
    ...belegdaten(belege, d),
  ];
  if (!d.angestellt) befunde.push(
    ...fahrzeugUndPauschale(belege, fahrten.filter((f) => f.art === 'dienst'), d),
    ...rechnungsnummern(d.invoices, d.jahr),
    ...reisen(belege, fahrten, d),
    ...auslandsleistungen(belege, alle, d.ignoriert),
    ...keineRechnung(belege, d.ignoriert),
    ...widerspruechlichSortiert(belege),
    ...kleinunternehmer(belege, { ...d, invoices: alle }),
  );
  if (d.entwuerfe > 0) befunde.push({
    id: `entwuerfe-${d.entwuerfe}`, art: 'fehlt', schwere: 'pruefen',
    titel: `${anzahl(d.entwuerfe, 'Entwurf ist', 'Entwürfe sind')} noch kein Beleg`,
    text: 'Abgelegte Dateien zählen erst, wenn du sie speicherst. Du findest sie links unter „Entwürfe".',
    belege: [], quelle: 'regel',
  });
  return sortiere(befunde);
}

/**
 * KI-Punkte, die eine feste Regel schon meldet. Steht alles, was die KI nennt,
 * bereits in so einer Meldung, wäre es nur dieselbe Sache mit anderen Worten.
 */
export function ohneWiederholung(ki: Befund[], regeln: Befund[]): Befund[] {
  const bekannt = regeln.filter((r) => /^(auto-|gemischt|doppelt)/.test(r.id));
  return ki.filter((b) => b.belege.length === 0 || !bekannt.some((r) => b.belege.every((id) => r.belege.includes(id))));
}
