import React, { useState, useMemo } from 'react';
import type { Invoice } from '@/types';
import { useNavigate } from 'react-router-dom';
import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import { Segmented } from '@/components/ui/segmented';
import { DefList, DefRow } from '@/components/ui/page';
import { Baustein, MONATE, useGeld } from './bausteine';

type Zeitraum = 'monat' | 'jahr' | 'gesamt';

const ZEITRAEUME: { value: Zeitraum; label: string }[] = [
  { value: 'monat', label: 'Monat' }, { value: 'jahr', label: 'Jahr' }, { value: 'gesamt', label: 'Alle Jahre' },
];

const STORAGE_KEY = 'partner_card_settings';

function loadSettings(): { partner: string; zeitraum: Zeitraum } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return { partner: '', zeitraum: 'jahr' };
}

function saveSettings(s: { partner: string; zeitraum: Zeitraum }) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

interface PartnerCardProps {
  loading?: boolean;
  invoices: Invoice[];
  selectedYear: number;
  selectedMonth: number;
  editMode?: boolean;
  settingsOpen?: boolean;
  onSettingsClose?: () => void;
}

export const PartnerCard: React.FC<PartnerCardProps> = ({
  loading,
  invoices,
  selectedYear,
  selectedMonth,
  editMode,
  settingsOpen,
  onSettingsClose,
}) => {
  const [settings, setSettings] = useState(loadSettings);
  const [search, setSearch] = useState('');
  const geld = useGeld();
  const navigate = useNavigate();

  // Collect unique partners from all invoices
  const allPartners = useMemo(() => {
    const set = new Set(invoices.map((i) => i.partner).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'de'));
  }, [invoices]);

  const filteredPartners = useMemo(() => {
    const q = search.toLowerCase();
    return allPartners.filter((p) => p.toLowerCase().includes(q));
  }, [allPartners, search]);

  const updateSettings = (patch: Partial<typeof settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  };

  // Filter invoices for the chosen partner & zeitraum
  const relevantInvoices = useMemo(() => {
    const partner = settings.partner;
    if (!partner) return [];
    let filtered = invoices.filter((i) => i.partner === partner);
    if (settings.zeitraum === 'monat') {
      filtered = filtered.filter((i) => i.year === selectedYear && i.month === selectedMonth);
    } else if (settings.zeitraum === 'jahr') {
      filtered = filtered.filter((i) => i.year === selectedYear);
    }
    return filtered;
  }, [invoices, settings.partner, settings.zeitraum, selectedYear, selectedMonth]);

  const einnahmen = relevantInvoices.filter((i) => i.type === 'einnahme').reduce((s, i) => s + i.brutto, 0);
  const ausgaben = relevantInvoices.filter((i) => i.type === 'ausgabe').reduce((s, i) => s + i.brutto, 0);
  const anzahl = relevantInvoices.length;
  const wann = settings.zeitraum === 'monat' ? `${MONATE[selectedMonth - 1]} ${selectedYear}` : settings.zeitraum === 'jahr' ? String(selectedYear) : 'alle Jahre';
  const beides = einnahmen > 0 && ausgaben > 0;

  return (
    <Baustein
      titel={settings.partner || 'Ein Partner'}
      laden={loading}
      leer={!settings.partner && 'Wähle oben über das Zahnrad einen Kunden oder Anbieter aus.'}
      aktion={
        <DropdownMenu
          open={editMode && settingsOpen !== undefined ? settingsOpen : undefined}
          onOpenChange={(open) => { if (!open) { onSettingsClose?.(); setSearch(''); } }}
        >
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Partner wählen"
              className={cn('pointer-events-auto shrink-0 text-muted-foreground', editMode ? 'invisible w-0 p-0 overflow-hidden' : '')}
            >
              <Settings className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel>Zeitraum und Partner</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="px-2 pb-1">
              <Segmented value={settings.zeitraum} onChange={(z) => updateSettings({ zeitraum: z })} options={ZEITRAEUME} />
            </div>
            <DropdownMenuSeparator />
            <div className="px-2 pt-1 pb-1">
              <Input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Partner suchen"
                className="mb-1"
              />
            </div>
            <div className="max-h-40 overflow-y-auto">
              {filteredPartners.length === 0 ? (
                <p className="px-3 py-2 text-sm text-muted-foreground">Keine Partner gefunden.</p>
              ) : (
                filteredPartners.map((p) => (
                  <DropdownMenuItem
                    key={p}
                    onClick={() => { updateSettings({ partner: p }); setSearch(''); }}
                    className={cn(settings.partner === p && 'font-semibold')}
                  >
                    {p}
                  </DropdownMenuItem>
                ))
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      <DefList className="flex-1">
        {(einnahmen > 0 || !ausgaben) && <DefRow label="Einnahmen" value={geld(einnahmen)} />}
        {ausgaben > 0 && <DefRow label="Ausgaben" value={geld(ausgaben)} />}
        {beides && <DefRow strong label="Übrig" value={geld(einnahmen - ausgaben)} />}
        <DefRow
          label="Belege" hint={wann} value={anzahl}
          onClick={() => navigate(`/invoices?${new URLSearchParams({ q: settings.partner, fyear: settings.zeitraum === 'gesamt' ? 'all' : String(selectedYear), ...(settings.zeitraum === 'monat' ? { fmonth: String(selectedMonth) } : {}) })}`)}
        />
      </DefList>
    </Baustein>
  );
};
