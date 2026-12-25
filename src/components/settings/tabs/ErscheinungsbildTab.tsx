import { Check } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { FormGroup, FormRow, FIELD_SELECT } from '@/components/ui/form-list';
import { Segmented } from '@/components/ui/segmented';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useAppStore } from '@/store';
import type { AppTheme } from '@/store';
import { AKZENTE, TEXTGROESSEN, type Akzent } from '@/lib/akzent';
import { NAV_GROUPS, NAV_ITEMS, navItemsFor } from '@/components/layout/navItems';
import { SettingsRow, SettingsSection } from '@/components/settings/SettingsRow';
import { cn } from '@/lib/utils';

/* Die Liste der Bereiche kommt aus derselben Quelle wie die Navigation
   selbst. Vorher stand hier eine eigene Kopie – ihr fehlten Krankenkasse,
   Gehalt und das Protokoll, und zwei Einträge hießen anders als im Menü. */

type ErscheinungsbildTabProps = Record<string, never>;

/** Seiten, mit denen die App beginnen kann. */
const STARTSEITEN = ['/', '/invoices', '/write-invoice', '/steuerbericht'];

function ThemeButton({ id: _id, label, desc, active, onClick, children }: {
  id: string; label: string; desc: string; active: boolean; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button type="button" onClick={onClick}
      aria-pressed={active}
      className={cn(
        'relative rounded-lg border p-2.5 text-left transition-colors',
        active ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-input',
      )}>
      {active && <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-3 w-3" /></span>}
      {children}
      <p className="text-sm font-medium">{label}</p>
      <p className="text-xs leading-snug text-muted-foreground">{desc}</p>
    </button>
  );
}

export function ErscheinungsbildTab({}: ErscheinungsbildTabProps) {
  const darkMode = useAppStore((s) => s.darkMode);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const animations = useAppStore((s) => s.animations);
  const setAnimations = useAppStore((s) => s.setAnimations);
  const hiddenNavItems = useAppStore((s) => s.hiddenNavItems);
  const toggleNavItem = useAppStore((s) => s.toggleNavItem);
  const showGlossarTooltips = useAppStore((s) => s.showGlossarTooltips);
  const setShowGlossarTooltips = useAppStore((s) => s.setShowGlossarTooltips);
  const isMobile = useIsMobile();
  const themeMode = useAppStore((s) => s.themeMode);
  const setThemeMode = useAppStore((s) => s.setThemeMode);
  const akzent = useAppStore((s) => s.akzent);
  const setAkzent = useAppStore((s) => s.setAkzent);
  const textgroesse = useAppStore((s) => s.textgroesse);
  const setTextgroesse = useAppStore((s) => s.setTextgroesse);
  const startseite = useAppStore((s) => s.startseite);
  const setStartseite = useAppStore((s) => s.setStartseite);
  const privacyMode = useAppStore((s) => s.privacyMode);
  const togglePrivacyMode = useAppStore((s) => s.togglePrivacyMode);
  const rechtsform = useAppStore((s) => s.rechtsform);

  const bereiche = navItemsFor(rechtsform, NAV_ITEMS).filter((i) => (isMobile ? !i.desktopOnly : !i.mobileOnly));
  const startwahl = bereiche.filter((i) => STARTSEITEN.includes(i.to) && !hiddenNavItems.includes(i.to));

  /* Farbkreise: „Standard" lässt dem Design seine eigene Farbe. */
  const akzentwahl = (
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Akzentfarbe">
      <button
        type="button"
        role="radio"
        aria-checked={akzent === 'standard'}
        onClick={() => setAkzent('standard')}
        className={cn(
          'h-8 rounded-full border px-3 text-[13px] transition-colors',
          akzent === 'standard' ? 'border-primary font-medium text-primary' : 'border-border text-muted-foreground hover:border-input',
        )}
      >
        Standard
      </button>
      {AKZENTE.map((a) => {
        const farbe = darkMode ? a.dunkel : a.hell;
        const aktiv = akzent === a.id;
        return (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={aktiv}
            aria-label={a.name}
            title={a.name}
            onClick={() => setAkzent(a.id as Akzent)}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-full transition-shadow',
              aktiv && 'ring-2 ring-offset-2 ring-offset-card',
            )}
            style={{ background: farbe.flaeche, color: farbe.schrift, ['--tw-ring-color' as string]: farbe.flaeche }}
          >
            {aktiv && <Check className="h-4 w-4" />}
          </button>
        );
      })}
    </div>
  );

  const groessenwahl = (
    <Segmented
      value={textgroesse}
      onChange={setTextgroesse}
      options={TEXTGROESSEN.map((t) => ({ value: t.id, label: t.name }))}
    />
  );

  const startseitenwahl = (
    <Select value={startwahl.some((i) => i.to === startseite) ? startseite : '/'} onValueChange={setStartseite}>
      <SelectTrigger className={isMobile ? FIELD_SELECT : 'w-48'} aria-label="Startseite"><SelectValue /></SelectTrigger>
      <SelectContent>
        {startwahl.map((i) => <SelectItem key={i.to} value={i.to}>{i.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  /* Drei Möglichkeiten, also ein Schalter mit drei Feldern statt eines
     An/Aus-Schalters: „Automatisch" folgt dem System, das seinerseits oft
     nach Tageszeit wechselt. */
  const modeSwitch = (
    <Segmented
      value={themeMode}
      onChange={(mode) => {
        setThemeMode(mode);
        document.documentElement.classList.toggle('dark', useAppStore.getState().darkMode);
      }}
      options={[
        { value: 'light' as const, label: 'Hell' },
        { value: 'dark' as const, label: 'Dunkel' },
        { value: 'auto' as const, label: 'System' },
      ]}
    />
  );

  /* Der Themenwaehler ist auf beiden Geraeten derselbe – am Rechner in
     der Karte, auf dem Handy unter einer Abschnittsueberschrift. */
  const themeGrid = (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <ThemeButton id="default" label="Klevr" desc="Eine ruhige Fläche, Karten ohne Rahmen" active={theme === 'default'} onClick={() => setTheme('default' as AppTheme)}>
            <div className="mb-2 h-16 rounded-lg overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 flex flex-col gap-1 p-2">
              <div className="h-2 w-3/4 rounded bg-zinc-900 dark:bg-zinc-100 opacity-80" />
              <div className="h-2 w-1/2 rounded bg-zinc-300 dark:bg-zinc-600" />
              <div className="mt-1 h-6 w-full rounded-md bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700" />
            </div>
          </ThemeButton>

          <ThemeButton id="apple26" label="Apple" desc="Große Titel, schwebende Leiste" active={theme === 'apple26'} onClick={() => setTheme('apple26' as AppTheme)}>
            <div className="mb-2 h-16 rounded-lg overflow-hidden relative flex flex-col gap-1 p-2" style={{ background: darkMode ? '#000000' : '#F2F2F7', border: darkMode ? '1px solid rgba(84,84,88,0.6)' : '1px solid rgba(60,60,67,0.2)' }}>
              <div className="h-2 w-2/3 rounded-full" style={{ background: darkMode ? '#FFFFFF' : '#000000', opacity: 0.85 }} />
              <div className="h-4 w-full rounded-lg" style={{ background: darkMode ? '#1C1C1E' : '#FFFFFF', boxShadow: darkMode ? 'none' : '0 1px 2px rgba(0,0,0,0.06)' }} />
              <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-full px-1.5 py-1" style={{ background: darkMode ? 'rgba(30,30,32,0.8)' : 'rgba(255,255,255,0.8)', border: darkMode ? '0.5px solid rgba(255,255,255,0.12)' : '0.5px solid rgba(255,255,255,0.7)', boxShadow: '0 4px 12px rgba(0,0,0,0.18)' }}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: darkMode ? '#0A84FF' : '#007AFF' }} />
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: darkMode ? 'rgba(235,235,245,0.4)' : 'rgba(60,60,67,0.35)' }} />
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: darkMode ? 'rgba(235,235,245,0.4)' : 'rgba(60,60,67,0.35)' }} />
              </div>
            </div>
          </ThemeButton>

          <ThemeButton id="oneui" label="One UI" desc="Samsung: Titel tief, weiche Kacheln" active={theme === 'oneui'} onClick={() => setTheme('oneui' as AppTheme)}>
            <div className="mb-2 h-16 rounded-lg overflow-hidden relative flex flex-col justify-end gap-1 p-2" style={{ background: darkMode ? '#010102' : '#F1F1F3', border: darkMode ? '1px solid #3A3A3D' : '1px solid #E4E4E7' }}>
              {/* One UI: großer Titel sitzt tief, Inhalt darunter in weichen Kacheln */}
              <div className="h-2.5 w-1/2 rounded-full" style={{ background: darkMode ? '#FFFFFF' : '#000000', opacity: 0.9 }} />
              <div className="h-5 w-full rounded-[10px]" style={{ background: darkMode ? '#17171A' : '#FCFCFF' }} />
              <div className="absolute right-2 top-2 h-3 w-6 rounded-full" style={{ background: darkMode ? '#598FFF' : '#387AFF' }} />
            </div>
          </ThemeButton>

          <ThemeButton id="liquid-glass" label="Liquid Glass" desc="Apple mit durchscheinenden Flächen" active={theme === 'liquid-glass'} onClick={() => setTheme('liquid-glass' as AppTheme)}>
            <div className="mb-2 h-16 rounded-lg overflow-hidden relative flex flex-col gap-1 p-2" style={{ background: darkMode ? 'linear-gradient(135deg, oklch(0.18 0.04 265) 0%, oklch(0.14 0.03 200) 100%)' : 'linear-gradient(135deg, oklch(0.88 0.06 265) 0%, oklch(0.92 0.04 200) 100%)' }}>
              <div className="absolute inset-0 opacity-30" style={{ background: 'radial-gradient(circle at 30% 30%, oklch(0.75 0.18 265 / 40%), transparent 60%)' }} />
              <div className="relative h-2 w-3/4 rounded-full" style={{ background: darkMode ? 'oklch(0.95 0 0 / 80%)' : 'oklch(0.15 0 0 / 70%)' }} />
              <div className="relative mt-1 h-6 w-full rounded-xl" style={{ background: darkMode ? 'oklch(1 0 0 / 8%)' : 'oklch(1 0 0 / 55%)', backdropFilter: 'blur(8px)', border: darkMode ? '1px solid oklch(1 0 0 / 12%)' : '1px solid oklch(1 0 0 / 40%)' }} />
            </div>
          </ThemeButton>

          <ThemeButton id="windows11" label="Windows 11" desc="Fluent: feine Kanten, Akzentbalken" active={theme === 'windows11'} onClick={() => setTheme('windows11' as AppTheme)}>
            <div className="mb-2 h-16 rounded-lg overflow-hidden flex gap-1 p-2" style={{ background: darkMode ? '#202020' : '#F3F3F3', border: darkMode ? '1px solid rgba(255,255,255,0.08)' : '1px solid #E5E5E5' }}>
              {/* Fluent: linke Navigationsspalte mit senkrechtem Auswahlbalken */}
              <div className="flex w-1/4 flex-col gap-1 pt-0.5">
                <div className="flex items-center gap-0.5">
                  <span className="h-2 w-[2px] rounded-full" style={{ background: darkMode ? '#60CDFF' : '#0067C0' }} />
                  <span className="h-1.5 flex-1 rounded" style={{ background: darkMode ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.55)' }} />
                </div>
                <span className="ml-1 h-1.5 w-full rounded" style={{ background: darkMode ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.2)' }} />
              </div>
              <div className="flex flex-1 flex-col gap-1">
                <div className="h-2 w-3/4 rounded" style={{ background: darkMode ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.7)' }} />
                <div className="mt-auto h-5 w-full rounded-[7px]" style={{ background: darkMode ? '#2B2B2B' : '#FFFFFF', border: darkMode ? '1px solid rgba(255,255,255,0.07)' : '1px solid rgba(0,0,0,0.06)' }} />
              </div>
            </div>
          </ThemeButton>
        </div>
  );

  // ── Handy: Gruppenlisten, so wie Telefone ihre Einstellungen zeigen ──
  if (isMobile) {
    return (
      <div className="space-y-8">
        <section className="space-y-2">
          <h2 data-list-title className="px-4 text-[13px] font-medium text-muted-foreground">Farbgebung</h2>
          {modeSwitch}
          <p className="px-4 text-[13px] leading-snug text-muted-foreground">
            „System" folgt dem Telefon – auch wenn es abends von selbst auf dunkel wechselt.
          </p>
        </section>

        <section className="space-y-2">
          <h2 data-list-title className="px-4 text-[13px] font-medium text-muted-foreground">Akzentfarbe</h2>
          <div data-list-group className="rounded-xl bg-card px-4 py-3">{akzentwahl}</div>
        </section>

        <section className="space-y-2">
          <h2 data-list-title className="px-4 text-[13px] font-medium text-muted-foreground">Design</h2>
          {themeGrid}
        </section>

        <section className="space-y-2">
          <h2 data-list-title className="px-4 text-[13px] font-medium text-muted-foreground">Textgröße</h2>
          {groessenwahl}
        </section>

        <FormGroup title="Darstellung">
          <FormRow label="Bewegung">
            <Switch checked={animations} onCheckedChange={setAnimations} aria-label="Bewegung" />
          </FormRow>
          <FormRow label="Beträge ausblenden">
            <Switch checked={privacyMode} onCheckedChange={togglePrivacyMode} aria-label="Beträge ausblenden" />
          </FormRow>
          <FormRow label="Begriffe erklären">
            <Switch checked={showGlossarTooltips} onCheckedChange={setShowGlossarTooltips} aria-label="Begriffe erklären" />
          </FormRow>
        </FormGroup>

        <FormGroup title="Start">
          <FormRow label="Beginnen mit">{startseitenwahl}</FormRow>
        </FormGroup>

        {NAV_GROUPS.map((gruppe) => {
          const eintraege = bereiche.filter((i) => i.group === gruppe);
          if (eintraege.length === 0) return null;
          return (
            <FormGroup
              key={gruppe}
              title={gruppe === 'Belege' ? 'Bereiche anzeigen' : gruppe}
              footer={gruppe === 'System' ? 'Ausgeblendete Bereiche verschwinden aus dem Menü. Die Daten darin bleiben erhalten.' : undefined}
            >
              {eintraege.map(({ to, label }) => (
                <FormRow key={to} label={label}>
                  <Switch
                    checked={!hiddenNavItems.includes(to)}
                    disabled={to === '/settings'}
                    onCheckedChange={() => toggleNavItem(to)}
                    aria-label={`${label} anzeigen`}
                  />
                </FormRow>
              ))}
            </FormGroup>
          );
        })}
      </div>
    );
  }

  return (
    <>
      <SettingsSection title="Farbe" data-tutorial="settings-appearance">
        <SettingsRow label="Farbgebung" hint="„System“ folgt dem Betriebssystem – auch wenn es abends von selbst auf dunkel wechselt.">
          <div className="w-64">{modeSwitch}</div>
        </SettingsRow>
        <SettingsRow label="Akzentfarbe" hint="Für Knöpfe, Auswahl und Links. „Standard“ nimmt die Farbe des gewählten Designs.">
          {akzentwahl}
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Design" description="Formensprache der ganzen App – unabhängig von hell und dunkel.">
        <div className="p-4">{themeGrid}</div>
      </SettingsSection>

      <SettingsSection title="Darstellung">
        <SettingsRow label="Textgröße" hint="Vergrößert oder verkleinert Schrift und Abstände gemeinsam.">
          <div className="w-64">{groessenwahl}</div>
        </SettingsRow>
        <SettingsRow label="Bewegung" hint="Sanftes Ein- und Ausblenden. Aus, wenn dich das stört oder das Gerät langsam ist.">
          <Switch checked={animations} onCheckedChange={setAnimations} aria-label="Bewegung" />
        </SettingsRow>
        <SettingsRow label="Beträge ausblenden" hint="Zeigt Punkte statt Zahlen – etwa, wenn jemand mit auf den Bildschirm schaut.">
          <Switch checked={privacyMode} onCheckedChange={togglePrivacyMode} aria-label="Beträge ausblenden" />
        </SettingsRow>
        <SettingsRow label="Begriffe erklären" hint="Kleines ⓘ neben Fachbegriffen wie AfA oder GWG.">
          <Switch checked={showGlossarTooltips} onCheckedChange={setShowGlossarTooltips} aria-label="Begriffe erklären" />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Navigation" description="Blende aus, was du nicht brauchst. Die Daten darin bleiben erhalten.">
        <SettingsRow label="Beginnen mit" hint="Diese Seite öffnet sich beim Start der App.">
          {startseitenwahl}
        </SettingsRow>
        {NAV_GROUPS.map((gruppe) => {
          const eintraege = bereiche.filter((i) => i.group === gruppe);
          if (eintraege.length === 0) return null;
          return (
            <div key={gruppe} className="px-4 py-3">
              <p className="mb-2 text-[13px] text-muted-foreground">{gruppe}</p>
              <div className="grid grid-cols-2 gap-x-8 gap-y-2.5">
                {eintraege.map(({ to, label, icon: Icon }) => (
                  <label key={to} className="flex items-center gap-2.5 text-sm">
                    <Icon className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {/* Die Einstellungen selbst lassen sich nicht ausblenden –
                        man käme sonst nicht mehr hierher zurück. */}
                    <Switch
                      checked={!hiddenNavItems.includes(to)}
                      disabled={to === '/settings'}
                      onCheckedChange={() => toggleNavItem(to)}
                      aria-label={`${label} anzeigen`}
                    />
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </SettingsSection>
    </>
  );
}
