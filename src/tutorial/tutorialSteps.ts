// Führung durch die Oberfläche.
//
// Acht Schritte, jeder zeigt eine Stelle und sagt in ein, zwei Sätzen, wozu sie
// da ist. Die frühere Fassung hatte 26 Schritte und verlangte zwischendurch,
// bestimmte Einträge selbst anzuklicken – kaum jemand kommt da bis zum Ende.
// Jetzt blättert man mit „Weiter" durch und die App wechselt die Seite selbst.

export interface TutorialStep {
  id: string;
  route: string;
  target: string;
  title: string;
  description: string;
  placement: 'top' | 'bottom' | 'left' | 'right';
  /** click = User muss das Element anklicken (Navigation). observe = Nur zeigen, Weiter-Button. */
  action: 'click' | 'observe';
  /** Wenn gesetzt: Bereich der Einstellungen, der vor dem Hervorheben geöffnet wird. */
  settingsTab?: 'profil' | 'rechnungen' | 'ki' | 'erscheinungsbild' | 'daten' | 'sync' | 'ueber' | 'dev';
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'dashboard-topbar',
    route: '/',
    target: '[data-tutorial="topbar-new-invoice"]',
    title: 'Beleg hinzufügen',
    description: 'Hier legst du eine Rechnung als PDF oder Foto ab. Datum, Betrag und Kategorie werden ausgelesen – du prüfst und speicherst.',
    placement: 'bottom',
    action: 'observe',
  },
  {
    id: 'dashboard-kpis',
    route: '/',
    target: '[data-tutorial="dashboard-year-select"]',
    title: 'Übersicht',
    description: 'Einnahmen, Ausgaben und Gewinn für den gewählten Monat und das Jahr. Über „Anpassen" stellst du dir zusammen, was du sehen willst.',
    placement: 'bottom',
    action: 'observe',
  },
  {
    id: 'nav-invoices',
    route: '/invoices',
    target: '[data-tutorial="nav-invoices"]',
    title: 'Belege',
    description: 'Alle Einnahmen und Ausgaben in einer Liste. Suchen, filtern, sortieren – ein Klick auf eine Zeile öffnet den Beleg mit PDF.',
    placement: 'right',
    action: 'observe',
  },
  {
    id: 'nav-write-invoice',
    route: '/write-invoice',
    target: '[data-tutorial="nav-write-invoice"]',
    title: 'Rechnung schreiben',
    description: 'Empfänger wählen, Positionen eintragen, fertigstellen. Die Nummer wird dabei vergeben, das PDF gespeichert und die Einnahme gebucht.',
    placement: 'right',
    action: 'observe',
  },
  {
    id: 'nav-steuerbericht',
    route: '/steuerbericht',
    target: '[data-tutorial="nav-steuerbericht"]',
    title: 'Steuer',
    description: 'Gewinn nach Einnahmen-Überschuss-Rechnung, Abschreibungen und die Zahlen für die Steuererklärung – mit Export für dich oder die Steuerberatung.',
    placement: 'right',
    action: 'observe',
  },
  {
    id: 'topbar-search',
    route: '/steuerbericht',
    target: '[data-tutorial="topbar-search"]',
    title: 'Suche',
    description: 'Findet Belege, Kunden, Seiten und Einstellungen. Durchsucht auch den Text in deinen PDFs.',
    placement: 'bottom',
    action: 'observe',
  },
  {
    id: 'settings-profile',
    route: '/settings',
    target: '[data-tutorial="settings-profile"]',
    title: 'Absender',
    description: 'Name, Anschrift, Steuernummer und Bank. Das steht auf deinen Rechnungen – am besten gleich ausfüllen.',
    placement: 'left',
    action: 'observe',
    settingsTab: 'profil',
  },
  {
    id: 'settings-backup',
    route: '/settings',
    target: '[data-tutorial="settings-backup"]',
    title: 'Sicherung',
    description: 'Deine Daten liegen nur auf diesem Gerät. Leg ab und zu eine Sicherung an – sie enthält alle Belege, PDFs und Einstellungen.',
    placement: 'left',
    action: 'observe',
    settingsTab: 'daten',
  },
];
