// ─── Node Types ────────────────────────────────────────────────────────────────

export type ElementType =
  | 'kpi-einnahmen-ytd'
  | 'kpi-ausgaben-ytd'
  | 'kpi-saldo-ytd'
  | 'kpi-betriebsergebnis'
  | 'kpi-betriebsergebnis-afa'
  | 'kpi-belege-30d'
  | 'kpi-einnahmen-monat'
  | 'kpi-ausgaben-monat'
  | 'kpi-saldo-monat'
  | 'kpi-saldo-prognose'
  | 'chart-revenue'
  | 'chart-category-donut'
  | 'chart-last28days'
  | 'chart-month'
  | 'card-sonderausgaben'
  | 'list-forecast'
  | 'list-forecast-28d'
  | 'list-recent-emails'
  | 'list-recent-invoices'
  | 'chart-cashflow'
  | 'list-top-ausgaben'
  | 'list-top-partner'
  | 'kpi-ust-jahr'
  | 'kpi-avg-einnahmen-monat'
  | 'kpi-avg-ausgaben-monat'
  | 'kpi-marge'
  | 'kpi-steuerruecklage'
  | 'list-top-einnahmen'
  | 'card-monatsuebersicht'
  | 'card-jahresvergleich'
  | 'kpi-kleinunternehmer'
  // ── Gesamt (alle Jahre) ──
  | 'kpi-gesamt-einnahmen'
  | 'kpi-gesamt-ausgaben'
  | 'kpi-gesamt-saldo'
  | 'kpi-gesamt-belege'
  | 'kpi-gesamt-bestes-jahr'
  | 'kpi-gesamt-avg-yearly-einnahmen'
  | 'kpi-gesamt-avg-yearly-ausgaben'
  | 'kpi-gesamt-marge'
  | 'chart-gesamt-revenue'
  | 'chart-gesamt-cashflow'
  | 'list-abos'
  | 'card-partner'
  | 'chart-jahresprognose'
  | 'card-afa-uebersicht'
  | 'kpi-afa-jahres'
  | 'chart-afa-typ'
  | 'chart-afa-donut'
  | 'chart-afa-timeline'
  | 'card-vermoegenscheck'
  | 'card-investitionsspiegel'
  | 'card-system-stats'
  | 'kpi-stille-reserven'
  | 'kpi-kundenkonzentration'
  | 'kpi-mrc'
  // ── Fahrtenbuch ──
  | 'kpi-fahrt-km'
  | 'kpi-fahrt-absetzbar'
  | 'card-fahrtenbuch'
  | 'kpi-fahrt-km-monat'
  | 'kpi-fahrt-absetzbar-monat'
  | 'chart-fahrt-map';

export type GridType =
  | 'grid-vertical'
  | 'grid-horizontal'
  | 'grid-pages'
  | 'grid-masonry'
  | 'grid-accordion'
  | 'grid-sidebar'
  | 'grid-bento'
  | 'grid-split-h';

export type NodeType = ElementType | GridType;

export interface PageDef {
  id: string;
  label: string;
  children: DashboardNode[];
}

export interface DashboardNode {
  id: string;
  type: NodeType;
  children?: DashboardNode[];  // grid-vertical, grid-horizontal
  pages?: PageDef[];            // grid-pages
  props?: Record<string, unknown>;
}

// ─── ID Generation ──────────────────────────────────────────────────────────

let _c = 0;
export function genId(): string {
  return `n${Date.now()}${_c++}`;
}

export function createNode(type: NodeType): DashboardNode {
  const id = genId();
  if (
    type === 'grid-vertical' ||
    type === 'grid-horizontal' ||
    type === 'grid-masonry' ||
    type === 'grid-accordion' ||
    type === 'grid-sidebar' ||
    type === 'grid-bento' ||
    type === 'grid-split-h'
  ) {
    return { id, type, children: [] };
  }
  if (type === 'grid-pages') {
    return { id, type, pages: [{ id: genId(), label: 'Seite 1', children: [] }] };
  }
  // Kennzahlen passen in eine Spalte, Listen und Diagramme brauchen zwei.
  const schmal = type.startsWith('kpi-') && type !== 'kpi-kleinunternehmer';
  return { id, type, props: { colSpan: schmal ? 1 : 2 } };
}

