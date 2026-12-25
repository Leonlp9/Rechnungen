import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getSetting, setSetting } from '@/lib/db';
import { getGeminiApiKey, saveGeminiApiKey } from '@/lib/gemini';
import type { AuditLogEntry } from '@/lib/db';
import { toast } from 'sonner';
import { useAppStore } from '@/store';
import { useTutorialStore } from '@/store/tutorialStore';
import { TUTORIAL_STEPS } from '@/tutorial/tutorialSteps';
import { User, Bot, Palette, DatabaseBackup, Info, Bug, Cloud, ChevronRight, FileText } from 'lucide-react';
import { RechnungenTab } from '@/components/settings/tabs/RechnungenTab';
import { getVersion } from '@tauri-apps/api/app';
import { BackupProgressOverlay } from '@/components/BackupProgressOverlay';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/useIsMobile';
import { PageHeader } from '@/components/layout/PageHeader';
import { ListGroup, ListRow, type ListTint } from '@/components/ui/list-group';
import type { UpdatePhase } from '@/components/UpdateDialog';

import { ProfilTab } from '@/components/settings/tabs/ProfilTab';
import { PROFILE_FIELDS } from '@/components/settings/tabs/ProfilTab';
import { KiTab } from '@/components/settings/tabs/KiTab';
import { ErscheinungsbildTab } from '@/components/settings/tabs/ErscheinungsbildTab';
import { BRANCHEN_LABELS } from '@/components/settings/tabs/ProfilTab';
import { DatenTab } from '@/components/settings/tabs/DatenTab';
import { SyncTab } from '@/components/settings/tabs/SyncTab';
import { UeberTab } from '@/components/settings/tabs/UeberTab';
import { DevTab } from '@/components/settings/tabs/DevTab';

// Type alias exported for DevTab (PerformanceMark is a global Web API type)
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export type { };

type TabId = 'profil' | 'rechnungen' | 'ki' | 'erscheinungsbild' | 'daten' | 'sync' | 'ueber' | 'dev';

interface SettingsTab {
  id: TabId;
  label: string;
  icon: React.ElementType;
  devOnly?: boolean;
  tint: ListTint;
  hint?: string;
}

const TABS: SettingsTab[] = [
  { id: 'profil', label: 'Profil und Steuer', icon: User, tint: 'gray', hint: 'Anschrift, Steuernummer, Bank' },
  { id: 'rechnungen', label: 'Rechnungen', icon: FileText, tint: 'orange', hint: 'Zahlungsziel, Nummern, Vorlagen' },
  { id: 'erscheinungsbild', label: 'Darstellung', icon: Palette, tint: 'blue', hint: 'Farben, Design, Navigation' },
  { id: 'ki', label: 'KI-Assistent', icon: Bot, tint: 'purple', hint: 'Schlüssel und Anweisungen' },
  { id: 'daten', label: 'Daten und Sicherung', icon: DatabaseBackup, tint: 'green', hint: 'Sichern, wiederherstellen, Protokoll' },
  { id: 'sync', label: 'Abgleich', icon: Cloud, tint: 'teal', hint: 'Mehrere Geräte auf demselben Stand' },
  { id: 'ueber', label: 'Über Klevr', icon: Info, tint: 'indigo', hint: 'Version und Updates' },
  { id: 'dev', label: 'Entwicklung', icon: Bug, devOnly: true, tint: 'yellow' },
];

/**
 * Aufteilung der Liste auf dem Handy. Telefone stellen ihre Einstellungen
 * nicht als eine lange Kolonne dar, sondern als mehrere kurze Gruppen mit
 * Luft dazwischen – so findet das Auge Halt. `profil` fehlt hier bewusst:
 * Der Eintrag steht als Profilzeile darüber.
 */
const MOBILE_GROUPS: TabId[][] = [
  ['rechnungen'],
  ['erscheinungsbild', 'ki'],
  ['daten', 'sync'],
  ['ueber', 'dev'],
];

const TAB_IDS = TABS.map((t) => t.id);

