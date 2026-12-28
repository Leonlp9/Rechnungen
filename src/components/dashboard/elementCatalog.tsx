// Alles, was auf die Eigene Tafel passt: Anordnungen und Bausteine.
//
// Gemeinsame Quelle für die Bearbeitungsleiste am Computer und die Auswahl am
// Handy. Auch die Namen kommen nur von hier (ELEMENT_LABELS).

import type { ElementType, NodeType } from '@/types/dashboard';
import {
  AlignJustify, BarChart2, BookOpen, Calculator, CalendarRange, Car, Columns2, Euro, FileText, GripHorizontal, HardDrive, LayoutDashboard, LayoutGrid, LineChart, List, ListOrdered, Mail, Map, Package, PanelLeft, Percent, PiggyBank, Receipt, RefreshCw, Rows2, ShieldCheck, Sparkles, Table2, TrendingDown, TrendingUp, User, Users,
  type LucideIcon,
} from 'lucide-react';

export interface SidebarItemDef {
  type: NodeType;
  label: string;
  icon: React.ReactNode;
  description: string;
  section: string;
}

const KATALOG: [string, [NodeType, string, LucideIcon, string][]][] = [
  ['Anordnung', [
    ['grid-bento', 'Raster', LayoutDashboard, '2 bis 4 gleich breite Spalten'],
    ['grid-horizontal', 'Nebeneinander', Columns2, 'Alles in einer Zeile'],
    ['grid-vertical', 'Untereinander', Rows2, 'Alles in einer Spalte'],
    ['grid-split-h', 'Zwei Spalten', GripHorizontal, 'Breite mit der Maus einstellbar'],
    ['grid-sidebar', 'Schmale Spalte links', PanelLeft, 'Das erste Element kommt nach links'],
    ['grid-masonry', 'Lückenlos', LayoutGrid, 'Zwei Spalten, verschieden hohe Elemente'],
    ['grid-pages', 'Seiten', BookOpen, 'Mehrere Reiter mit eigenem Inhalt'],
    ['grid-accordion', 'Zum Aufklappen', AlignJustify, 'Jedes Element einzeln aufklappbar'],
  ]],
  ['Monat', [
    ['kpi-einnahmen-monat', 'Einnahmen im Monat', TrendingUp, 'Mit Vergleich zum Vormonat'],
    ['kpi-ausgaben-monat', 'Ausgaben im Monat', TrendingDown, 'Mit Vergleich zum Vormonat'],
    ['kpi-saldo-monat', 'Übrig im Monat', Euro, 'Einnahmen minus alle Ausgaben'],
    ['kpi-saldo-prognose', 'Übrig am Monatsende', Sparkles, 'Mit noch erwarteten Zahlungen'],
    ['chart-month', 'Tage im Monat', BarChart2, 'Einnahmen und Ausgaben je Tag'],
    ['chart-last28days', 'Letzte 28 Tage', BarChart2, 'Einnahmen und Ausgaben je Tag'],
    ['list-forecast', 'Noch erwartet im Monat', CalendarRange, 'Regelmäßige Zahlungen bis Monatsende'],
    ['list-forecast-28d', 'Erwartet in 28 Tagen', CalendarRange, 'Regelmäßige Zahlungen der nächsten Wochen'],
  ]],
  ['Jahr', [
    ['kpi-einnahmen-ytd', 'Einnahmen im Jahr', TrendingUp, 'Mit Vergleich zum Vorjahr'],
    ['kpi-ausgaben-ytd', 'Ausgaben im Jahr', TrendingDown, 'Alle, auch private'],
    ['kpi-saldo-ytd', 'Übrig im Jahr', Euro, 'Einnahmen minus alle Ausgaben'],
    ['kpi-avg-einnahmen-monat', 'Einnahmen je Monat', TrendingUp, 'Durchschnitt im Jahr'],
    ['kpi-avg-ausgaben-monat', 'Ausgaben je Monat', TrendingDown, 'Durchschnitt im Jahr'],
    ['chart-revenue', 'Monatsverlauf', BarChart2, 'Einnahmen und Ausgaben je Monat'],
    ['chart-cashflow', 'Übrig übers Jahr', LineChart, 'Stand Monat für Monat, mit Vorjahr'],
    ['chart-jahresprognose', 'Ausblick bis Dezember', LineChart, 'Wie das Jahr voraussichtlich endet'],
    ['card-monatsuebersicht', 'Monate als Tabelle', Table2, 'Alle 12 Monate in Zahlen'],
    ['card-jahresvergleich', 'Vergleich mit dem Vorjahr', Table2, 'Was je Monat übrig blieb'],
  ]],
  ['Gewinn und Steuer', [
    ['kpi-betriebsergebnis-afa', 'Gewinn', Calculator, 'Für die Steuer, mit Abschreibung'],
    ['kpi-betriebsergebnis', 'Betrieblich übrig', Calculator, 'Anschaffungen mit vollem Kaufpreis'],
    ['kpi-marge', 'Bleibt übrig in Prozent', Percent, 'Anteil an den Einnahmen'],
    ['kpi-steuerruecklage', 'Steuer zurücklegen', PiggyBank, 'Geschätzte Einkommensteuer'],
    ['kpi-ust-jahr', 'Umsatzsteuer', FileText, 'Was ans Finanzamt geht'],
    ['kpi-kleinunternehmer', 'Kleinunternehmer', Receipt, 'Abstand zu den Umsatzgrenzen'],
    ['card-sonderausgaben', 'Privates und Vorsorge', Receipt, 'Mindert den Gewinn nicht'],
  ]],
  ['Belege und Partner', [
    ['list-recent-invoices', 'Letzte Belege', List, 'Die fünf neuesten'],
    ['kpi-belege-30d', 'Belege in 30 Tagen', FileText, 'Anzahl mit Vergleich'],
    ['list-top-einnahmen', 'Größte Einnahmen', List, 'Die fünf größten Belege im Jahr'],
    ['list-top-ausgaben', 'Größte Ausgaben', List, 'Die fünf größten Belege im Jahr'],
    ['chart-category-donut', 'Ausgaben nach Kategorie', ListOrdered, 'Wofür das Geld ausgegeben wird'],
    ['list-top-partner', 'Größte Kunden', ListOrdered, 'Nach Einnahmen im Jahr'],
    ['kpi-kundenkonzentration', 'Größter Kunde', Users, 'Anteil an den Einnahmen'],
    ['card-partner', 'Ein Partner', User, 'Zahlen zu einem Kunden oder Anbieter'],
    ['kpi-mrc', 'Feste Kosten im Monat', RefreshCw, 'Summe der laufenden Zahlungen'],
    ['list-abos', 'Laufende Zahlungen', RefreshCw, 'Erkannte Abos und Verträge'],
    ['list-recent-emails', 'Letzte E-Mails', Mail, 'Aus dem verbundenen Postfach'],
  ]],
  ['Anschaffungen', [
    ['kpi-afa-jahres', 'Abschreibung im Jahr', Calculator, 'Was dieses Jahr als Ausgabe zählt'],
    ['kpi-stille-reserven', 'Restwert', Package, 'Was noch nicht abgeschrieben ist'],
    ['chart-afa-timeline', 'Abschreibung je Jahr', BarChart2, 'Auch für die kommenden Jahre'],
    ['chart-afa-typ', 'Abschreibung nach Art', ListOrdered, 'Computer, Kamera und so weiter'],
    ['chart-afa-donut', 'Abschreibung, Anteile', ListOrdered, 'Nach Art mit Prozent'],
    ['card-afa-uebersicht', 'Anschaffungen', Package, 'Jede einzeln, mit Rechnung'],
    ['card-investitionsspiegel', 'Restwert je Anschaffung', Package, 'Wie viel noch übrig ist'],
  ]],
  ['Alle Jahre', [
    ['kpi-gesamt-einnahmen', 'Einnahmen, alle Jahre', TrendingUp, 'Seit dem ersten Beleg'],
    ['kpi-gesamt-ausgaben', 'Ausgaben, alle Jahre', TrendingDown, 'Seit dem ersten Beleg'],
    ['kpi-gesamt-saldo', 'Übrig, alle Jahre', Euro, 'Einnahmen minus alle Ausgaben'],
    ['kpi-gesamt-belege', 'Belege, alle Jahre', FileText, 'Anzahl seit dem ersten Beleg'],
    ['kpi-gesamt-bestes-jahr', 'Bestes Jahr', TrendingUp, 'Das Jahr mit den höchsten Einnahmen'],
    ['kpi-gesamt-avg-yearly-einnahmen', 'Einnahmen je Jahr', TrendingUp, 'Durchschnitt'],
    ['kpi-gesamt-avg-yearly-ausgaben', 'Ausgaben je Jahr', TrendingDown, 'Durchschnitt'],
    ['kpi-gesamt-marge', 'Bleibt übrig, alle Jahre', Percent, 'Anteil an den Einnahmen'],
    ['chart-gesamt-revenue', 'Einnahmen und Ausgaben je Jahr', BarChart2, 'Die Jahre nebeneinander'],
    ['chart-gesamt-cashflow', 'Übrig über alle Jahre', LineChart, 'Stand seit dem ersten Beleg'],
    ['card-vermoegenscheck', 'Was dir bleibt', ShieldCheck, 'Nach Steuern, grob gerechnet'],
  ]],
  ['Fahrtenbuch', [
    ['kpi-fahrt-km', 'Dienstfahrten im Jahr', Car, 'Gefahrene Kilometer'],
    ['kpi-fahrt-km-monat', 'Dienstfahrten im Monat', Car, 'Gefahrene Kilometer'],
    ['kpi-fahrt-absetzbar', 'Pauschale im Jahr', Car, 'Was die Fahrten absetzbar machen'],
    ['kpi-fahrt-absetzbar-monat', 'Pauschale im Monat', Car, 'Was die Fahrten absetzbar machen'],
    ['card-fahrtenbuch', 'Fahrtenbuch', Car, 'Dienstlich, privat und absetzbar'],
    ['chart-fahrt-map', 'Fahrten auf der Karte', Map, 'Für den Monat oder das Jahr'],
  ]],
  ['App', [
    ['card-system-stats', 'Speicher und Leistung', HardDrive, 'Platz auf der Festplatte und Auslastung'],
  ]],
];