export function isGridType(type: NodeType): type is GridType {
  return (
    type === 'grid-vertical' ||
    type === 'grid-horizontal' ||
    type === 'grid-pages' ||
    type === 'grid-masonry' ||
    type === 'grid-accordion' ||
    type === 'grid-sidebar' ||
    type === 'grid-bento' ||
    type === 'grid-split-h'
  );
}

// ─── Tree Helpers ────────────────────────────────────────────────────────────

export function findNodeById(root: DashboardNode, id: string): DashboardNode | null {
  if (root.id === id) return root;
  if (root.children) {
    for (const c of root.children) {
      const f = findNodeById(c, id);
      if (f) return f;
    }
  }
  if (root.pages) {
    for (const p of root.pages) {
      for (const c of p.children) {
        const f = findNodeById(c, id);
        if (f) return f;
      }
    }
  }
  return null;
}

export interface ParentInfo {
  container: DashboardNode;
  pageId?: string;
  index: number;
}

export function findParentInfo(root: DashboardNode, nodeId: string): ParentInfo | null {
  function search(node: DashboardNode): ParentInfo | null {
    if (node.children) {
      const idx = node.children.findIndex((c) => c.id === nodeId);
      if (idx !== -1) return { container: node, index: idx };
      for (const c of node.children) {
        const f = search(c);
        if (f) return f;
      }
    }
    if (node.pages) {
      for (const p of node.pages) {
        const idx = p.children.findIndex((c) => c.id === nodeId);
        if (idx !== -1) return { container: node, pageId: p.id, index: idx };
        for (const c of p.children) {
          const f = search(c);
          if (f) return f;
        }
      }
    }
    return null;
  }
  return search(root);
}

function deepClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

export function removeNodeById(
  root: DashboardNode,
  nodeId: string,
): [DashboardNode, DashboardNode | null] {
  const r = deepClone(root);
  let removed: DashboardNode | null = null;

  function doRemove(node: DashboardNode): boolean {
    if (node.children) {
      const idx = node.children.findIndex((c) => c.id === nodeId);
      if (idx !== -1) {
        removed = node.children.splice(idx, 1)[0];
        return true;
      }
      for (const c of node.children) if (doRemove(c)) return true;
    }
    if (node.pages) {
      for (const p of node.pages) {
        const idx = p.children.findIndex((c) => c.id === nodeId);
        if (idx !== -1) {
          removed = p.children.splice(idx, 1)[0];
          return true;
        }
        for (const c of p.children) if (doRemove(c)) return true;
      }
    }
    return false;
  }
  doRemove(r);
  return [r, removed];
}

export function insertNodeIntoContainer(
  root: DashboardNode,
  containerId: string,
  pageId: string | undefined,
  index: number,
  node: DashboardNode,
): DashboardNode {
  const r = deepClone(root);

  function doInsert(n: DashboardNode): boolean {
    if (n.id === containerId) {
      if (pageId && n.pages) {
        const page = n.pages.find((p) => p.id === pageId);
        if (page) {
          const clampedIdx = Math.min(index, page.children.length);
          page.children.splice(clampedIdx, 0, node);
          return true;
        }
      } else if (n.children !== undefined) {
        const clampedIdx = Math.min(index, n.children.length);
        n.children.splice(clampedIdx, 0, node);
        return true;
      }
    }
    if (n.children) for (const c of n.children) if (doInsert(c)) return true;
    if (n.pages) for (const p of n.pages) for (const c of p.children) if (doInsert(c)) return true;
    return false;
  }
  doInsert(r);
  return r;
}

