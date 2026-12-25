// Seitenleiste am Desktop.
//
// Sie trägt alles, was zur ganzen App gehört: Suche, die eine Hauptaktion,
// die Bereiche und – ganz unten – was sich von selbst meldet (Hinweise zu den
// Daten, Abgleich zwischen Geräten). Eine eigene Kopfleiste über dem Inhalt
// gibt es nicht mehr; der Platz gehört der jeweiligen Seite.
//
// Die Bereiche sind in Gruppen sortiert statt in einer Liste von sechzehn
// gleichrangigen Einträgen: oben das Tagesgeschäft, darunter Rechnungen,
// Auswertung und Werkzeuge.

import { NavLink, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  FileStack,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { DESKTOP_NAV_ITEMS, NAV_GROUPS, navItemsFor, type NavItem } from './navItems';
import { useAppStore } from '@/store';
import { useShellStore } from '@/store/shellStore';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { DataIssuesIndicator } from './DataIssuesIndicator';
import { SyncIndicator } from './SyncIndicator';

function useNavHistory() {
  const location = useLocation();
  const navType = useNavigationType(); // 'PUSH' | 'POP' | 'REPLACE'

  const getHistoryIdx = () => (window.history.state as { idx?: number })?.idx ?? 0;

  const [state, setState] = useState(() => {
    const idx = getHistoryIdx();
    return { idx, maxIdx: idx };
  });

  useEffect(() => {
    const currentIdx = getHistoryIdx();
    if (navType === 'PUSH') {
      // Ein neuer Schritt verwirft alles, was „vorwärts" lag.
      setState({ idx: currentIdx, maxIdx: currentIdx });
    } else if (navType === 'POP') {
      setState((prev) => ({
        idx: currentIdx,
        maxIdx: Math.max(prev.maxIdx, currentIdx),
      }));
    } else {
      setState((prev) => ({ ...prev, idx: currentIdx }));
    }
  }, [location, navType]); // eslint-disable-line react-hooks/exhaustive-deps

  return { canGoBack: state.idx > 0, canGoForward: state.idx < state.maxIdx };
}

/** „Strg K" unter Windows und Linux, „⌘K" auf dem Mac. */
const SEARCH_SHORTCUT = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Strg K';

const ROW = 'flex h-8 items-center gap-2.5 rounded-md text-[13.5px] transition-colors';
const ROW_IDLE = 'text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground';
const ROW_ACTIVE = 'bg-sidebar-accent font-medium text-sidebar-accent-foreground';
const ICON_BUTTON =
  'flex h-7 w-7 items-center justify-center rounded-md text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground disabled:pointer-events-none disabled:opacity-30';

export function Sidebar() {
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggle = useAppStore((s) => s.toggleSidebar);
  const hiddenNavItems = useAppStore((s) => s.hiddenNavItems);
  const rechtsform = useAppStore((s) => s.rechtsform);
  const privacyMode = useAppStore((s) => s.privacyMode);
  const togglePrivacyMode = useAppStore((s) => s.togglePrivacyMode);
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const draftsCount = useAppStore((s) => s.drafts?.length ?? 0);
  const setNewInvoiceOpen = useShellStore((s) => s.setNewInvoiceOpen);
  const setDraftsOpen = useShellStore((s) => s.setDraftsOpen);
  const navigate = useNavigate();
  const { canGoBack, canGoForward } = useNavHistory();

  const items = navItemsFor(rechtsform, DESKTOP_NAV_ITEMS).filter(
    (i) => !hiddenNavItems.includes(i.to) && !i.ausserhalbSeitenleiste,
  );
  const mainGroups = NAV_GROUPS.filter((g) => g !== 'System');
  const systemItems = items.filter((i) => i.group === 'System');

  const link = ({ to, label, icon: Icon, tutorialId }: NavItem) => (
    <NavLink
      key={to}
      to={to}
      end={to === '/'}
      data-tutorial={tutorialId}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(ROW, collapsed ? 'justify-center px-0' : 'px-2.5', isActive ? ROW_ACTIVE : ROW_IDLE)
      }
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      {!collapsed && <span className="truncate">{label}</span>}
    </NavLink>
  );

  return (
    <aside
      data-sidebar
      data-collapsed={collapsed || undefined}
      className={cn(
        'flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200',
        collapsed ? 'w-[3.75rem]' : 'w-60',
      )}
    >
      {/* Kopf: Name und Verlauf */}
      <div className={cn('flex h-12 shrink-0 items-center gap-2', collapsed ? 'justify-center px-0' : 'pr-2 pl-3.5')}>
        <img src="/klevr.svg" alt="" className="h-6 w-6 shrink-0 rounded-md" />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">Klevr</span>
            <button onClick={() => navigate(-1)} disabled={!canGoBack} title="Zurück" aria-label="Zurück" className={ICON_BUTTON}>
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button onClick={() => navigate(1)} disabled={!canGoForward} title="Vor" aria-label="Vor" className={ICON_BUTTON}>
              <ArrowRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* Suche und Hauptaktion */}
      <div className={cn('shrink-0 space-y-2 pb-3', collapsed ? 'px-2.5' : 'px-3')}>
        <button
          onClick={() => setSearchOpen(true)}
          data-tutorial="topbar-search"
          title={collapsed ? `Suchen (${SEARCH_SHORTCUT})` : undefined}
          aria-label="Suchen"
          className={cn(
            'flex h-8 w-full items-center gap-2 rounded-md border border-sidebar-border bg-background text-[13.5px] text-muted-foreground transition-colors hover:border-input hover:text-foreground',
            collapsed ? 'justify-center px-0' : 'px-2.5',
          )}
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Suchen</span>
              <kbd className="font-sans text-[11.5px] text-muted-foreground/80">{SEARCH_SHORTCUT}</kbd>
            </>
          )}
        </button>
        <Button
          onClick={() => setNewInvoiceOpen(true)}
          data-tutorial="topbar-new-invoice"
          title={collapsed ? 'Beleg hinzufügen' : undefined}
          aria-label="Beleg hinzufügen"
          className={cn('w-full', collapsed ? 'px-0' : 'justify-start gap-2 px-2.5')}
        >
          <Plus className="h-4 w-4" />
          {!collapsed && 'Beleg hinzufügen'}
        </Button>
      </div>

      {/* Bereiche */}
      <nav aria-label="Bereiche" className={cn('min-h-0 flex-1 overflow-y-auto pb-2', collapsed ? 'px-2.5' : 'px-2')}>
        {mainGroups.map((group, index) => {
          const groupItems = items.filter((i) => i.group === group);
          if (groupItems.length === 0) return null;
          return (
            <div key={group} className="space-y-0.5">
              {index > 0 &&
                (collapsed ? (
                  <div className="mx-1 my-2 border-t border-sidebar-border" />
                ) : (
                  <p data-nav-group className="px-2.5 pt-4 pb-1 text-[12px] font-medium text-muted-foreground">{group}</p>
                ))}
              {groupItems.map(link)}
              {/* Entwürfe gehören zu den Belegen und erscheinen nur, wenn welche warten. */}
              {group === 'Belege' && draftsCount > 0 && (
                <button
                  onClick={() => setDraftsOpen(true)}
                  title={collapsed ? `${draftsCount} Entwürfe` : undefined}
                  className={cn(ROW, 'w-full', collapsed ? 'justify-center px-0' : 'px-2.5', ROW_IDLE)}
                >
                  <FileStack className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  {!collapsed && (
                    <>
                      <span className="flex-1 truncate text-left">Entwürfe</span>
                      <span className="rounded-full bg-primary px-1.5 text-[11.5px] leading-[18px] font-medium text-primary-foreground">
                        {draftsCount > 99 ? '99+' : draftsCount}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          );
        })}
      </nav>

      {/* Fuß: was sich von selbst meldet, dann Einstellungen und Hilfe */}
      <div className={cn('shrink-0 space-y-0.5 border-t border-sidebar-border py-2', collapsed ? 'px-2.5' : 'px-2')}>
        <DataIssuesIndicator variant="row" compact={collapsed} />
        <SyncIndicator variant="row" compact={collapsed} hideWhenOff />
        <nav aria-label="System" className="space-y-0.5">
          {systemItems.map(link)}
        </nav>
        <div className={cn('flex items-center pt-1', collapsed ? 'flex-col gap-1' : 'gap-1 pl-1')}>
          <button
            onClick={togglePrivacyMode}
            title={privacyMode ? 'Beträge einblenden' : 'Beträge ausblenden'}
            aria-label={privacyMode ? 'Beträge einblenden' : 'Beträge ausblenden'}
            aria-pressed={privacyMode}
            className={cn(ICON_BUTTON, privacyMode && 'bg-sidebar-accent text-sidebar-foreground')}
          >
            {privacyMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
          <button
            onClick={toggle}
            title={collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
            aria-label={collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
            className={cn(ICON_BUTTON, !collapsed && 'ml-auto')}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </aside>
  );
}
