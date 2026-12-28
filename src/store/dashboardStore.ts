import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DashboardNode } from '@/types/dashboard';
import { DEFAULT_LAYOUT, DEFAULT_MOBILE_LAYOUT } from '@/types/dashboard';

/**
 * Die mitgelieferten Seiten hießen früher „📊 Übersicht", „📅 Monat" usw.
 * Die Symbole sind entfallen. Gespeicherte Layouts tragen die alten Namen
 * aber weiter – hier werden genau diese (und nur diese) bereinigt. Wer einer
 * eigenen Seite bewusst ein Symbol gegeben hat, behält es.
 */
const FRUEHERE_SEITENNAMEN = new Set([
  'Übersicht', 'Monat', 'Jahr', 'Steuer & AfA', 'Cashflow', 'Analyse', 'Gesamt', 'Fahrtenbuch',
]);

function ohneFruehereSymbole<T extends DashboardNode | undefined>(node: T): T {
  if (!node) return node;
  const label = (text: string): string => {
    const rest = text.replace(/^\p{Extended_Pictographic}\uFE0F?\s+/u, '');
    return rest !== text && FRUEHERE_SEITENNAMEN.has(rest) ? rest : text;
  };
  return {
    ...node,
    children: node.children?.map((c) => ohneFruehereSymbole(c)),
    pages: node.pages?.map((p) => ({
      ...p,
      label: label(p.label),
      children: p.children.map((c) => ohneFruehereSymbole(c)),
    })),
  };
}

/** Aufbau ohne Namen: Kennung, Art und Breite jedes Elements. */
function aufbau(node: DashboardNode): string {
  const kinder = (liste?: DashboardNode[]) => (liste ?? []).map(aufbau).join(',');
  const seiten = (node.pages ?? []).map((p) => `${p.id}(${kinder(p.children)})`).join(',');
  return `${node.id}:${node.type}:${node.props?.colSpan ?? ''}(${kinder(node.children)}${seiten})`;
}

function pruefzahl(text: string): number {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Die bis Dezember 2026 mitgelieferte Anordnung. Sie wird immer mitgespeichert,
 * auch wenn nie jemand etwas verschoben hat. Wer sie noch unverändert hat,
 * bekommt die neue; jede eigene Anordnung bleibt, wie sie ist.
 */
const FRUEHERER_STANDARD = 2561933177;

function aktuelleAnordnung(gespeichert: DashboardNode | undefined): DashboardNode {
  if (!gespeichert || pruefzahl(aufbau(gespeichert)) === FRUEHERER_STANDARD) return DEFAULT_LAYOUT;
  return ohneFruehereSymbole(gespeichert);
}

interface DashboardStore {
  layout: DashboardNode;
  setLayout: (layout: DashboardNode) => void;
  resetLayout: () => void;
  /** Eigenes, frei anpassbares Layout fürs Handy (unabhängig vom Desktop) */
  mobileLayout: DashboardNode;
  setMobileLayout: (layout: DashboardNode) => void;
  resetMobileLayout: () => void;
  /** Merkt sich die aktive Seite jedes grid-pages-Knotens (nur Laufzeit, nicht persistiert) */
  activePageIds: Record<string, string>;
  setActivePageId: (nodeId: string, pageId: string) => void;
}

export const useDashboardStore = create<DashboardStore>()(
  persist(
    (set) => ({
      layout: DEFAULT_LAYOUT,
      setLayout: (layout) => set({ layout }),
      resetLayout: () => set({ layout: DEFAULT_LAYOUT }),
      mobileLayout: DEFAULT_MOBILE_LAYOUT,
      setMobileLayout: (mobileLayout) => set({ mobileLayout }),
      resetMobileLayout: () => set({ mobileLayout: DEFAULT_MOBILE_LAYOUT }),
      activePageIds: {},
      setActivePageId: (nodeId, pageId) =>
        set((s) => ({ activePageIds: { ...s.activePageIds, [nodeId]: pageId } })),
    }),
    {
      name: 'dashboard-layout-v5',
      // Nur die Layouts persistieren – activePageIds wird NICHT gespeichert
      partialize: (s) => ({ layout: s.layout, mobileLayout: s.mobileLayout }),
      // Ältere Stände kennen mobileLayout noch nicht → Standard nachziehen
      merge: (persisted, current) => {
        const saved = persisted as Partial<DashboardStore> | undefined;
        return {
          ...current,
          ...(saved as object),
          layout: aktuelleAnordnung(saved?.layout),
          mobileLayout: ohneFruehereSymbole(saved?.mobileLayout) ?? DEFAULT_MOBILE_LAYOUT,
        };
      },
    },
  ),
);
