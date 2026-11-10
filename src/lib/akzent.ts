// Akzentfarbe und Textgröße – zwei persönliche Einstellungen, die auf die
// ganze Oberfläche wirken.
//
// Die Akzentfarbe ersetzt die Hauptfarbe des gewählten Designs (Knöpfe,
// Auswahl, Fokusring, Links). „Standard" lässt dem Design seine eigene Farbe –
// Systemblau bei Apple, Akzentblau bei Windows und so weiter.
//
// Jede Farbe gibt es in einer Fassung für helle und einer für dunkle
// Oberflächen. Beide sind so gewählt, dass weiße (bzw. bei Graphit im Dunkeln
// dunkle) Schrift darauf den Kontrast von 4,5 : 1 hält.

export type Akzent = 'standard' | 'blau' | 'indigo' | 'violett' | 'petrol' | 'gruen' | 'orange' | 'graphit';

interface Farbe { flaeche: string; schrift: string }

export const AKZENTE: { id: Exclude<Akzent, 'standard'>; name: string; hell: Farbe; dunkel: Farbe }[] = [
  { id: 'blau', name: 'Blau', hell: { flaeche: '#2F5FE0', schrift: '#FFFFFF' }, dunkel: { flaeche: '#3F6BEE', schrift: '#FFFFFF' } },
  { id: 'indigo', name: 'Indigo', hell: { flaeche: '#4F46C8', schrift: '#FFFFFF' }, dunkel: { flaeche: '#6D64E8', schrift: '#FFFFFF' } },
  { id: 'violett', name: 'Violett', hell: { flaeche: '#7A3FC4', schrift: '#FFFFFF' }, dunkel: { flaeche: '#9159DB', schrift: '#FFFFFF' } },
  { id: 'petrol', name: 'Petrol', hell: { flaeche: '#0F6E78', schrift: '#FFFFFF' }, dunkel: { flaeche: '#177F8A', schrift: '#FFFFFF' } },
  { id: 'gruen', name: 'Grün', hell: { flaeche: '#1B7A46', schrift: '#FFFFFF' }, dunkel: { flaeche: '#218349', schrift: '#FFFFFF' } },
  { id: 'orange', name: 'Orange', hell: { flaeche: '#B4530A', schrift: '#FFFFFF' }, dunkel: { flaeche: '#B85A0E', schrift: '#FFFFFF' } },
  { id: 'graphit', name: 'Graphit', hell: { flaeche: '#2B3038', schrift: '#FFFFFF' }, dunkel: { flaeche: '#E6E8EC', schrift: '#15181D' } },
];

const VARIABLEN = ['--brand', '--brand-foreground', '--primary', '--primary-foreground', '--sidebar-primary', '--sidebar-primary-foreground', '--ring', '--sidebar-ring'];

export function normalisiereAkzent(wert: unknown): Akzent {
  return wert === 'standard' || AKZENTE.some((a) => a.id === wert) ? (wert as Akzent) : 'standard';
}

/** Setzt die Akzentfarbe auf <html> – oder nimmt sie zurück („Standard"). */
export function wendeAkzentAn(akzent: Akzent, dunkel: boolean): void {
  const stil = document.documentElement.style;
  const eintrag = AKZENTE.find((a) => a.id === akzent);
  if (!eintrag) {
    for (const v of VARIABLEN) stil.removeProperty(v);
    return;
  }
  const farbe = dunkel ? eintrag.dunkel : eintrag.hell;
  stil.setProperty('--brand', farbe.flaeche);
  stil.setProperty('--brand-foreground', farbe.schrift);
  stil.setProperty('--primary', farbe.flaeche);
  stil.setProperty('--primary-foreground', farbe.schrift);
  stil.setProperty('--sidebar-primary', farbe.flaeche);
  stil.setProperty('--sidebar-primary-foreground', farbe.schrift);
  const ring = `color-mix(in oklab, ${farbe.flaeche} ${dunkel ? 70 : 55}%, transparent)`;
  stil.setProperty('--ring', ring);
  stil.setProperty('--sidebar-ring', ring);
}

// ─── Textgröße ───────────────────────────────────────────────────────────────

export type Textgroesse = 'klein' | 'normal' | 'gross';

export const TEXTGROESSEN: { id: Textgroesse; name: string; prozent: number }[] = [
  { id: 'klein', name: 'Kleiner', prozent: 93.75 },
  { id: 'normal', name: 'Normal', prozent: 100 },
  { id: 'gross', name: 'Größer', prozent: 112.5 },
];

export function normalisiereTextgroesse(wert: unknown): Textgroesse {
  return TEXTGROESSEN.some((t) => t.id === wert) ? (wert as Textgroesse) : 'normal';
}

/**
 * Die App rechnet fast alle Maße in `rem`. Die Grundgröße auf <html> zu
 * ändern, vergrößert oder verkleinert deshalb Schrift und Abstände zusammen –
 * das Verhältnis bleibt, wie beim Zoom im Browser.
 */
export function wendeTextgroesseAn(groesse: Textgroesse): void {
  const eintrag = TEXTGROESSEN.find((t) => t.id === groesse);
  if (!eintrag || eintrag.prozent === 100) document.documentElement.style.removeProperty('font-size');
  else document.documentElement.style.setProperty('font-size', `${eintrag.prozent}%`);
}
