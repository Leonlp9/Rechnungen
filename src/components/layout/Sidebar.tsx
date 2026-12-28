// Seitenleiste am Desktop: jede Seite, sichtbar und in Gruppen.
//
// Suche, „Beleg hinzufügen" und alles, was sich von selbst meldet, steht in
// der Kopfleiste (siehe Topbar). Jede Zeile hier hat dieselbe Höhe und
// denselben Rand.

import { Link, useLocation } from 'react-router-dom';
import { FileStack, type LucideIcon } from 'lucide-react';
import { DESKTOP_NAV_ITEMS, NAV_GRUPPEN, desktopName, istSeite, navItemsFor, type NavGruppe } from './navItems';
import { useAppStore } from '@/store';
import { useShellStore } from '@/store/shellStore';
import { cn } from '@/lib/utils';

const ZEILE = 'flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-colors';
const RUHE = 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground';

export function Sidebar() {
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const hiddenNavItems = useAppStore((s) => s.hiddenNavItems);
  const rechtsform = useAppStore((s) => s.rechtsform);
  const draftsCount = useAppStore((s) => s.drafts?.length ?? 0);
  const setDraftsOpen = useShellStore((s) => s.setDraftsOpen);
  const { pathname } = useLocation();
  const da = navItemsFor(rechtsform, DESKTOP_NAV_ITEMS).filter((i) => !hiddenNavItems.includes(i.to));

  const inhalt = (Icon: LucideIcon, name: string) => (
    <>
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{name}</span>}
    </>
  );

  const gruppe = (g: NavGruppe, i: number) => {
    const seiten = g.seiten.flatMap((to) => da.find((x) => x.to === to) ?? []);
    if (seiten.length === 0) return null;
    return (
      <div key={g.titel ?? i} role="group" aria-label={g.titel} className="space-y-0.5">
        {g.titel && (collapsed
          ? <div className="mx-2 my-2 h-px bg-sidebar-border" />
          : <div className="flex h-8 items-end px-2.5 pb-1 text-xs font-medium text-muted-foreground">{g.titel}</div>)}
        {seiten.map((s) => {
          const aktiv = istSeite(pathname, s.to) || (s.to === '/settings' && pathname === '/revisionsprotokoll');
          const name = desktopName(s);
          return (
            <Link
              key={s.to}
              to={s.to}
              data-tutorial={s.tutorialId}
              aria-current={aktiv ? 'page' : undefined}
              aria-label={name}
              title={collapsed ? name : undefined}
              className={cn(ZEILE, aktiv ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground' : RUHE)}
            >
              {inhalt(s.icon, name)}
            </Link>
          );
        })}
        {g.titel === 'Belege' && draftsCount > 0 && (
          <button type="button" onClick={() => setDraftsOpen(true)} title="Abgelegte Dateien, die noch kein Beleg sind" className={cn(ZEILE, RUHE)}>
            {inhalt(FileStack, 'Entwürfe')}
            {!collapsed && <span className="text-xs tabular-nums">{draftsCount}</span>}
          </button>
        )}
      </div>
    );
  };

  return (
    <aside
      data-sidebar
      data-collapsed={collapsed || undefined}
      className={cn(
        'flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200',
        collapsed ? 'w-[3.25rem]' : 'w-52',
      )}
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-sidebar-border px-4">
        <img src="/klevr.svg" alt="" className="h-5 w-5 shrink-0 rounded-sm" />
        {!collapsed && <span className="truncate text-[15px] font-semibold">Klevr</span>}
      </div>
      <nav aria-label="Seiten" className="min-h-0 flex-1 overflow-y-auto p-2 [scrollbar-width:thin]">
        {NAV_GRUPPEN.filter((g) => !g.unten).map(gruppe)}
      </nav>
      <nav aria-label="System" className="shrink-0 border-t border-sidebar-border p-2">
        {NAV_GRUPPEN.filter((g) => g.unten).map(gruppe)}
      </nav>
    </aside>
  );
}
