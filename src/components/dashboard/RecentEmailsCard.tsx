import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGmailStore } from '@/store/gmailStore';
import { fetchEmails, getValidToken } from '@/lib/gmail';
import { imapFetchEmails } from '@/lib/imap';
import type { GmailMessage } from '@/lib/gmail';
import { Settings, Paperclip } from 'lucide-react';
import { format as formatEmailDate } from '@/lib/emailDate';
import { AlleKnopf, Baustein } from './bausteine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const DASHBOARD_EMAILS_ACCOUNT_KEY = 'dashboard_emails_account';

export interface RecentEmailsCardProps {
  editMode?: boolean;
  settingsOpen?: boolean;
  onSettingsClose?: () => void;
}

export const RecentEmailsCard: React.FC<RecentEmailsCardProps> = ({ editMode = false, settingsOpen, onSettingsClose }) => {
  const navigate = useNavigate();
  const accounts = useGmailStore((s) => s.accounts);
  const updateAccountToken = useGmailStore((s) => s.updateAccountToken);
  const updateAccountEmails = useGmailStore((s) => s.updateAccountEmails);

  const [selectedAccount, setSelectedAccount] = useState<string>(() => {
    return localStorage.getItem(DASHBOARD_EMAILS_ACCOUNT_KEY) ?? '__all__';
  });

  // Per-account loading + fetched emails (only for this widget, 5 per account)
  const [fetched, setFetched] = useState<Record<string, GmailMessage[]>>({});
  const [loadingAccounts, setLoadingAccounts] = useState<Set<string>>(new Set());

  const handleSelectAccount = (value: string) => {
    setSelectedAccount(value);
    localStorage.setItem(DASHBOARD_EMAILS_ACCOUNT_KEY, value);
  };

  // Fetch the 5 newest inbox mails for every account on mount
  useEffect(() => {
    if (accounts.length === 0) return;
    let cancelled = false;

    const fetchForAccount = async (acc: typeof accounts[0]) => {
      setLoadingAccounts((s) => new Set(s).add(acc.email));
      try {
        let messages: GmailMessage[] = [];
        if (acc.type === 'imap' && acc.imapConfig) {
          const res = await imapFetchEmails(acc.imapConfig, acc.email, 1, 'INBOX');
          messages = res.messages.slice(0, 5);
        } else if (acc.token) {
          const at = await getValidToken(acc.token, (t) => updateAccountToken(acc.email, t));
          const res = await fetchEmails(at, 5, undefined, undefined, 'inbox');
          messages = res.messages;
          // Also update the store so Gmail page stays fresh
          updateAccountEmails(acc.email, res.messages, res.nextPageToken);
        }
        if (!cancelled) {
          setFetched((prev) => ({ ...prev, [acc.email]: messages }));
        }
      } catch {
        if (!cancelled) setFetched((prev) => ({ ...prev, [acc.email]: [] }));
      } finally {
        if (!cancelled) setLoadingAccounts((s) => { const n = new Set(s); n.delete(acc.email); return n; });
      }
    };

    accounts.forEach(fetchForAccount);
    return () => { cancelled = true; };
  }, [accounts.map((a) => a.email).join(',')]);

  // Determine loading state for the current selection
  const isLoading = (() => {
    if (selectedAccount === '__all__') return accounts.some((a) => loadingAccounts.has(a.email));
    return loadingAccounts.has(selectedAccount);
  })();

  // Collect emails from fetched results (fall back to store cache while loading)
  const emails = (() => {
    const getForAccount = (email: string) =>
      fetched[email] ?? accounts.find((a) => a.email === email)?.emails ?? [];

    if (selectedAccount === '__all__') {
      const all = accounts.flatMap((a) =>
        getForAccount(a.email).map((e) => ({ ...e, _account: a.email }))
      );
      all.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      return all.slice(0, 5);
    }
    const acc = accounts.find((a) => a.email === selectedAccount);
    if (!acc) return [];
    return getForAccount(acc.email).slice(0, 5).map((e) => ({ ...e, _account: acc.email }));
  })();

  if (accounts.length === 0) {
    return <Baustein titel="Letzte E-Mails" aktion={<AlleKnopf ziel="/gmail" text="Öffnen" />} leer="Noch kein Postfach verbunden."><></></Baustein>;
  }

  return (
    <Baustein
      titel="Letzte E-Mails"
      laden={isLoading && emails.length === 0}
      leer={emails.length === 0 && 'Keine E-Mails im Postfach.'}
      className="divide-y divide-border"
      aktion={
        <div className="flex items-center">
          <AlleKnopf ziel="/gmail" />
        <DropdownMenu
          open={editMode && settingsOpen !== undefined ? settingsOpen : undefined}
          onOpenChange={(open) => { if (!open) onSettingsClose?.(); }}
        >
          <DropdownMenuTrigger asChild>
            {/* In editMode the gear lives in the SortableItem overlay; keep a hidden anchor here */}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Postfach wählen"
              className={cn('pointer-events-auto text-muted-foreground', editMode ? 'invisible w-0 p-0 overflow-hidden' : '')}
            >
              <Settings className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Postfach wählen</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => handleSelectAccount('__all__')}
              className={cn(selectedAccount === '__all__' && 'font-semibold')}
            >
              Alle Postfächer
            </DropdownMenuItem>
            {accounts.map((a) => (
              <DropdownMenuItem
                key={a.email}
                onClick={() => handleSelectAccount(a.email)}
                className={cn(selectedAccount === a.email && 'font-semibold')}
              >
                {a.email}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
      }
    >
      {emails.map((email) => (
        <button
          key={`${email._account}-${email.id}`}
          type="button"
          className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50"
          onClick={() => navigate(`/gmail?accountId=${encodeURIComponent(email._account)}&messageId=${encodeURIComponent(email.id)}`)}
        >
          <span className="min-w-0 flex-1">
            <span className={cn('flex items-center gap-1.5 text-sm', email.isUnread ? 'font-semibold' : 'font-medium')}>
              {email.isUnread && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-label="Ungelesen" />}
              <span className="truncate">{email.from.replace(/<.*>/, '').trim() || email.from}</span>
              {email.hasAttachment && <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Mit Anhang" />}
            </span>
            <span className="mt-0.5 block truncate text-sm text-muted-foreground">{email.subject || 'Ohne Betreff'}</span>
          </span>
          <span className="shrink-0 text-sm text-muted-foreground">{formatEmailDate(email.date)}</span>
        </button>
      ))}
    </Baustein>
  );
};
