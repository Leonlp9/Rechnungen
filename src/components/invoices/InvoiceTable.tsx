import { useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useChatStore } from '@/store/chatStore';
import { customers } from '@/lib/db';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem,
} from '@/components/ui/dropdown-menu';
import { Checkbox } from '@/components/ui/checkbox';
import { CATEGORY_LABELS, TYPE_LABELS, CATEGORIES, INVOICE_TYPES } from '@/types';
import type { Invoice, Category, InvoiceType } from '@/types';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { ArrowUpDown, ArrowUp, ArrowDown, X, ChevronLeft, ChevronRight, ChevronDown, Download, CheckSquare, Lock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useAppStore } from '@/store';
import { cn, fmtCurrency, saveCsvFile } from '@/lib/utils';
import { InvoiceContextMenu } from './InvoiceContextMenu';
import { useState } from 'react';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { useIsMobile } from '@/hooks/useIsMobile';
import { SearchField } from '@/components/ui/search-field';
import { fmtOriginal, normalizeCurrency } from '@/lib/currency';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { SlidersHorizontal } from 'lucide-react';
import { Chip } from '@/components/ui/chip';

type SortKey = 'date' | 'partner' | 'category' | 'brutto' | 'type';
type SortDir = 'asc' | 'desc';

interface Props {
  invoices: Invoice[];
  showSearch?: boolean;
  showFilters?: boolean;
  showYearFilter?: boolean;
}

/**
 * Abschnitt im Filterblatt: kleine Überschrift, darunter die Marken.
 * Dieselbe Überschriftenform wie in den Gruppenlisten (`data-list-title`),
 * damit die Themes sie schon kennen.
 */
function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 data-list-title className="px-1 text-[13px] font-medium text-muted-foreground">{title}</h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}

