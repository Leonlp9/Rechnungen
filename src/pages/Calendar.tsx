import { CalendarView } from '@/components/gmail/CalendarView';

export default function CalendarPage() {
  return (
    <div className="flex h-full flex-col">
      {/* Am Rechner ist die Werkzeugleiste des Kalenders die Kopfzeile. */}
      <div className="flex items-center border-b border-border px-4 py-2.5 shrink-0 md:hidden">
        <h1 className="text-base font-semibold">Kalender</h1>
      </div>
      <CalendarView />
    </div>
  );
}

