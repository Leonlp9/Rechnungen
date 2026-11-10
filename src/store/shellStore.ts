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
  setNewInvoiceOpen: (newInvoiceOpen) => set({ newInvoiceOpen }),
  setExportOpen: (exportOpen) => set({ exportOpen }),
  setDraftsOpen: (draftsOpen) => set({ draftsOpen }),
  setCreateOpen: (createOpen) => set({ createOpen }),
}));
