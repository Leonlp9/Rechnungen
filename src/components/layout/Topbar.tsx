// Die zwei Zeilen über dem Inhalt – auf jeder Seite gleich.
//
//   1. Kopfleiste   Zurück/Vor, Suche, was sich von selbst meldet, und
//                   „Beleg hinzufügen".
//   2. Seitenzeile  links der Name der Seite und ihre Ansichten, rechts ihre
//                   Aktionen.
//
// Seiten füllen die zweite Zeile über <PageActions> und <PageTabs>. Eigene
// Kopfleisten bauen sie nicht mehr.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Bot, ChevronRight, Eye, EyeOff, PanelLeftClose, PanelLeftOpen, Plus, Search,
} from 'lucide-react';
import { useAppStore } from '@/store';
import { useShellStore } from '@/store/shellStore';
import { useChatStore } from '@/store/chatStore';
import { useIsMobile } from '@/hooks/useIsMobile';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { desktopName, istSeite, NAV_ITEMS, navItemsFor } from './navItems';
import { DataIssuesIndicator } from './DataIssuesIndicator';
import { SyncIndicator } from './SyncIndicator';

/** „Strg K" unter Windows und Linux, „⌘K" auf dem Mac. */
const SEARCH_SHORTCUT = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Strg K';

function useNavHistory() {
  const location = useLocation();
  const navType = useNavigationType();
  const idxJetzt = () => (window.history.state as { idx?: number })?.idx ?? 0;
  const [state, setState] = useState(() => ({ idx: idxJetzt(), maxIdx: idxJetzt() }));

  useEffect(() => {
    const idx = idxJetzt();
    if (navType === 'PUSH') setState({ idx, maxIdx: idx }); // verwirft, was „vorwärts" lag
    else if (navType === 'POP') setState((p) => ({ idx, maxIdx: Math.max(p.maxIdx, idx) }));
    else setState((p) => ({ ...p, idx }));
  }, [location, navType]);

  return { canGoBack: state.idx > 0, canGoForward: state.idx < state.maxIdx };
}

function Symbolknopf({ label, onClick, disabled, aktiv, className, children, ...rest }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  aktiv?: boolean;
  children: React.ReactNode;
} & React.ComponentProps<'button'>) {
  return (
    <Button
      variant="ghost"
      size="icon"
      title={label}
      aria-label={label}
      aria-pressed={aktiv}
      onClick={onClick}
      disabled={disabled}
      className={cn('text-muted-foreground', aktiv && 'bg-accent text-foreground', className)}
      {...rest}
    >
      {children}
    </Button>
  );
}