export default function SettingsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // Deep-Link: /settings?tab=sync – u. a. vom Sync-Indikator genutzt
  const paramTab = searchParams.get('tab') as TabId | null;
  const isMobile = useIsMobile();
  const [activeTab, setActiveTabState] = useState<TabId>(
    paramTab && TAB_IDS.includes(paramTab) ? paramTab : 'profil',
  );

  // Ob auf dem Handy eine Unterseite offen ist, steht in der Adresse und
  // nicht in einem eigenen Zustand: Nur so bringt die Zurück-Geste des
  // Systems (oder die Maustaste) einen wieder zur Liste, statt gleich die
  // ganze Seite zu verlassen.
  const mobileOpen = paramTab != null && TAB_IDS.includes(paramTab);
  /** Merkt, ob der Eintrag im Verlauf von uns stammt – sonst kein Zurück. */
  const pushedTab = useRef(false);

  const setActiveTab = (id: TabId, push = false) => {
    setActiveTabState(id);
    if (push) pushedTab.current = true;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', id);
      return next;
    }, { replace: !push });
  };

  /** Zurück zur Liste – über den Verlauf, wenn wir ihn selbst erweitert haben. */
  const closeTab = () => {
    if (pushedTab.current) {
      pushedTab.current = false;
      navigate(-1);
      return;
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('tab');
      return next;
    }, { replace: true });
  };

  useEffect(() => {
    if (paramTab && TAB_IDS.includes(paramTab) && paramTab !== activeTab) setActiveTabState(paramTab);
  }, [paramTab]); // eslint-disable-line react-hooks/exhaustive-deps

  const contentRef = useRef<HTMLDivElement>(null);

  // Profil
  const [profile, setProfile] = useState<Record<string, string>>({});
  const [profileSaving, setProfileSaving] = useState(false);

  // KI
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [aiInstructions, setAiInstructions] = useState('');
  const [aiInstructionsSaving, setAiInstructionsSaving] = useState(false);
  const showAiChat = useAppStore((s) => s.showAiChat);
  const setShowAiChat = useAppStore((s) => s.setShowAiChat);

  // Erscheinungsbild

  // Über
  const [version, setVersion] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  // Daten
  const [exportingBackup, setExportingBackup] = useState(false);
  const [importingBackup, setImportingBackup] = useState(false);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);

  // Dev state
  const [storeSnapshot, setStoreSnapshot] = useState<string | null>(null);
  const [lsKeys, setLsKeys] = useState<string[]>([]);
  const [lsViewKey, setLsViewKey] = useState<string | null>(null);
  const [lsViewVal, setLsViewVal] = useState<string | null>(null);
  const [pendingThrow, setPendingThrow] = useState<Error | null>(null);
  if (pendingThrow) throw pendingThrow;
  const [dbStatsLoading, setDbStatsLoading] = useState(false);
  const [envInfo, setEnvInfo] = useState<Record<string, string> | null>(null);
  const [perfMarks, setPerfMarks] = useState<PerformanceMark[]>([]);
  const [dbStats, setDbStats] = useState<Record<string, number> | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPhase, setPreviewPhase] = useState<UpdatePhase>('confirm');
  const [previewProgress, setPreviewProgress] = useState(0);
  const progressRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Dev: animate download progress
  useEffect(() => {
    if (previewPhase === 'downloading') {
      if (progressRef.current) clearInterval(progressRef.current);
      progressRef.current = setInterval(() => {
        setPreviewProgress((p) => {
          if (p >= 100) { clearInterval(progressRef.current!); return 100; }
          return p + 2;
        });
      }, 80);
    }
    return () => { if (progressRef.current) clearInterval(progressRef.current); };
  }, [previewPhase]);

  useEffect(() => {
    if (previewPhase === 'downloading' && previewProgress >= 100) {
      const t = setTimeout(() => setPreviewPhase('done'), 400);
      return () => clearTimeout(t);
    }
  }, [previewPhase, previewProgress]);

  useEffect(() => {
    getVersion().then(setVersion).catch(() => setVersion('0.1.0'));
    getGeminiApiKey().then((v) => { if (v) setApiKey(v); }).catch(console.error);
    getSetting('profile_ai_instructions').then((v) => { if (v) setAiInstructions(v); }).catch(console.error);
    Promise.all(
      PROFILE_FIELDS.map(async (f) => {
        const v = await getSetting(f.key);
        return [f.key, v ?? ''] as const;
      })
    ).then((entries) => setProfile(Object.fromEntries(entries))).catch(console.error);
  }, []);

  const saveProfile = async () => {
    setProfileSaving(true);
    try {
      await Promise.all(PROFILE_FIELDS.map((f) => setSetting(f.key, profile[f.key] ?? '')));
      toast.success('Profildaten gespeichert!');
    } catch (e) { toast.error('Fehler: ' + String(e)); } finally { setProfileSaving(false); }
  };

  const saveApiKey = async () => {
    try { await saveGeminiApiKey(apiKey); toast.success('API-Key gespeichert!'); }
    catch (e) { toast.error('Fehler: ' + String(e)); }
  };

  const saveAiInstructions = async () => {
    setAiInstructionsSaving(true);
    try { await setSetting('profile_ai_instructions', aiInstructions); toast.success('KI-Anweisungen gespeichert!'); }
    catch (e) { toast.error('Fehler: ' + String(e)); } finally { setAiInstructionsSaving(false); }
  };

  const rechtsform = useAppStore((s) => s.rechtsform);
  const branchenprofil = useAppStore((s) => s.branchenprofil);

  const visibleTabs = TABS.filter((t) => !t.devOnly || import.meta.env.DEV);

  /* Die Profilzeile zeigt, was schon hinterlegt ist – und sagt sonst, was
     dort hingehört. Die Initialen stehen im runden Feld, wie es beide
     Systeme in ihren Einstellungen machen. */
  const profileName = profile.profile_name?.trim() || 'Profil & Steuer';
  const profileSubtitle = profile.profile_name?.trim()
    ? [
        profile.profile_city?.trim(),
        rechtsform === 'freiberufler' ? 'Freiberufler' : 'Gewerbetreibend',
        BRANCHEN_LABELS[branchenprofil],
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Firmendaten, Steuerregelung und Bankverbindung';
  const profileInitials = (profile.profile_name?.trim() || 'Klevr')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const tutorialActive = useTutorialStore((s) => s.isActive);
  const tutorialStep = useTutorialStore((s) => s.currentStep);
  useEffect(() => {
    if (!tutorialActive) return;
    const step = TUTORIAL_STEPS[tutorialStep];
    if (step?.route === '/settings' && step.settingsTab) {
      setActiveTab(step.settingsTab as TabId);
    }
  }, [tutorialActive, tutorialStep]);

  // Der Inhalt des gewählten Bereichs – identisch für Desktop-Spalte und
  // Handy-Detailansicht.
  const tabContent = (
    <>
          {activeTab === 'profil' && (
        <ProfilTab profile={profile} setProfile={setProfile} profileSaving={profileSaving} saveProfile={saveProfile} />
      )}

      {activeTab === 'rechnungen' && <RechnungenTab />}

      {activeTab === 'ki' && (
        <KiTab
          apiKey={apiKey} setApiKey={setApiKey}
          showKey={showKey} setShowKey={setShowKey}
          saveApiKey={saveApiKey}
          aiInstructions={aiInstructions} setAiInstructions={setAiInstructions}
          aiInstructionsSaving={aiInstructionsSaving} saveAiInstructions={saveAiInstructions}
          showAiChat={showAiChat} setShowAiChat={setShowAiChat}
        />
      )}

      {activeTab === 'erscheinungsbild' && (
        <ErscheinungsbildTab />
      )}

      {activeTab === 'daten' && (
        <DatenTab
          exportingBackup={exportingBackup} setExportingBackup={setExportingBackup}
          importingBackup={importingBackup} setImportingBackup={setImportingBackup}
          auditLog={auditLog} setAuditLog={setAuditLog}
          auditOpen={auditOpen} setAuditOpen={setAuditOpen}
          auditLoading={auditLoading} setAuditLoading={setAuditLoading}
        />
      )}

      {activeTab === 'sync' && <SyncTab />}

      {activeTab === 'ueber' && (
        <UeberTab
          version={version}
          checkingUpdate={checkingUpdate} setCheckingUpdate={setCheckingUpdate}
          clearingCache={clearingCache} setClearingCache={setClearingCache}
        />
      )}

      {activeTab === 'dev' && import.meta.env.DEV && (
        <DevTab
          version={version}
          activeTab={activeTab}
          storeSnapshot={storeSnapshot} setStoreSnapshot={setStoreSnapshot}
          lsKeys={lsKeys} setLsKeys={setLsKeys}
          lsViewKey={lsViewKey} setLsViewKey={setLsViewKey}
          lsViewVal={lsViewVal} setLsViewVal={setLsViewVal}
          dbStats={dbStats} setDbStats={setDbStats}
          dbStatsLoading={dbStatsLoading} setDbStatsLoading={setDbStatsLoading}
          envInfo={envInfo} setEnvInfo={setEnvInfo}
          perfMarks={perfMarks} setPerfMarks={setPerfMarks}
          setPendingThrow={setPendingThrow}
          previewOpen={previewOpen} setPreviewOpen={setPreviewOpen}
          previewPhase={previewPhase} setPreviewPhase={setPreviewPhase}
          previewProgress={previewProgress} setPreviewProgress={setPreviewProgress}
        />
      )}

    </>
  );

  // Auf dem Handy ist die Einstellungsseite eine Gruppenliste zum Reintippen –
  // die waagerechte Chip-Leiste war auf kleinen Displays unübersichtlich.
  if (isMobile) {
    if (!mobileOpen) {
      // Oben bewusst ohne Innenabstand: Die Kopfleiste klebt im Scrollbereich,
      // und ein Innenabstand hält sie darunter fest – in dem Streifen darüber
      // liefe der Inhalt ungehindert vorbei. Die Luft über dem Titel bringt
      // die Überschrift selbst mit (siehe App.css).
      return (
        <div className="h-full overflow-y-auto px-4 pb-8" style={{ paddingBottom: 'var(--app-main-pb, 2rem)' }}>
          {/* Dieselbe Überschrift wie auf jeder anderen Seite – damit sitzt
              der Titel dort, wo das Theme ihn erwartet (One UI: mittig). */}
          {/* Einzige Seite, die mit großem Titel startet: Hier ist er die
              Überschrift des ganzen Bereichs, nicht nur einer Unterseite. */}
          <PageHeader title="Einstellungen" startExpanded className="mb-4" />
          <div className="space-y-8">
            {/* Ganz oben steht, wem die App gehört – so beginnen die
                Einstellungen auf beiden Systemen. Die Zeile ist höher als
                die übrigen und trägt statt eines Symbols ein rundes Feld
                mit den Anfangsbuchstaben. */}
            <ListGroup>
              <button
                data-list-row
                data-profile-row
                type="button"
                onClick={() => setActiveTab('profil', true)}
                className="flex w-full items-center gap-4 px-4 py-3 text-left transition-colors active:bg-accent"
              >
                <span
                  data-profile-avatar
                  className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-primary/15 text-[19px] font-semibold text-primary"
                >
                  {profileInitials}
                </span>
                <span className="min-w-0 flex-1">
                  <span data-profile-name className="block truncate text-[19px] font-semibold">
                    {profileName}
                  </span>
                  <span data-profile-hint className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                    {profileSubtitle}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50" />
              </button>
            </ListGroup>

            {MOBILE_GROUPS.map((group, index) => {
              const rows = group
                .map((id) => visibleTabs.find((t) => t.id === id))
                .filter((t): t is SettingsTab => t != null);
              if (rows.length === 0) return null;
              return (
                <ListGroup key={index}>
                  {rows.map((tab) => (
                    <ListRow
                      key={tab.id}
                      tint={tab.tint}
                      icon={<tab.icon />}
                      label={tab.label}
                      hint={tab.hint}
                      onClick={() => setActiveTab(tab.id, true)}
                    />
                  ))}
                </ListGroup>
              );
            })}
          </div>
        </div>
      );
    }

    const openTab = TABS.find((t) => t.id === activeTab);
    return (
      <div className="flex h-full flex-col overflow-hidden">
        {/* Dieselbe Kopfzeile wie überall sonst – die Unterseite gibt nur
            ihren eigenen Weg zurück mit, weil hier kein Verlaufseintrag
            existiert, zu dem man springen könnte. */}
        <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <div className="space-y-6" style={{ paddingBottom: 'var(--app-main-pb, 2rem)' }}>
            <PageHeader
              title={openTab?.label ?? 'Einstellungen'}
              back={{ label: 'Einstellungen', onClick: closeTab }}
            />
            {tabContent}
          </div>
        </div>
        <BackupProgressOverlay open={exportingBackup} />
      </div>
    );
  }

  return (
    <div className="flex h-full overflow-hidden">
      {/* Bereiche der Einstellungen als eigene Spalte, Inhalt daneben. */}
      <nav data-settings-nav aria-label="Einstellungen" className="w-56 shrink-0 space-y-0.5 overflow-y-auto border-r border-border px-3 py-6">
        <h1 className="mb-4 px-2.5 text-xl font-semibold">Einstellungen</h1>
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => { setActiveTab(tab.id); contentRef.current?.scrollTo({ top: 0 }); }}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13.5px] whitespace-nowrap transition-colors',
                isActive ? 'bg-accent font-medium text-accent-foreground' : 'text-foreground/75 hover:bg-accent/70 hover:text-foreground',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <div ref={contentRef} className="min-w-0 flex-1 overflow-y-auto">
        <div className="max-w-3xl space-y-8 px-8 pt-6 pb-12">
          <h2 className="text-xl font-semibold">{TABS.find((t) => t.id === activeTab)?.label}</h2>
          {tabContent}
        </div>
      </div>

      <BackupProgressOverlay open={exportingBackup} />
    </div>
  );
}

