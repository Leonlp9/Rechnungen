import { Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/page';
import { AddMailboxDialog } from './AddMailboxDialog';
import { useState } from 'react';

export function GmailLogin() {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex h-full items-center justify-center p-8">
      <EmptyState
        icon={<Mail />}
        title="Noch kein Postfach verbunden"
        text="Mit einem Postfach holst du Rechnungen direkt aus dem Anhang einer Mail. Gmail, Outlook, iCloud und jedes IMAP-Konto gehen. Die Zugangsdaten bleiben auf diesem Gerät."
        action={<Button onClick={() => setOpen(true)}>Postfach verbinden</Button>}
      />
      <AddMailboxDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
