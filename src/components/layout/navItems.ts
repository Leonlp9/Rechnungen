// Gemeinsame Navigationsliste für Desktop-Sidebar und Mobile-Menü.
// Eine Quelle – damit auf dem Handy wirklich JEDE Seite erreichbar ist.

import {
  LayoutDashboard,
  FileText,
  Settings,
  FilePlus2,
  PenSquare,
  HelpCircle,
  ListTodo,
  Mail,
  CalendarDays,
  Car,
  Users,
  Landmark,
  Receipt,
  FolderKanban,
  ScrollText,
  HeartPulse,
  Camera,
  Wallet,
  ScanSearch,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ListTint } from '@/components/ui/list-group';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  tutorialId?: string;
  /** Kurzbeschreibung – wird im Mobile-Menü unter dem Namen angezeigt */
  hint?: string;
  /** Gruppierung im Mobile-Menü */
  group: 'Belege' | 'Rechnungen' | 'Auswertung' | 'Werkzeuge' | 'System';
  /** Farbe der Icon-Kachel im Handy-Menü (iOS-Systemfarben) */
  tint: ListTint;
  /** Auf dem Handy nicht sinnvoll (Desktop-only Feature oder zu klein) */
  desktopOnly?: boolean;
  /** Nur im Mobile-Menü anzeigen */
  mobileOnly?: boolean;
  /** Am Desktop nicht in der Seitenleiste – erreichbar über Suche und Einstellungen */
  ausserhalbSeitenleiste?: boolean;
  /**
   * Für wen der Eintrag gedacht ist. Wer angestellt ist, schreibt keine
   * Rechnungen, führt kein Fahrtenbuch für den Betrieb und zahlt seine
   * Krankenkasse nicht selbst – solche Seiten stehen dann nur im Weg.
   * Ohne Angabe gilt der Eintrag für alle.
   */
  fuer?: 'selbststaendig' | 'angestellt';
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', tint: 'blue', label: 'Übersicht', icon: LayoutDashboard, tutorialId: 'nav-dashboard', group: 'Belege', hint: 'Zahlen des Monats und des Jahres' },
  { to: '/invoices', tint: 'indigo', label: 'Belege', icon: FileText, tutorialId: 'nav-invoices', group: 'Belege', hint: 'Alle Einnahmen und Ausgaben' },
  { to: '/scan', tint: 'green', label: 'Beleg scannen', icon: Camera, group: 'Belege', hint: 'Foto aufnehmen und ablegen', mobileOnly: true },

  { to: '/write-invoice', tint: 'orange', label: 'Rechnung schreiben', icon: FilePlus2, tutorialId: 'nav-write-invoice', group: 'Rechnungen', hint: 'Neue Rechnung an einen Kunden', fuer: 'selbststaendig' },
  { to: '/invoice-designer', tint: 'purple', label: 'Vorlagen', icon: PenSquare, tutorialId: 'nav-invoice-designer', group: 'Rechnungen', hint: 'Aussehen deiner Rechnungen', fuer: 'selbststaendig' },
  { to: '/customers', tint: 'teal', label: 'Kunden', icon: Users, tutorialId: 'nav-customers', group: 'Rechnungen', hint: 'Anschriften und Zahlungsziele', fuer: 'selbststaendig' },
  { to: '/projects', tint: 'yellow', label: 'Projekte', icon: FolderKanban, tutorialId: 'nav-projects', group: 'Rechnungen', hint: 'Belege einem Vorhaben zuordnen', fuer: 'selbststaendig' },

  { to: '/steuerbericht', tint: 'green', label: 'Steuer', icon: Receipt, tutorialId: 'nav-steuerbericht', group: 'Auswertung', hint: 'Gewinn, Abschreibungen, Export' },
  { to: '/pruefung', tint: 'purple', label: 'KI-Prüfung', icon: ScanSearch, group: 'Belege', hint: 'Findet Doppeltes, Fehlendes und Falsches' },
  { to: '/gehalt', tint: 'green', label: 'Gehalt', icon: Wallet, group: 'Auswertung', hint: 'Gehalt, Erhöhungen, Sonderzahlungen', fuer: 'angestellt' },
  { to: '/bank-import', tint: 'indigo', label: 'Bank', icon: Landmark, tutorialId: 'nav-bank-import', group: 'Auswertung', hint: 'Kontoumsätze mit Belegen abgleichen' },
  { to: '/fahrtenbuch', tint: 'blue', label: 'Fahrtenbuch', icon: Car, tutorialId: 'nav-fahrtenbuch', group: 'Auswertung', hint: 'Fahrten und Kilometerpauschale' },
  { to: '/krankenkasse', tint: 'red', label: 'Krankenkasse', icon: HeartPulse, tutorialId: 'nav-krankenkasse', group: 'Auswertung', hint: 'Beiträge und Beitragssätze', fuer: 'selbststaendig' },

  { to: '/gmail', tint: 'red', label: 'Mail', icon: Mail, tutorialId: 'nav-gmail', group: 'Werkzeuge', hint: 'Rechnungen aus dem Postfach holen', desktopOnly: true },
  { to: '/calendar', tint: 'red', label: 'Kalender', icon: CalendarDays, tutorialId: 'nav-calendar', group: 'Werkzeuge', hint: 'Termine', desktopOnly: true },
  { to: '/lists', tint: 'pink', label: 'Listen', icon: ListTodo, tutorialId: 'nav-lists', group: 'Werkzeuge', hint: 'Aufgaben und Notizen' },

  // Das Protokoll braucht man selten und gezielt. Am Desktop steht es deshalb
  // nicht in der Seitenleiste, sondern unter Einstellungen → Daten.
  { to: '/revisionsprotokoll', tint: 'gray', label: 'Änderungsprotokoll', icon: ScrollText, tutorialId: 'nav-revisionsprotokoll', group: 'System', hint: 'Wer hat wann was geändert', ausserhalbSeitenleiste: true },
  { to: '/settings', tint: 'gray', label: 'Einstellungen', icon: Settings, tutorialId: 'nav-settings', group: 'System', hint: 'Profil, Aussehen, Sicherung' },
  { to: '/help', tint: 'blue', label: 'Hilfe', icon: HelpCircle, tutorialId: 'nav-help', group: 'System', hint: 'Anleitungen und Begriffe' },
];

