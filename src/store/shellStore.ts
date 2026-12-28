// Dialoge, die zur ganzen App gehören und von mehreren Stellen aus geöffnet
// werden: Beleg hinzufügen, Exportieren, Entwürfe. Vorher lag ihr Zustand im
// Layout und wurde über Props bis in die Kopfleiste gereicht – seit die
// Aktionen in der Seitenleiste, im Seitenkopf und in der unteren Leiste
// stehen, ist ein gemeinsamer Ort einfacher.

import { create } from 'zustand';

interface ShellState {
  newInvoiceOpen: boolean;
  exportOpen: boolean;
  draftsOpen: boolean;
  /** „Neu"-Blatt der unteren Leiste auf dem Handy */
  createOpen: boolean;
  /** Platz für die Reiter bzw. Aktionen der Seite in der Zeile unter der Kopfleiste */
  tabsSlot: HTMLElement | null;
  actionsSlot: HTMLElement | null;
  /** Name der geöffneten Unterseite, z. B. der Partner eines Belegs */
  crumb: string | null;
  setTabsSlot: (el: HTMLElement | null) => void;
  setActionsSlot: (el: HTMLElement | null) => void;
  setCrumb: (crumb: string | null) => void;
  setNewInvoiceOpen: (open: boolean) => void;
  setExportOpen: (open: boolean) => void;
  setDraftsOpen: (open: boolean) => void;
  setCreateOpen: (open: boolean) => void;
}

export const useShellStore = create<ShellState>((set) => ({
  newInvoiceOpen: false,
  exportOpen: false,
  draftsOpen: false,
  createOpen: false,
  tabsSlot: null,
  actionsSlot: null,
  crumb: null,
  setTabsSlot: (tabsSlot) => set({ tabsSlot }),
  setActionsSlot: (actionsSlot) => set({ actionsSlot }),
  setCrumb: (crumb) => set({ crumb }),
  setNewInvoiceOpen: (newInvoiceOpen) => set({ newInvoiceOpen }),
  setExportOpen: (exportOpen) => set({ exportOpen }),
  setDraftsOpen: (draftsOpen) => set({ draftsOpen }),
  setCreateOpen: (createOpen) => set({ createOpen }),
}));