export function Topbar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { canGoBack, canGoForward } = useNavHistory();
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggle = useAppStore((s) => s.toggleSidebar);
  const rechtsform = useAppStore((s) => s.rechtsform);
  const privacyMode = useAppStore((s) => s.privacyMode);
  const togglePrivacyMode = useAppStore((s) => s.togglePrivacyMode);
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const showAiChat = useAppStore((s) => s.showAiChat);
  const chatOpen = useChatStore((s) => s.isOpen);
  const setChatOpen = useChatStore((s) => s.setOpen);
  const { crumb, setTabsSlot, setActionsSlot, setNewInvoiceOpen } = useShellStore();

  const seite = navItemsFor(rechtsform, NAV_ITEMS).find((i) => istSeite(pathname, i.to));
  const protokoll = pathname === '/revisionsprotokoll';
  const titel = protokoll ? 'Einstellungen' : seite ? (seite.to === '/steuerbericht' ? 'Steuer' : seite.to === '/invoices' ? 'Belege' : desktopName(seite)) : 'Klevr';
  const spur = protokoll ? 'Änderungsprotokoll' : seite && seite.to !== '/' && pathname !== seite.to ? crumb : null;

  return (
    <>
      <header data-topbar className="flex h-12 shrink-0 items-center gap-0.5 border-b border-border px-6">
        <Symbolknopf label={collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'} onClick={toggle} className="-ml-2">
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </Symbolknopf>
        <Symbolknopf label="Zurück" onClick={() => navigate(-1)} disabled={!canGoBack}><ArrowLeft /></Symbolknopf>
        <Symbolknopf label="Vor" onClick={() => navigate(1)} disabled={!canGoForward}><ArrowRight /></Symbolknopf>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          data-tutorial="topbar-search"
          aria-label="Suchen"
          className="ml-2 flex h-8 w-full max-w-sm min-w-0 items-center gap-2 rounded-md border border-input bg-background px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted"
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span className="flex-1 truncate text-left">Suchen</span>
          <kbd className="shrink-0 font-sans text-xs">{SEARCH_SHORTCUT}</kbd>
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-0.5 pl-4">
          <DataIssuesIndicator />
          <SyncIndicator compact hideWhenOff />
          <Symbolknopf label={privacyMode ? 'Beträge einblenden' : 'Beträge ausblenden'} onClick={togglePrivacyMode} aktiv={privacyMode}>
            {privacyMode ? <EyeOff /> : <Eye />}
          </Symbolknopf>
          {showAiChat && (
            <Symbolknopf label="KI-Assistent" onClick={() => setChatOpen(!chatOpen)} aktiv={chatOpen} data-tutorial="ai-chat-btn">
              <Bot />
            </Symbolknopf>
          )}
          <Button variant="outline" className="ml-2" data-tutorial="topbar-new-invoice" onClick={() => setNewInvoiceOpen(true)}>
            <Plus />Beleg hinzufügen
          </Button>
        </div>
      </header>

      <div data-pagebar className="flex h-12 shrink-0 items-center gap-6 border-b border-border px-6">
        <div className={cn('flex items-center gap-1.5 text-[15px] font-semibold whitespace-nowrap', spur ? 'min-w-0 shrink' : 'shrink-0')}>
          {spur ? (
            <>
              <Link to={protokoll ? '/settings?tab=daten' : seite!.to} className="shrink-0 text-muted-foreground hover:text-foreground">{titel}</Link>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate" title={spur}>{spur}</span>
            </>
          ) : titel}
        </div>
        <div ref={setTabsSlot} className="flex h-full min-w-0 items-stretch overflow-x-auto [scrollbar-width:none] empty:hidden" />
        <div ref={setActionsSlot} data-page-actions className="ml-auto flex shrink-0 items-center gap-2" />
      </div>
    </>
  );
}

const REITER = 'flex h-full items-center px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground';
const REITER_AKTIV = 'text-foreground shadow-[inset_0_-2px_var(--primary)]';

/** Aktionen der Seite, rechts in der Reiterzeile. Auf dem Handy ohne Wirkung. */
export function PageActions({ children }: { children: React.ReactNode }) {
  const slot = useShellStore((s) => s.actionsSlot);
  const isMobile = useIsMobile();
  return slot && !isMobile ? createPortal(children, slot) : null;
}

/** Eigene Ansichten einer Seite, die allein in ihrem Bereich steht. */
export function PageTabs<T extends string>({ value, onChange, options, label }: {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  label: string;
}) {
  const slot = useShellStore((s) => s.tabsSlot);
  const isMobile = useIsMobile();
  if (!slot || isMobile) return null;
  return createPortal(
    <div role="tablist" aria-label={label} className="flex">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" data-reiter aria-selected={o.value === value} onClick={() => onChange(o.value)} className={cn(REITER, o.value === value && REITER_AKTIV)}>
          {o.label}
        </button>
      ))}
    </div>,
    slot,
  );
}

/** Name der geöffneten Unterseite für die Kopfleiste („Belege › Muster GmbH"). */
export function usePageCrumb(name: string | null | undefined) {
  const setCrumb = useShellStore((s) => s.setCrumb);
  useEffect(() => {
    setCrumb(name || null);
    return () => setCrumb(null);
  }, [name, setCrumb]);
}