export const NAV_GROUPS: NavItem['group'][] = ['Belege', 'Rechnungen', 'Auswertung', 'Werkzeuge', 'System'];

/**
 * Filtert die Liste nach dem rechtlichen Status. Angestellte sehen die
 * Betriebs-Seiten nicht, Selbstständige nicht die Gehaltsseite.
 */
export function navItemsFor(rechtsform: string, items: NavItem[] = NAV_ITEMS): NavItem[] {
  const angestellt = rechtsform === 'angestellt';
  return items.filter((i) => !i.fuer || i.fuer === (angestellt ? 'angestellt' : 'selbststaendig'));
}

/** Nav-Einträge für die Desktop-Sidebar (ohne Mobile-only-Einträge). */
export const DESKTOP_NAV_ITEMS = NAV_ITEMS.filter((i) => !i.mobileOnly);

/** Nav-Einträge für das Handy (ohne Desktop-only-Features). */
export const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((i) => !i.desktopOnly);

// ─── Seitenleiste am Desktop ─────────────────────────────────────────────────
//
// Jede Seite steht sichtbar in der Leiste, geordnet in Gruppen. Nichts liegt
// hinter einem zweiten Klick.

export interface NavGruppe {
  titel?: string;
  seiten: string[];
  /** Am unteren Rand der Leiste */
  unten?: boolean;
}

export const NAV_GRUPPEN: NavGruppe[] = [
  { seiten: ['/', '/pruefung'] },
  { titel: 'Belege', seiten: ['/invoices', '/bank-import', '/projects'] },
  { titel: 'Rechnungen', seiten: ['/write-invoice', '/customers', '/invoice-designer'] },
  { titel: 'Steuer', seiten: ['/steuerbericht', '/gehalt', '/fahrtenbuch', '/krankenkasse'] },
  { titel: 'Büro', seiten: ['/gmail', '/calendar', '/lists'] },
  { seiten: ['/settings', '/help'], unten: true },
];

/** Namen, die unter ihrer Gruppenüberschrift eindeutig sein müssen. */
const DESKTOP_NAMEN: Record<string, string> = {
  '/invoices': 'Alle Belege',
  '/steuerbericht': 'Auswertung',
};

export const desktopName = (item: { to: string; label: string }) => DESKTOP_NAMEN[item.to] ?? item.label;

/** Gehört die Adresse zu dieser Seite? `/` nur genau, sonst auch Unterseiten. */
export function istSeite(pathname: string, to: string): boolean {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(to + '/');
}