export const ALL_ITEMS: SidebarItemDef[] = KATALOG.flatMap(([section, eintraege]) =>
  eintraege.map(([type, label, Icon, description]) => ({ section, type, label, description, icon: <Icon className="h-4 w-4 text-muted-foreground" /> })));

export const ELEMENT_LABELS = Object.fromEntries(ALL_ITEMS.map((i) => [i.type, i.label])) as Record<ElementType, string>;

/**
 * Bausteine, die einen Betrieb voraussetzen. Wer angestellt ist, hat keine
 * Umsatzsteuer, keine Kleinunternehmergrenze und legt auch nichts für die
 * Einkommensteuer zurück – das erledigt der Lohnsteuerabzug.
 */
export const SELBSTSTAENDIGEN_WIDGETS: NodeType[] = [
  'kpi-ust-jahr',
  'kpi-steuerruecklage',
  'kpi-kleinunternehmer',
  'kpi-marge',
  'kpi-gesamt-marge',
  'kpi-stille-reserven',
  'kpi-kundenkonzentration',
  'card-partner',
  'list-top-partner',
];

/** Katalog für den jeweiligen Status. */
export function itemsFor(rechtsform: string, items: SidebarItemDef[]): SidebarItemDef[] {
  if (rechtsform !== 'angestellt') return items;
  return items.filter((i) => !SELBSTSTAENDIGEN_WIDGETS.includes(i.type));
}

/** Alle Abschnitte in Katalog-Reihenfolge. */
export const CATALOG_SECTIONS: string[] = Array.from(new Set(ALL_ITEMS.map((i) => i.section)));

/** Nur echte Widgets (ohne Layout-Container) – für das Mobile-Dashboard. */
export const WIDGET_ITEMS: SidebarItemDef[] = ALL_ITEMS.filter((i) => !i.type.startsWith('grid-'));