export function moveNode(
  root: DashboardNode,
  nodeId: string,
  targetContainerId: string,
  targetPageId: string | undefined,
  targetIndex: number,
): DashboardNode {
  // If moving within same container, adjust index
  const parentInfo = findParentInfo(root, nodeId);
  let adjustedIndex = targetIndex;
  if (
    parentInfo &&
    parentInfo.container.id === targetContainerId &&
    parentInfo.pageId === targetPageId &&
    parentInfo.index < targetIndex
  ) {
    adjustedIndex = targetIndex - 1;
  }

  const [newRoot, movedNode] = removeNodeById(root, nodeId);
  if (!movedNode) return root;
  return insertNodeIntoContainer(newRoot, targetContainerId, targetPageId, adjustedIndex, movedNode);
}

/** Returns true if ancestorId is an ancestor of nodeId in the tree */
export function isAncestor(root: DashboardNode, ancestorId: string, nodeId: string): boolean {
  const node = findNodeById(root, ancestorId);
  if (!node) return false;
  return findNodeById(node, nodeId) !== null;
}

// ─── Default Layout ──────────────────────────────────────────────────────────

/**
 * Standard-Layout für Handys: schmale, einspaltige Stapel mit den wichtigsten
 * Kennzahlen. Wird auf Mobilgeräten immer verwendet (nicht editierbar) –
 * unabhängig vom individuell angepassten Desktop-Layout.
 */
export const DEFAULT_MOBILE_LAYOUT: DashboardNode = {
  id: 'mroot',
  type: 'grid-pages',
  pages: [
    {
      id: 'mpage1',
      label: 'Übersicht',
      children: [
        {
          id: 'mb1',
          type: 'grid-bento',
          props: { columns: 2 },
          children: [
            { id: 'me1', type: 'kpi-einnahmen-monat',   props: { colSpan: 1 } },
            { id: 'me2', type: 'kpi-ausgaben-monat',    props: { colSpan: 1 } },
            { id: 'me3', type: 'kpi-betriebsergebnis',  props: { colSpan: 2 } },
            { id: 'me4', type: 'chart-last28days',      props: { colSpan: 2 } },
            { id: 'me5', type: 'list-recent-invoices',  props: { colSpan: 2 } },
          ],
        },
      ],
    },
    {
      id: 'mpage2',
      label: 'Monat',
      children: [
        {
          id: 'mb2',
          type: 'grid-bento',
          props: { columns: 2 },
          children: [
            { id: 'mm1', type: 'kpi-saldo-monat',      props: { colSpan: 2 } },
            { id: 'mm2', type: 'chart-month',          props: { colSpan: 2 } },
            { id: 'mm3', type: 'list-top-ausgaben',    props: { colSpan: 2 } },
          ],
        },
      ],
    },
    {
      id: 'mpage3',
      label: 'Jahr',
      children: [
        {
          id: 'mb3',
          type: 'grid-bento',
          props: { columns: 2 },
          children: [
            { id: 'mj1', type: 'kpi-einnahmen-ytd',    props: { colSpan: 1 } },
            { id: 'mj2', type: 'kpi-ausgaben-ytd',     props: { colSpan: 1 } },
            { id: 'mj3', type: 'chart-revenue',        props: { colSpan: 2 } },
            { id: 'mj4', type: 'list-forecast',        props: { colSpan: 2 } },
          ],
        },
      ],
    },
  ],
};