export function InvoiceTable({ invoices, showSearch = true, showFilters = true, showYearFilter = true }: Props) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const privacyMode = useAppStore((s) => s.privacyMode);
  const setSelectedYear = useAppStore((s) => s.setSelectedYear);
  const setSelectedMonth = useAppStore((s) => s.setSelectedMonth);
  const [searchParams, setSearchParams] = useSearchParams();
  const [ctxMenu, setCtxMenu] = useState<{ invoice: Invoice; x: number; y: number } | null>(null);
  const setVisibleInvoiceIds = useChatStore((s) => s.setVisibleInvoiceIds);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // Set of customer names (lowercase) to check if a partner has a customer record
  const [customerNames, setCustomerNames] = useState<Set<string>>(new Set());

  // dataVersion: nach einem Cloud-Sync neu laden, ohne Seitenwechsel
  const dataVersion = useAppStore((s) => s.dataVersion);
  useEffect(() => {
    customers.getAll().then((list) => {
      setCustomerNames(new Set(list.map((c) => c.name.trim().toLowerCase())));
    }).catch(console.error);
  }, [dataVersion]);

  // Read state from URL
  const search = searchParams.get('q') ?? '';
  const sortKey = (searchParams.get('sort') as SortKey) ?? 'date';
  const sortDir = (searchParams.get('dir') as SortDir) ?? 'desc';
  const filterCategories: Category[] = searchParams.get('cat') ? (searchParams.get('cat')!.split(',') as Category[]) : [];
  const filterTypes: InvoiceType[] = searchParams.get('type') ? (searchParams.get('type')!.split(',') as InvoiceType[]) : [];
  const pageSize = Number(searchParams.get('size') ?? 25);
  const page = Number(searchParams.get('page') ?? 1);
  const fyearParam = searchParams.get('fyear');
  const fmonthParam = searchParams.get('fmonth');
  const currentYear = new Date().getFullYear();
  // kein Param → aktuelles Jahr; "all" → alle Jahre; sonst kommagetrennte Jahre
  const filterYears: number[] = fyearParam === 'all'
    ? []
    : fyearParam
      ? fyearParam.split(',').map(Number)
      : [currentYear];
  // Monat-Filter: null = alle Monate, sonst einzelne Monatsnummer 1-12
  const filterMonth: number | null = fmonthParam ? Number(fmonthParam) : null;

  const setParam = (key: string, value: string | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value == null || value === '') next.delete(key);
      else next.set(key, value);
      if (key !== 'page') next.delete('page');
      return next;
    }, { replace: true });
  };

  const toggleMultiParam = (key: string, value: string, current: string[]) => {
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    setParam(key, next.length ? next.join(',') : null);
  };

  const toggleSort = (key: SortKey) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (sortKey === key) next.set('dir', sortDir === 'asc' ? 'desc' : 'asc');
      else { next.set('sort', key); next.set('dir', 'asc'); }
      next.delete('page');
      return next;
    }, { replace: true });
  };

  /**
   * Kategorien, die in den Belegen vorkommen. Sie stehen im Filterblatt
   * obenan, damit dort nicht zwei Dutzend Marken untereinander stehen, von
   * denen die meisten zu null Treffern führen – über „Alle Kategorien“
   * kommt man wie am Rechner trotzdem an jede einzelne heran.
   */
  const usedCategories = useMemo(() => {
    const used = new Set(invoices.map((i) => i.category as Category));
    return CATEGORIES.filter((c) => used.has(c) || filterCategories.includes(c));
  }, [invoices, filterCategories.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const years = useMemo(() => {
    const s = new Set(invoices.map((i) => i.year));
    return Array.from(s).sort((a, b) => b - a);
  }, [invoices]);

  const filtered = useMemo(() => {
    let list = invoices;
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (i) =>
          i.description.toLowerCase().includes(q) ||
          i.partner.toLowerCase().includes(q) ||
          i.note.toLowerCase().includes(q)
      );
    }
    if (filterYears.length) list = list.filter((i) => filterYears.includes(i.year));
    if (filterMonth !== null) list = list.filter((i) => i.month === filterMonth);
    if (filterCategories.length) list = list.filter((i) => filterCategories.includes(i.category as Category));
    if (filterTypes.length) list = list.filter((i) => filterTypes.includes(i.type as InvoiceType));
    list = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'date') cmp = a.date.localeCompare(b.date);
      else if (sortKey === 'partner') cmp = a.partner.localeCompare(b.partner);
      else if (sortKey === 'category') cmp = a.category.localeCompare(b.category);
      else if (sortKey === 'brutto') cmp = a.brutto - b.brutto;
      else if (sortKey === 'type') cmp = a.type.localeCompare(b.type);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [invoices, search, sortKey, sortDir, filterYears, filterCategories, filterTypes]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  // Keep chat store in sync with visible invoices
  useEffect(() => {
    setVisibleInvoiceIds(paginated.map((i) => String(i.id)));
  }, [paginated.length, safePage]);

  // Sync month/year selection to dashboard store so KPIs reflect the filter
  useEffect(() => {
    if (filterMonth !== null) {
      setSelectedMonth(filterMonth);
      if (filterYears.length === 1) setSelectedYear(filterYears[0]);
    }
  }, [filterMonth, filterYears.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const SortHeader = ({ label, field, tooltip, className }: { label: string; field: SortKey; tooltip?: string; className?: string }) => {
    const active = sortKey === field;
    const Icon = active ? (sortDir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <TableHead
        className={cn('group cursor-pointer select-none hover:text-foreground', active && 'text-foreground', className)}
        onClick={() => toggleSort(field)}
        aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <div className="flex items-center gap-1">
          {label}
          {/* Der Pfeil erscheint nur an der sortierten Spalte – und beim
              Überfahren, damit man sieht, dass sich sortieren lässt. */}
          <Icon className={cn('h-3 w-3', active ? 'text-foreground' : 'opacity-0 group-hover:opacity-60')} />
          {tooltip && (
            <span onClick={(e) => e.stopPropagation()}>
              <InfoTooltip text={tooltip} side="top" />
            </span>
          )}
        </div>
      </TableHead>
    );
  };

  const hasFilters = (showYearFilter && fyearParam != null) || fmonthParam != null || filterCategories.length > 0 || filterTypes.length > 0;
  /** Wie viele Filter sind gesetzt – steht auf dem Handy neben dem Filter-Knopf */
  const activeFilterCount =
    (showYearFilter && fyearParam != null ? 1 : 0) +
    (fmonthParam != null ? 1 : 0) +
    (filterCategories.length > 0 ? 1 : 0) +
    (filterTypes.length > 0 ? 1 : 0);
  const [filterOpen, setFilterOpen] = useState(false);
  /** Zeigt im Filterblatt alle Kategorien statt nur der vorkommenden */
  const [allCategories, setAllCategories] = useState(false);

  /** Alle Filter loswerden – Jahr fällt damit auf das laufende zurück. */
  const resetFilters = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('fyear');
      next.delete('fmonth');
      next.delete('cat');
      next.delete('type');
      next.delete('page');
      return next;
    }, { replace: true });
  };

  const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

  const yearLabel = fyearParam === 'all'
    ? 'Alle Jahre'
    : filterYears.length === 1
      ? String(filterYears[0])
      : `${filterYears.length} Jahre`;

  const monthLabel = filterMonth !== null
    ? MONTH_NAMES[filterMonth - 1]
    : 'Alle Monate';

  const catLabel = filterCategories.length === 0
    ? 'Kategorie'
    : filterCategories.length === 1
      ? CATEGORY_LABELS[filterCategories[0]]
      : `${filterCategories.length} Kategorien`;

  const typeLabel = filterTypes.length === 0
    ? 'Typ'
    : filterTypes.length === 1
      ? TYPE_LABELS[filterTypes[0]]
      : `${filterTypes.length} Typen`;

  const allPageSelected = paginated.length > 0 && paginated.every((i) => selectedIds.has(i.id));
  const somePageSelected = paginated.some((i) => selectedIds.has(i.id));
  const allFilteredSelected = filtered.length > 0 && filtered.every((i) => selectedIds.has(i.id));

  const toggleSelectAll = () => {
    if (allPageSelected) {
      setSelectedIds((prev) => { const next = new Set(prev); paginated.forEach((i) => next.delete(i.id)); return next; });
    } else {
      setSelectedIds((prev) => { const next = new Set(prev); paginated.forEach((i) => next.add(i.id)); return next; });
    }
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(filtered.map((i) => i.id)));
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  };

  const exportSelectedCsv = async () => {
    const selected = filtered.filter((i) => selectedIds.has(i.id));
    const header = [
      'Datum', 'Partner', 'Beschreibung', 'Kategorie',
      'Netto (EUR)', 'USt (EUR)', 'Brutto (EUR)', 'Typ',
      'Währung', 'Brutto (Original)', 'Kurs (EUR je Einheit)', 'Kursdatum', 'Notiz',
    ];
    const rows = selected.map((inv) => [
      inv.date,
      `"${inv.partner.replace(/"/g, '""')}"`,
      `"${inv.description.replace(/"/g, '""')}"`,
      CATEGORY_LABELS[inv.category],
      inv.netto.toFixed(2).replace('.', ','),
      inv.ust.toFixed(2).replace('.', ','),
      inv.brutto.toFixed(2).replace('.', ','),
      TYPE_LABELS[inv.type],
      normalizeCurrency(inv.currency),
      (inv.brutto_original ?? inv.brutto).toFixed(2).replace('.', ','),
      (inv.fx_rate ?? 1).toFixed(6).replace('.', ','),
      inv.fx_date ?? '',
      `"${(inv.note ?? '').replace(/"/g, '""')}"`,
    ]);
    const csv = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const ok = await saveCsvFile(`Rechnungen_Export_${new Date().toISOString().slice(0, 10)}.csv`, csv);
    if (ok) setSelectedIds(new Set());
  };

  return (
    <div className="space-y-4">
      {/* Suche und Filter teilen sich auf dem Handy eine Zeile: Das Feld sagt
          durch Lupe und Form, dass man darin sucht, und der Filter steht als
          Symbol daneben statt als zweite, formularartige Zeile darunter. */}
      {isMobile && (showSearch || showFilters) && (
        <div className="flex items-center gap-2">
          {showSearch && (
            <SearchField
              value={search}
              onChange={(v) => setParam('q', v || null)}
              placeholder="Belege durchsuchen"
              className="min-w-0 flex-1"
            />
          )}
          {showFilters && (
            <Button
              variant="outline"
              size="icon"
              onClick={() => setFilterOpen(true)}
              aria-label={activeFilterCount > 0 ? `Filter (${activeFilterCount} aktiv)` : 'Filter'}
              className="relative h-11 w-11 shrink-0"
            >
              <SlidersHorizontal className="h-[18px] w-[18px]" />
              {activeFilterCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground">
                  {activeFilterCount}
                </span>
              )}
            </Button>
          )}
        </div>
      )}

      {showSearch && !isMobile && !showFilters && (
        <Input
          placeholder="Belege durchsuchen"
          value={search}
          onChange={(e) => { setParam('q', e.target.value || null); }}
          className="w-full md:max-w-sm"
        />
      )}

      {showFilters && (
        isMobile ? (
          /* Auf dem Handy steckt der Filter in einem Blatt von unten – und
             zwar als Abschnitte mit antippbaren Marken statt der Aufklapp-
             menüs vom Desktop. Ein Menü, das sich über ein Blatt legt, ist
             mit dem Daumen kaum zu treffen; so sieht man außerdem sofort,
             was gesetzt ist, ohne jeden Punkt einzeln aufzuklappen. */
          <ResponsiveModal
            open={filterOpen}
            onClose={() => setFilterOpen(false)}
            title="Filter"
            closeLabel="Fertig"
          >
            <div className="space-y-6">
              {showYearFilter && (
                <FilterSection title="Jahr">
                  <Chip active={fyearParam === 'all'} onClick={() => setParam('fyear', 'all')}>
                    Alle
                  </Chip>
                  {years.map((y) => (
                    <Chip
                      key={y}
                      active={filterYears.includes(y)}
                      onClick={() => {
                        const next = filterYears.includes(y)
                          ? filterYears.filter((v) => v !== y)
                          : [...filterYears, y];
                        // Keins mehr gewählt heißt „alle“ – ohne Wert stünde
                        // wieder das laufende Jahr da, das wäre überraschend.
                        setParam('fyear', next.length ? next.join(',') : 'all');
                      }}
                    >
                      {y}
                    </Chip>
                  ))}
                </FilterSection>
              )}

              {showYearFilter && (
                <FilterSection title="Monat">
                  <Chip active={filterMonth === null} onClick={() => setParam('fmonth', null)}>
                    Alle
                  </Chip>
                  {MONTH_NAMES.map((name, idx) => (
                    <Chip
                      key={name}
                      active={filterMonth === idx + 1}
                      onClick={() => setParam('fmonth', filterMonth === idx + 1 ? null : String(idx + 1))}
                    >
                      {name.slice(0, 3)}
                    </Chip>
                  ))}
                </FilterSection>
              )}

              <FilterSection title="Kategorie">
                {(allCategories ? CATEGORIES : usedCategories).map((c) => (
                  <Chip
                    key={c}
                    active={filterCategories.includes(c)}
                    onClick={() => toggleMultiParam('cat', c, filterCategories)}
                  >
                    {CATEGORY_LABELS[c]}
                  </Chip>
                ))}
                {/* Auch was in den Belegen (noch) nicht vorkommt, lässt sich
                    auswählen – am Rechner steht im Aufklappmenü ebenfalls
                    die vollständige Liste. */}
                {usedCategories.length < CATEGORIES.length && (
                  <button
                    type="button"
                    onClick={() => setAllCategories((v) => !v)}
                    className="min-h-9 rounded-full px-3.5 py-1.5 text-[15px] text-primary active:opacity-70"
                  >
                    {allCategories ? 'Weniger anzeigen' : `Alle ${CATEGORIES.length} Kategorien`}
                  </button>
                )}
              </FilterSection>

              <FilterSection title="Typ">
                {INVOICE_TYPES.map((t) => (
                  <Chip
                    key={t}
                    active={filterTypes.includes(t)}
                    onClick={() => toggleMultiParam('type', t, filterTypes)}
                  >
                    {TYPE_LABELS[t]}
                  </Chip>
                ))}
              </FilterSection>

              {hasFilters && (
                <Button variant="outline" className="h-11 w-full" onClick={resetFilters}>
                  <X className="mr-1.5 h-4 w-4" /> Filter zurücksetzen
                </Button>
              )}
            </div>
          </ResponsiveModal>
        ) : (
        <div className="flex flex-wrap items-center gap-2">
          {showSearch && (
            <Input
              placeholder="Belege durchsuchen"
              value={search}
              onChange={(e) => { setParam('q', e.target.value || null); }}
              className="w-64"
            />
          )}
          {/* Jahr Dropdown */}
          {showYearFilter && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" data-active={filterYears.length > 0 || undefined} className={FILTER_BUTTON}>
                  {yearLabel} <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuCheckboxItem
                  checked={fyearParam === 'all'}
                  onCheckedChange={() => setParam('fyear', 'all')}
                  onSelect={(e) => e.preventDefault()}
                >
                  Alle Jahre
                </DropdownMenuCheckboxItem>
                {years.map((y) => (
                  <DropdownMenuCheckboxItem
                    key={y}
                    checked={filterYears.includes(y)}
                    onCheckedChange={() => {
                      const next = filterYears.includes(y)
                        ? filterYears.filter((v) => v !== y)
                        : [...filterYears, y];
                      setParam('fyear', next.length ? next.join(',') : null);
                    }}
                    onSelect={(e) => e.preventDefault()}
                  >
                    {y}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Monat Dropdown */}
          {showYearFilter && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" data-active={filterMonth !== null || undefined} className={FILTER_BUTTON}>
                  {monthLabel} <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuCheckboxItem
                  checked={filterMonth === null}
                  onCheckedChange={() => setParam('fmonth', null)}
                  onSelect={(e) => e.preventDefault()}
                >
                  Alle Monate
                </DropdownMenuCheckboxItem>
                {MONTH_NAMES.map((name, idx) => (
                  <DropdownMenuCheckboxItem
                    key={idx + 1}
                    checked={filterMonth === idx + 1}
                    onCheckedChange={() => setParam('fmonth', filterMonth === idx + 1 ? null : String(idx + 1))}
                    onSelect={(e) => e.preventDefault()}
                  >
                    {name}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Kategorie Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" data-active={filterCategories.length > 0 || undefined} className={FILTER_BUTTON}>
                {catLabel} <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-72 w-64 overflow-y-auto">
              {CATEGORIES.map((c) => (
                <DropdownMenuCheckboxItem
                  key={c}
                  checked={filterCategories.includes(c)}
                  onCheckedChange={() => toggleMultiParam('cat', c, filterCategories)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {CATEGORY_LABELS[c]}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Typ Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" data-active={filterTypes.length > 0 || undefined} className={FILTER_BUTTON}>
                {typeLabel} <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {INVOICE_TYPES.map((t) => (
                <DropdownMenuCheckboxItem
                  key={t}
                  checked={filterTypes.includes(t)}
                  onCheckedChange={() => toggleMultiParam('type', t, filterTypes)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {TYPE_LABELS[t]}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {hasFilters && (
            <Button variant="ghost" onClick={resetFilters} className="text-muted-foreground">
              <X className="h-3.5 w-3.5" /> Zurücksetzen
            </Button>
          )}

        </div>
        )
      )}

      {/* Massenaktionen-Leiste */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2 flex-wrap">
          <span className="text-sm font-medium">{selectedIds.size} ausgewählt</span>
          {!allFilteredSelected && filtered.length > paginated.length && (
            <Button size="sm" variant="outline" onClick={selectAllFiltered}>
              <CheckSquare className="mr-1.5 h-3.5 w-3.5" /> Alle {filtered.length} auswählen
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={exportSelectedCsv}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Als CSV exportieren
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
            <X className="mr-1 h-3 w-3" /> Auswahl aufheben
          </Button>
        </div>
      )}

      {isMobile ? (
        <MobileInvoiceList
          invoices={paginated}
          privacyMode={privacyMode}
          customerNames={customerNames}
          onOpen={(id) => navigate(`/invoices/${id}`)}
        />
      ) : (
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 hidden md:table-cell">
                <Checkbox
                  checked={allPageSelected}
                  onCheckedChange={toggleSelectAll}
                  aria-label="Alle auswählen"
                  data-state={somePageSelected && !allPageSelected ? 'indeterminate' : undefined}
                />
              </TableHead>
              <SortHeader label="Datum" field="date" />
              <SortHeader label="Partner" field="partner" />
              <TableHead className="hidden md:table-cell">Beschreibung</TableHead>
              <SortHeader label="Kategorie" field="category" className="hidden md:table-cell" tooltip="Steuerliche Kategorie des Belegs (z. B. Honorar, Software/Abos, Bürobedarf)" />
              <SortHeader label="Betrag" field="brutto" className="text-right [&>div]:justify-end" tooltip="Bruttobetrag in Euro. Plus = Einnahme, Minus = Ausgabe." />
              <TableHead className="hidden w-[92px] md:table-cell" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginated.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                  {hasFilters || search ? 'Kein Beleg passt zu Suche und Filter.' : 'Noch keine Belege.'}
                </TableCell>
              </TableRow>
            ) : (
              paginated.map((inv) => (
                <TableRow
                  key={inv.id}
                  className="cursor-pointer"
                  data-selected={selectedIds.has(inv.id)}
                  onClick={(e) => {
                    // Checkbox-Klick nicht doppelt verarbeiten
                    if ((e.target as HTMLElement).closest('[role="checkbox"]')) return;
                    navigate(`/invoices/${inv.id}`);
                  }}
                  onContextMenu={(e) => { e.preventDefault(); setCtxMenu({ invoice: inv, x: e.clientX, y: e.clientY }); }}
                >
                  <TableCell className="hidden md:table-cell" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selectedIds.has(inv.id)}
                      onCheckedChange={() => toggleSelect(inv.id)}
                      aria-label={`${inv.description} auswählen`}
                    />
                  </TableCell>
                  <TableCell className="text-muted-foreground">{format(new Date(inv.date), 'dd.MM.yyyy', { locale: de })}</TableCell>
                  <TableCell className="font-medium">
                    {customerNames.has(inv.partner.trim().toLowerCase()) ? (
                      <button
                        type="button"
                        className="hover:underline hover:text-primary transition-colors text-left"
                        onClick={(e) => { e.stopPropagation(); navigate(`/customers?q=${encodeURIComponent(inv.partner)}`); }}
                        title={`Kunden „${inv.partner}" anzeigen`}
                      >
                        {inv.partner}
                      </button>
                    ) : (
                      <span>{inv.partner}</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden max-w-[280px] truncate md:table-cell">{inv.description}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{CATEGORY_LABELS[inv.category]}</TableCell>
                  <TableCell className={cn('text-right', amountClass(inv.type))}>
                    <div className="font-medium">{amountSign(inv.type)}{fmtCurrency(inv.brutto, privacyMode)}</div>
                    {normalizeCurrency(inv.currency) !== 'EUR' && (
                      <div
                        className="text-xs text-muted-foreground"
                        title={`Betrag auf dem Beleg in ${normalizeCurrency(inv.currency)} – umgerechnet mit dem EZB-Kurs vom Belegdatum`}
                      >
                        {privacyMode ? '••••' : fmtOriginal(inv.brutto_original ?? inv.brutto, normalizeCurrency(inv.currency))}
                      </div>
                    )}
                    {inv.fee > 0 && (
                      <div className="text-xs text-muted-foreground">
                        ausgezahlt {fmtCurrency(inv.brutto - inv.fee, privacyMode)}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {/* Nur zeigen, was vom Normalfall abweicht. „Entwurf" stand
                        früher in fast jeder Zeile und sagte damit nichts. */}
                    {inv.storno_of ? (
                      <Badge variant="outline" title={`Storno zu ${inv.storno_of}`}>Storno</Badge>
                    ) : inv.is_locked ? (
                      <Badge variant="secondary" title="Festgeschrieben – lässt sich nicht mehr ändern">
                        <Lock /> Fest
                      </Badge>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground flex-wrap">
        <div className="hidden md:flex items-center gap-2">
          <span>Zeilen pro Seite</span>
          <Select value={String(pageSize)} onValueChange={(v) => { setParam('size', v); }}>
            <SelectTrigger className="h-8 w-20"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[15, 25, 50, 100].map((n) => (
                <SelectItem key={n} value={String(n)}>{n}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <span>
          {filtered.length === 0 ? 'Keine Belege' : `${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, filtered.length)} von ${filtered.length}`}
        </span>

        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" className="h-8 w-8" disabled={safePage <= 1} onClick={() => setParam('page', '1')}>
            <ChevronLeft className="h-3 w-3" /><ChevronLeft className="h-3 w-3 -ml-2" />
          </Button>
          <Button variant="outline" size="icon" className="h-8 w-8" disabled={safePage <= 1} onClick={() => setParam('page', String(safePage - 1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="px-2">Seite {safePage} von {totalPages}</span>
          <Button variant="outline" size="icon" className="h-8 w-8" disabled={safePage >= totalPages} onClick={() => setParam('page', String(safePage + 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" className="h-8 w-8" disabled={safePage >= totalPages} onClick={() => setParam('page', String(totalPages))}>
            <ChevronRight className="h-3 w-3" /><ChevronRight className="h-3 w-3 -ml-2" />
          </Button>
        </div>
      </div>

      {ctxMenu && (
        <InvoiceContextMenu
          invoice={ctxMenu.invoice}
          x={ctxMenu.x}
          y={ctxMenu.y}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
}

/** Filterknopf: neutral, solange nichts gewählt ist; getönt, sobald er filtert. */
const FILTER_BUTTON =
  'gap-1.5 font-normal data-[active]:border-primary/40 data-[active]:bg-primary/8 data-[active]:font-medium data-[active]:text-primary';

/**
 * Betrag mit Vorzeichen. Einnahmen sind grün und tragen ein Plus, Ausgaben
 * stehen in der normalen Textfarbe mit Minus – Rot bleibt Fehlern vorbehalten.
 * Eine Liste, in der neun von zehn Zeilen rot sind, liest sich wie eine
 * Fehlermeldung.
 */
function amountClass(type: Invoice['type']): string {
  return type === 'einnahme' ? 'text-positive' : type === 'info' ? 'text-muted-foreground' : '';
}
function amountSign(type: Invoice['type']): string {
  return type === 'einnahme' ? '+' : type === 'ausgabe' ? '−' : '';
}

// ─── Mobile: Kartenliste statt Tabelle ───────────────────────────────────────
//
// Auf dem Handy ist eine 8-spaltige Tabelle unbrauchbar. Jede Rechnung wird
// deshalb als antippbare Karte mit allen wichtigen Feldern dargestellt.

function MobileInvoiceList({
  invoices,
  privacyMode,
  customerNames,
  onOpen,
}: {
  invoices: Invoice[];
  privacyMode: boolean;
  customerNames: Set<string>;
  onOpen: (id: string) => void;
}) {
  if (invoices.length === 0) {
    return (
      <div className="rounded-xl bg-card py-12 text-center text-[15px] text-muted-foreground">
        Kein Beleg gefunden.
      </div>
    );
  }

  return (
    <div data-list-group className="overflow-hidden rounded-xl bg-card">
      {invoices.map((inv, index) => (
        <button
          key={inv.id}
          onClick={() => onOpen(inv.id)}
          className="flex w-full items-stretch text-left transition-colors active:bg-accent"
        >
          <div
            className={cn(
              'ml-4 min-w-0 flex-1 py-3 pr-4',
              index < invoices.length - 1 && 'border-b border-border',
            )}
          >
            <div className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1 truncate text-[16px] leading-tight font-medium">
                {inv.partner || 'Ohne Namen'}
              </span>
              <span data-numeric className={cn('shrink-0 text-[16px] leading-tight font-medium', amountClass(inv.type))}>
                {amountSign(inv.type)}{fmtCurrency(inv.brutto, privacyMode)}
              </span>
            </div>

            {inv.description && (
              <p className="mt-1 truncate text-[14px] leading-snug text-muted-foreground">{inv.description}</p>
            )}

            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-muted-foreground">
              <span>{format(new Date(inv.date), 'd. MMM yyyy', { locale: de })}</span>
              {CATEGORY_LABELS[inv.category] && <span className="truncate">· {CATEGORY_LABELS[inv.category]}</span>}
              {customerNames.has(inv.partner.trim().toLowerCase()) && <span>· Kunde</span>}
              {normalizeCurrency(inv.currency) !== 'EUR' && (
                <span>
                  · {privacyMode ? normalizeCurrency(inv.currency) : fmtOriginal(inv.brutto_original ?? inv.brutto, normalizeCurrency(inv.currency))}
                </span>
              )}
              {inv.fee > 0 && <span>· ausgezahlt {fmtCurrency(inv.brutto - inv.fee, privacyMode)}</span>}
              {inv.storno_of ? <span>· Storno</span> : inv.is_locked ? <span>· Fest</span> : null}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
