// Begrüßung beim allerersten Start.
//
// Sagt in zwei Sätzen, wofür die App da ist, und bietet die zwei Schritte an,
// mit denen man sinnvoll anfängt. Die Führung durch die Oberfläche ist ein
// Angebot, kein Muss.

import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTutorialStore } from '@/store/tutorialStore';
import { useShellStore } from '@/store/shellStore';

export function WelcomeScreen() {
  const hasSeenTutorial = useTutorialStore((s) => s.hasSeenTutorial);
  const isActive = useTutorialStore((s) => s.isActive);
  const startTutorial = useTutorialStore((s) => s.startTutorial);
  const skipTutorial = useTutorialStore((s) => s.skipTutorial);
  const setNewInvoiceOpen = useShellStore((s) => s.setNewInvoiceOpen);
  const navigate = useNavigate();

  if (hasSeenTutorial || isActive) return null;

  const schritte = [
    {
      titel: 'Absender eintragen',
      text: 'Name, Anschrift und Steuernummer – für deine Rechnungen.',
      los: () => { skipTutorial(); navigate('/settings?tab=profil'); },
    },
    {
      titel: 'Ersten Beleg hinzufügen',
      text: 'Eine Rechnung als PDF oder Foto. Die Angaben werden ausgelesen.',
      los: () => { skipTutorial(); setNewInvoiceOpen(true); },
    },
  ];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="willkommen-titel"
        className="w-full max-w-md rounded-xl border border-border bg-popover p-6 text-popover-foreground shadow-xl"
      >
        <img src="/klevr.svg" alt="" className="h-9 w-9 rounded-lg" />
        <h1 id="willkommen-titel" className="mt-4 text-xl font-semibold">Willkommen bei Klevr</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          Belege ablegen, Rechnungen schreiben und am Jahresende die Zahlen für die Steuer beisammenhaben.
          Alles bleibt auf deinem Gerät.
        </p>

        <div className="mt-5 divide-y divide-border rounded-lg border border-border">
          {schritte.map((s) => (
            <button
              key={s.titel}
              type="button"
              onClick={s.los}
              className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-muted/60"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{s.titel}</span>
                <span className="mt-0.5 block text-[13px] text-muted-foreground">{s.text}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          <Button variant="ghost" className="-ml-2 text-muted-foreground" onClick={startTutorial}>
            Oberfläche zeigen lassen
          </Button>
          <Button onClick={skipTutorial}>Später</Button>
        </div>
      </div>
    </div>
  );
}