/** Jede Seite: oben vier Kennzahlen, darunter wenige Blöcke zu je zwei Spalten. */
export const DEFAULT_LAYOUT: DashboardNode = {
  id: 'root',
  type: 'grid-pages',
  pages: [
    {
      id: 'page1', label: 'Übersicht',
      children: [{ id: 'b1', type: 'grid-bento', props: { columns: 4 }, children: [
        { id: 'p1e1', type: 'kpi-einnahmen-monat', props: { colSpan: 1 } },
        { id: 'p1e2', type: 'kpi-ausgaben-monat', props: { colSpan: 1 } },
        { id: 'p1e3', type: 'kpi-saldo-prognose', props: { colSpan: 1 } },
        { id: 'p1e4', type: 'kpi-betriebsergebnis-afa', props: { colSpan: 1 } },
        { id: 'p1e5', type: 'chart-last28days', props: { colSpan: 2 } },
        { id: 'p1e6', type: 'list-recent-invoices', props: { colSpan: 2 } },
        { id: 'p1e7', type: 'list-forecast', props: { colSpan: 2 } },
        { id: 'p1e8', type: 'list-recent-emails', props: { colSpan: 2 } },
      ] }],
    },
    {
      id: 'page2', label: 'Monat',
      children: [{ id: 'b2', type: 'grid-bento', props: { columns: 4 }, children: [
        { id: 'p2e1', type: 'kpi-einnahmen-monat', props: { colSpan: 1 } },
        { id: 'p2e2', type: 'kpi-ausgaben-monat', props: { colSpan: 1 } },
        { id: 'p2e3', type: 'kpi-saldo-monat', props: { colSpan: 1 } },
        { id: 'p2e4', type: 'kpi-saldo-prognose', props: { colSpan: 1 } },
        { id: 'p2e5', type: 'chart-month', props: { colSpan: 4 } },
        { id: 'p2e6', type: 'list-forecast', props: { colSpan: 2 } },
        { id: 'p2e7', type: 'list-forecast-28d', props: { colSpan: 2 } },
      ] }],
    },
    {
      id: 'page3', label: 'Jahr',
      children: [{ id: 'b3', type: 'grid-bento', props: { columns: 4 }, children: [
        { id: 'p3e1', type: 'kpi-einnahmen-ytd', props: { colSpan: 1 } },
        { id: 'p3e2', type: 'kpi-ausgaben-ytd', props: { colSpan: 1 } },
        { id: 'p3e3', type: 'kpi-saldo-ytd', props: { colSpan: 1 } },
        { id: 'p3e4', type: 'kpi-betriebsergebnis-afa', props: { colSpan: 1 } },
        { id: 'p3e5', type: 'chart-revenue', props: { colSpan: 2 } },
        { id: 'p3e6', type: 'chart-category-donut', props: { colSpan: 2 } },
        { id: 'p3e7', type: 'chart-cashflow', props: { colSpan: 2 } },
        { id: 'p3e8', type: 'chart-jahresprognose', props: { colSpan: 2 } },
        { id: 'p3e9', type: 'card-monatsuebersicht', props: { colSpan: 2 } },
        { id: 'p3e10', type: 'card-jahresvergleich', props: { colSpan: 2 } },
      ] }],
    },
    {
      id: 'page4', label: 'Steuer',
      children: [{ id: 'b4', type: 'grid-bento', props: { columns: 4 }, children: [
        { id: 'p4e1', type: 'kpi-betriebsergebnis-afa', props: { colSpan: 1 } },
        { id: 'p4e2', type: 'kpi-steuerruecklage', props: { colSpan: 1 } },
        { id: 'p4e3', type: 'kpi-ust-jahr', props: { colSpan: 1 } },
        { id: 'p4e4', type: 'kpi-afa-jahres', props: { colSpan: 1 } },
        { id: 'p4e5', type: 'kpi-kleinunternehmer', props: { colSpan: 2 } },
        { id: 'p4e6', type: 'card-sonderausgaben', props: { colSpan: 2 } },
        { id: 'p4e7', type: 'chart-afa-timeline', props: { colSpan: 2 } },
        { id: 'p4e8', type: 'chart-afa-donut', props: { colSpan: 2 } },
        { id: 'p4e9', type: 'card-afa-uebersicht', props: { colSpan: 4 } },
      ] }],
    },
    {
      id: 'page5', label: 'Ausblick',
      children: [{ id: 'b5', type: 'grid-bento', props: { columns: 4 }, children: [
        { id: 'p5e1', type: 'kpi-saldo-monat', props: { colSpan: 1 } },
        { id: 'p5e2', type: 'kpi-saldo-prognose', props: { colSpan: 1 } },
        { id: 'p5e3', type: 'kpi-mrc', props: { colSpan: 1 } },
        { id: 'p5e4', type: 'kpi-steuerruecklage', props: { colSpan: 1 } },
        { id: 'p5e5', type: 'chart-cashflow', props: { colSpan: 2 } },
        { id: 'p5e6', type: 'chart-jahresprognose', props: { colSpan: 2 } },
        { id: 'p5e7', type: 'list-forecast-28d', props: { colSpan: 2 } },
        { id: 'p5e8', type: 'list-abos', props: { colSpan: 2 } },
      ] }],
    },
    {
      id: 'page6', label: 'Analyse',
      children: [{ id: 'b6', type: 'grid-bento', props: { columns: 4 }, children: [
        { id: 'p6e1', type: 'kpi-avg-einnahmen-monat', props: { colSpan: 1 } },
        { id: 'p6e2', type: 'kpi-avg-ausgaben-monat', props: { colSpan: 1 } },
        { id: 'p6e3', type: 'kpi-marge', props: { colSpan: 1 } },
        { id: 'p6e4', type: 'kpi-kundenkonzentration', props: { colSpan: 1 } },
        { id: 'p6e5', type: 'list-top-partner', props: { colSpan: 2 } },
        { id: 'p6e6', type: 'chart-category-donut', props: { colSpan: 2 } },
        { id: 'p6e7', type: 'list-top-einnahmen', props: { colSpan: 2 } },
        { id: 'p6e8', type: 'list-top-ausgaben', props: { colSpan: 2 } },
      ] }],
    },
    {
      id: 'page7', label: 'Alle Jahre',
      children: [{ id: 'b7', type: 'grid-bento', props: { columns: 4 }, children: [
        { id: 'p7e1', type: 'kpi-gesamt-einnahmen', props: { colSpan: 1 } },
        { id: 'p7e2', type: 'kpi-gesamt-ausgaben', props: { colSpan: 1 } },
        { id: 'p7e3', type: 'kpi-gesamt-saldo', props: { colSpan: 1 } },
        { id: 'p7e4', type: 'kpi-gesamt-bestes-jahr', props: { colSpan: 1 } },
        { id: 'p7e5', type: 'chart-gesamt-revenue', props: { colSpan: 2 } },
        { id: 'p7e6', type: 'chart-gesamt-cashflow', props: { colSpan: 2 } },
        { id: 'p7e7', type: 'card-vermoegenscheck', props: { colSpan: 2 } },
        { id: 'p7e8', type: 'card-investitionsspiegel', props: { colSpan: 2 } },
      ] }],
    },
    {
      id: 'page8', label: 'Fahrtenbuch',
      children: [{ id: 'b8', type: 'grid-bento', props: { columns: 4 }, children: [
        { id: 'p8e1', type: 'kpi-fahrt-km', props: { colSpan: 1 } },
        { id: 'p8e2', type: 'kpi-fahrt-absetzbar', props: { colSpan: 1 } },
        { id: 'p8e3', type: 'kpi-fahrt-km-monat', props: { colSpan: 1 } },
        { id: 'p8e4', type: 'kpi-fahrt-absetzbar-monat', props: { colSpan: 1 } },
        { id: 'p8e5', type: 'chart-fahrt-map', props: { colSpan: 3 } },
        { id: 'p8e6', type: 'card-fahrtenbuch', props: { colSpan: 1 } },
      ] }],
    },
  ],
};
