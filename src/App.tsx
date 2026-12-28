import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { lazy, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import Dashboard from "@/pages/Dashboard";

// Die Übersicht ist die Startseite und gehört ins Startpaket. Alle anderen
// Seiten werden erst geladen, wenn man sie öffnet – das Startpaket war mit
// allen zwanzig Seiten und ihren Bibliotheken 4,6 MB groß.
const AllInvoices = lazy(() => import("@/pages/AllInvoices"));
const SettingsPage = lazy(() => import("@/pages/Settings"));
const InvoiceDetail = lazy(() => import("@/components/invoices/InvoiceDetail"));
const WriteInvoice = lazy(() => import("@/pages/WriteInvoice"));
const InvoiceDesigner = lazy(() => import("@/pages/InvoiceDesigner"));
const HelpPage = lazy(() => import("@/pages/Help"));
const ListsPage = lazy(() => import("@/pages/Lists"));
const GmailPage = lazy(() => import("@/pages/Gmail"));
const CalendarPage = lazy(() => import("@/pages/Calendar"));
const FahrtenbuchPage = lazy(() => import("@/pages/Fahrtenbuch"));
const CustomersPage = lazy(() => import("@/pages/Customers"));
const BankImportPage = lazy(() => import("@/pages/BankImport"));
const SteuerbrichtPage = lazy(() => import("@/pages/Steuerbericht"));
const GehaltPage = lazy(() => import("@/pages/Gehalt"));
const SteuerberichtAngestelltPage = lazy(() => import("@/pages/SteuerberichtAngestellt"));
const ProjectsPage = lazy(() => import("@/pages/Projects"));
const ProjectDetailPage = lazy(() => import("@/pages/ProjectDetail"));
const RevisionsprotokollPage = lazy(() => import("@/pages/Revisionsprotokoll"));
const KrankenkassePage = lazy(() => import("@/pages/Krankenkasse"));
const PruefungPage = lazy(() => import("@/pages/Pruefung"));
const MobileScanPage = lazy(() => import("@/pages/MobileScan"));
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { UpdateDialog } from "@/components/UpdateDialog";
import { registerUpdateSetter, startDownload, openInstaller, type UpdateState } from "@/lib/updater";
import { useAppStore, APP_THEMES } from "@/store";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { importBackup } from "@/lib/backup";
import { toast } from "sonner";
import { migrateSecretsToKeychain } from "@/lib/keyring-migration";
import { GeminiConsentProvider } from "@/components/GeminiConsentProvider";
import { verifyAuditIntegrity, getAllInvoices, getDb } from "@/lib/db";
import { countPendingConversions, ensureCurrencyConversions } from "@/lib/currency";
import { wendeAkzentAn, wendeTextgroesseAn } from "@/lib/akzent";
import "./App.css";

/**
 * Der Steuerbericht sieht für Angestellte völlig anders aus – EÜR und
 * Umsatzsteuer gibt es dort nicht. Deshalb zwei Seiten hinter einer Adresse.
 */
function SteuerberichtRoute() {
  const angestellt = useAppStore((s) => s.rechtsform === 'angestellt');
  return angestellt ? <SteuerberichtAngestelltPage /> : <SteuerbrichtPage />;
}

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <Dashboard /> },
      { path: "/invoices", element: <AllInvoices /> },
      { path: "/invoices/:id", element: <InvoiceDetail /> },
      { path: "/write-invoice", element: <WriteInvoice /> },
      { path: "/invoice-designer", element: <InvoiceDesigner /> },
      { path: "/lists", element: <ListsPage /> },
      { path: "/gmail", element: <GmailPage /> },
      { path: "/calendar", element: <CalendarPage /> },
      { path: "/fahrtenbuch", element: <FahrtenbuchPage /> },
      { path: "/customers", element: <CustomersPage /> },
      { path: "/bank-import", element: <BankImportPage /> },
      { path: "/gehalt", element: <GehaltPage /> },
      { path: "/steuerbericht", element: <SteuerberichtRoute /> },
      { path: "/projects", element: <ProjectsPage /> },
      { path: "/projects/:id", element: <ProjectDetailPage /> },
      { path: "/revisionsprotokoll", element: <RevisionsprotokollPage /> },
      { path: "/krankenkasse", element: <KrankenkassePage /> },
      { path: "/pruefung", element: <PruefungPage /> },
      { path: "/scan", element: <MobileScanPage /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "/help", element: <HelpPage /> },
    ],
  },
]);

