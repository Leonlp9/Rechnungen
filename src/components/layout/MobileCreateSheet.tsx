// „Neu"-Blatt für das Handy.
//
// Der mittlere Knopf der unteren Leiste führte bisher direkt zur Kamera. Wer
// eine Rechnung schreiben oder eine PDF-Datei ablegen wollte, musste dafür
// ins „Mehr"-Menü. Jetzt liegt alles, was etwas Neues anlegt, an einer Stelle
// – zwei Tipper, immer derselbe Weg.

import { useNavigate } from 'react-router-dom';
import { Camera, Car, FilePlus2, Upload } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useSheetDrag, SheetGrabber } from '@/components/ui/sheet-drag';
import { ListGroup, ListRow } from '@/components/ui/list-group';
import { useAppStore } from '@/store';
import { useShellStore } from '@/store/shellStore';

export function MobileCreateSheet() {
  const open = useShellStore((s) => s.createOpen);
  const setOpen = useShellStore((s) => s.setCreateOpen);
  const setNewInvoiceOpen = useShellStore((s) => s.setNewInvoiceOpen);
  const angestellt = useAppStore((s) => s.rechtsform === 'angestellt');
  const hidden = useAppStore((s) => s.hiddenNavItems);
  const navigate = useNavigate();
  const close = () => setOpen(false);
  const { contentRef, onGrabberMouseDown } = useSheetDrag(close);

  const go = (to: string) => {
    close();
    navigate(to);
  };

  return (
    <Sheet open={open} onOpenChange={(v) => { if (!v) close(); }}>
      <SheetContent
        ref={contentRef}
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        className="gap-0 rounded-t-2xl p-0"
      >
        <SheetTitle className="sr-only">Neu anlegen</SheetTitle>
        <SheetGrabber onMouseDown={onGrabberMouseDown} />
        <div
          className="space-y-6 px-4 pt-2"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)' }}
        >
          <ListGroup title="Beleg">
            <ListRow
              tint="green"
              icon={<Camera />}
              label="Beleg fotografieren"
              hint="Kassenbon oder Papierrechnung"
              onClick={() => go('/scan')}
            />
            <ListRow
              tint="indigo"
              icon={<Upload />}
              label="Datei hinzufügen"
              hint="PDF oder Bild vom Gerät"
              onClick={() => { close(); setNewInvoiceOpen(true); }}
            />
          </ListGroup>
          {(!angestellt || !hidden.includes('/fahrtenbuch')) && (
            <ListGroup title="Sonst">
              {!angestellt && !hidden.includes('/write-invoice') && (
                <ListRow
                  tint="orange"
                  icon={<FilePlus2 />}
                  label="Rechnung schreiben"
                  hint="An einen Kunden"
                  onClick={() => go('/write-invoice')}
                />
              )}
              {!hidden.includes('/fahrtenbuch') && (
                <ListRow
                  tint="blue"
                  icon={<Car />}
                  label="Fahrt eintragen"
                  hint="Fahrtenbuch"
                  onClick={() => go('/fahrtenbuch')}
                />
              )}
            </ListGroup>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
