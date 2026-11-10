import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, ReceiptText, Plus, Menu, Receipt } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store';
import { useShellStore } from '@/store/shellStore';
import { NAV_ITEMS } from './navItems';

const ITEMS = [
  { to: '/', label: 'Übersicht', icon: LayoutDashboard, exact: true },
  { to: '/invoices', label: 'Belege', icon: ReceiptText },
  { to: '/steuerbericht', label: 'Steuer', icon: Receipt },
];

/**
 * Untere Navigationsleiste. Kein `fixed` – sie ist ein regulärer Flex-Nachbar
 * des Inhalts. Dadurch bekommt der Scrollbereich exakt die restliche Höhe und
 * es entsteht kein leerer Bereich unter der Seite.
 *
 * Aufbau wie in den meisten Apps: links und rechts je zwei Ziele, in der
 * Mitte der Knopf, der etwas Neues anlegt. Alle fünf Einträge haben dieselbe
 * Geometrie – ein Kreis als Icon-Slot, darunter das Label –, nur die Füllung
 * der Mitte unterscheidet sich.
 *
 * Die Klassen `rounded-full`, `bg-foreground` und `text-primary` sind zugleich
 * die Griffe, an denen die Themes die Leiste umformen (schwebende Kapsel bei
 * Apple, flache Leiste bei One UI) – beim Umbauen bitte stehen lassen.
 */

/** Gehört die Seite zum anderen Status? (siehe navItems) */
function isFremd(to: string, rechtsform: string): boolean {
  const eintrag = NAV_ITEMS.find((i) => i.to === to);
  if (!eintrag?.fuer) return false;
  return eintrag.fuer !== (rechtsform === 'angestellt' ? 'angestellt' : 'selbststaendig');
}

const SLOT = 'flex h-10 w-10 items-center justify-center rounded-full transition-colors';
const ITEM = 'flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium transition-colors';

interface Props {
  onOpenMore: () => void;
  moreOpen: boolean;
}

export function MobileNav({ onOpenMore, moreOpen }: Props) {
  const { pathname } = useLocation();
  const hiddenNavItems = useAppStore((s) => s.hiddenNavItems);
  const rechtsform = useAppStore((s) => s.rechtsform);
  const createOpen = useShellStore((s) => s.createOpen);
  const setCreateOpen = useShellStore((s) => s.setCreateOpen);

  // Was in den Einstellungen ausgeblendet wurde, gehört auch hier unten nicht
  // hin – sonst führt die Leiste auf Seiten, die es für den Nutzer nicht mehr
  // gibt. Dasselbe gilt für Seiten, die zum jeweiligen Status nicht passen.
  const items = ITEMS.filter((i) => !hiddenNavItems.includes(i.to) && !isFremd(i.to, rechtsform));
  // Seiten außerhalb der Tabs → „Mehr" als aktiv markieren
  const onOtherPage = !ITEMS.some((i) => (i.exact ? pathname === i.to : pathname.startsWith(i.to)));

  const tab = (item: (typeof ITEMS)[number]) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.exact}
        className={({ isActive }) =>
          cn(ITEM, isActive && !moreOpen && !createOpen ? 'text-primary' : 'text-muted-foreground')
        }
      >
        <span className={SLOT}>
          <Icon className="h-[22px] w-[22px]" strokeWidth={1.75} />
        </span>
        <span>{item.label}</span>
      </NavLink>
    );
  };

  // Der Knopf in der Mitte sitzt zwischen den Zielen – bei drei Tabs nach dem
  // zweiten, bei weniger entsprechend früher.
  const splitAt = Math.min(2, items.length);

  return (
    <nav
      data-mobile-nav
      aria-label="Hauptnavigation"
      className="z-40 flex shrink-0 items-stretch border-t border-border bg-background/95 backdrop-blur"
      // Als Variable statt als fester Innenabstand: So kann ein Theme, das
      // die Leiste schweben lässt oder anders staffelt, den Wert übernehmen.
      style={{ paddingBottom: 'var(--nav-safe-bottom, env(safe-area-inset-bottom, 0px))' }}
    >
      {items.slice(0, splitAt).map(tab)}
      <button
        onClick={() => setCreateOpen(true)}
        aria-label="Neu anlegen"
        aria-haspopup="dialog"
        className={cn(ITEM, 'text-foreground')}
      >
        <span className={cn(SLOT, 'bg-foreground text-background shadow-sm')}>
          <Plus className="h-[22px] w-[22px]" strokeWidth={2} />
        </span>
        <span className="font-semibold text-foreground">Neu</span>
      </button>
      {items.slice(splitAt).map(tab)}
      <button
        onClick={onOpenMore}
        aria-label="Mehr"
        aria-haspopup="dialog"
        className={cn(ITEM, moreOpen || onOtherPage ? 'text-primary' : 'text-muted-foreground')}
      >
        <span className={SLOT}>
          <Menu className="h-[22px] w-[22px]" strokeWidth={1.75} />
        </span>
        <span>Mehr</span>
      </button>
    </nav>
  );
}