function App() {
  const [updateState, setUpdateState] = useState<UpdateState>({
    open: false, version: '', phase: 'confirm', progress: 0,
  });
  const [pendingBackupPath, setPendingBackupPath] = useState<string | null>(null);
  // Lässt sich die Datenbank nicht öffnen, zeigte die App bisher einfach leere
  // Listen – als wären alle Daten weg. Jetzt steht da, was los ist.
  const [dbFehler, setDbFehler] = useState<string | null>(null);
  useEffect(() => {
    getDb().catch((e) => setDbFehler(String((e as { message?: string })?.message ?? e)));
  }, []);
  const darkMode = useAppStore((s) => s.darkMode);
  const themeMode = useAppStore((s) => s.themeMode);
  const theme = useAppStore((s) => s.theme);
  const animations = useAppStore((s) => s.animations);
  const akzent = useAppStore((s) => s.akzent);
  const textgroesse = useAppStore((s) => s.textgroesse);


  // Migrate secrets from DB to OS Keychain (one-time)
  useEffect(() => { migrateSecretsToKeychain().catch(console.error); }, []);

  // GoBD-Integritätsprüfung beim Start – leise im Hintergrund
  useEffect(() => {
    verifyAuditIntegrity().then((result) => {
      if (!result.ok) {
        const hashMismatches = result.details.filter(d => d.reason === 'hash_mismatch').length;
        const chainBreaks = result.details.filter(d => d.reason === 'chain_break').length;
        let detail = '';
        if (hashMismatches > 0) detail += `${hashMismatches} Hash-Fehler`;
        if (chainBreaks > 0) detail += `${detail ? ', ' : ''}${chainBreaks} Kettenbrüche`;
        toast.warning(
          `Änderungsprotokoll: ${result.brokenEntries} von ${result.total} Einträgen sind beschädigt (${detail}). Mehr dazu unter Einstellungen → Daten.`,
          { duration: 12000 }
        );
      }
    }).catch(console.error);
  }, []);

  // Fremdwährungsbelege nachträglich in Euro umrechnen.
  // Betrifft Altbestände aus der Migration und Belege, die offline erfasst
  // wurden. Läuft still im Hintergrund – der Nutzer muss nichts tun.
  useEffect(() => {
    const run = async () => {
      const pending = await countPendingConversions();
      if (pending === 0) return;
      const result = await ensureCurrencyConversions();
      if (result.converted > 0) {
        toast.success(
          `${result.converted} Fremdwährungsbeleg${result.converted !== 1 ? 'e' : ''} in Euro umgerechnet`,
          { description: 'EZB-Referenzkurs vom jeweiligen Belegdatum.', duration: 8000 },
        );
        try {
          const all = await getAllInvoices();
          useAppStore.getState().setInvoices(all);
          useAppStore.getState().bumpDataVersion();
        } catch { /* Ansicht aktualisiert sich beim nächsten Laden */ }
      }
      if (result.failed > 0) {
        toast.warning(
          `${result.failed} Beleg${result.failed !== 1 ? 'e' : ''} konnten noch nicht umgerechnet werden`,
          { description: 'Wird beim nächsten Start automatisch erneut versucht.', duration: 8000 },
        );
      }
    };
    const timer = setTimeout(() => { void run().catch(console.error); }, 2500);
    return () => clearTimeout(timer);
  }, []);

  // Check if app was opened with a .rmbackup file (double-click)
  useEffect(() => {
    invoke<string | null>('get_pending_backup_path').then((path) => {
      if (path) setPendingBackupPath(path);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    registerUpdateSetter((patch) => setUpdateState((s) => ({ ...s, ...patch })));
  }, []);

  // dark-Klasse auf <html> setzen + Titelleiste synchronisieren + Theme
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    // Theme-Klassen: alle entfernen, dann aktives setzen
    document.documentElement.classList.remove(...APP_THEMES.filter((t) => t !== 'default'));
    if (theme !== 'default') {
      document.documentElement.classList.add(theme);
      // Liquid Glass ist eine Erweiterung des Apple-Themes und braucht dessen
      // Formensprache – deshalb tragen beide Klassen gleichzeitig.
      if (theme === 'liquid-glass') document.documentElement.classList.add('apple26');
    }
    getCurrentWindow().setTheme(darkMode ? 'dark' : 'light').catch(() => {});
  }, [darkMode, theme]);

  // Dem System folgen, solange „Automatisch" gewählt ist. Der Wechsel kommt
  // dort oft nach Tageszeit – ohne diesen Hörer bliebe die App auf dem Stand
  // des letzten Starts.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => useAppStore.getState().syncSystemTheme(media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [themeMode]);

  // Eigene Akzentfarbe – je nach Farbgebung in der hellen oder dunklen Fassung
  useEffect(() => { wendeAkzentAn(akzent, darkMode); }, [akzent, darkMode]);

  // Textgröße
  useEffect(() => { wendeTextgroesseAn(textgroesse); }, [textgroesse]);

  // Animationen-Klasse synchronisieren
  useEffect(() => {
    document.documentElement.classList.toggle('animations-enabled', animations);
  }, [animations]);

  return (
    <AppErrorBoundary>
      <>
        <RouterProvider router={router} />
        <GeminiConsentProvider />
        <Toaster richColors position="bottom-right" />
        {updateState.open && (
          <UpdateDialog
            version={updateState.version}
            releaseNotes={updateState.releaseNotes}
            phase={updateState.phase}
            progress={updateState.progress}
            mobile={updateState.mobile}
            cached={updateState.cached}
            error={updateState.error}
            onConfirm={() => startDownload()}
            onInstall={() => openInstaller()}
            onCancel={() => setUpdateState((s) => ({ ...s, open: false }))}
          />
        )}
        {dbFehler && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-background p-6">
            <div role="alertdialog" aria-labelledby="dbfehler-titel" className="max-w-lg space-y-3">
              <h2 id="dbfehler-titel" className="text-xl font-semibold">Deine Daten ließen sich nicht öffnen</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Die Datenbank konnte nicht geladen werden. Deine Daten wurden nicht verändert.
                Starte die App neu; hilft das nicht, spiel eine Sicherung ein oder melde den Fehler mit dem Text unten.
              </p>
              <p className="rounded-lg bg-muted px-3 py-2 font-mono text-xs break-words select-text">{dbFehler}</p>
              <Button onClick={() => window.location.reload()}>Erneut versuchen</Button>
            </div>
          </div>
        )}
        {pendingBackupPath && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
            <div className="bg-background border border-border rounded-2xl shadow-2xl p-6 max-w-md w-full space-y-4 mx-4">
              <h2 className="text-lg font-semibold">Sicherung einspielen?</h2>
              <p className="text-sm text-muted-foreground">
                Alle Daten in der App werden durch den Stand aus dieser Datei ersetzt.{' '}
                <span className="font-medium text-destructive">Das lässt sich nicht rückgängig machen.</span>
              </p>
              <p className="text-xs text-muted-foreground break-all font-mono bg-muted px-2 py-1 rounded">{pendingBackupPath}</p>
              <div className="flex gap-3 justify-end">
                <Button variant="outline" size="sm" onClick={() => setPendingBackupPath(null)}>
                  Abbrechen
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={async () => {
                    const path = pendingBackupPath;
                    setPendingBackupPath(null);
                    const result = await importBackup(path);
                    if (result.success) {
                      toast.success('Sicherung eingespielt. Die App lädt neu …');
                      setTimeout(() => window.location.reload(), 1500);
                    } else if (result.error) {
                      toast.error('Die Sicherung ließ sich nicht einspielen: ' + result.error);
                    }
                  }}
                >
                  Einspielen
                </Button>
              </div>
            </div>
          </div>
        )}
      </>
    </AppErrorBoundary>
  );
}


export default App;
