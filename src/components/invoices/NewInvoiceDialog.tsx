import { useState, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { open } from '@tauri-apps/plugin-dialog';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useSheetDrag, SheetGrabber } from '@/components/ui/sheet-drag';
import { ListGroup, ListRow } from '@/components/ui/list-group';
import { Segmented } from '@/components/ui/segmented';
import { FormGroup, FormRow, FormFullRow, FIELD, FIELD_DATE, FIELD_SELECT } from '@/components/ui/form-list';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CATEGORIES, CATEGORY_LABELS, INVOICE_TYPES, TYPE_LABELS, getCategoriesForBranche, getDefaultCategoryForType } from '@/types';
import type { Invoice } from '@/types';
import { insertInvoice, getAllInvoices, insertDraftDb, setPdfText } from '@/lib/db';
import { copyPdfToAppData, readPdfAsBase64, copyPdfToDraftsFolder, getAbsolutePdfPath } from '@/lib/pdf';
import { analyzeInvoicePdf } from '@/lib/gemini';
import { useAppStore } from '@/store';
import type { InvoiceDraft } from '@/store';
import { Upload, Sparkles, Loader2, FileText, AlertTriangle, ExternalLink, BookmarkPlus } from 'lucide-react';
import { ProjectSelector } from '@/components/projects/ProjectSelector';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { fmtCurrency, cn } from '@/lib/utils';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { CurrencySelect } from '@/components/ui/CurrencySelect';
import { normalizeCurrency } from '@/lib/currency';
import { reportInvalid } from '@/lib/formErrors';
import { CurrencyConversionHint } from './CurrencyConversionHint';
import { PdfCanvasViewer } from './PdfCanvasViewer';
import { useIsMobile } from '@/hooks/useIsMobile';

const schema = z.object({
  date: z.string().min(1, 'Datum erforderlich'),
  description: z.string().min(1, 'Beschreibung erforderlich'),
  partner: z.string().min(1, 'Partner erforderlich'),
  netto: z.number(),
  fee: z.number().min(0, 'Gebuehr darf nicht negativ sein'),
  ust: z.number(),
  brutto: z.number(),
  type: z.enum(['einnahme', 'ausgabe', 'info']),
  category: z.enum(CATEGORIES),
  currency: z.string().min(1),  // per CurrencySelect immer ein gültiger ISO-Code
  note: z.string(),
  project_id: z.string(),
});

type FormData = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: (saved?: boolean) => void;
  initialPdfPath?: string;
  initialPdfName?: string;
}

export function NewInvoiceDialog({ open: isOpen, onClose, initialPdfPath, initialPdfName }: Props) {
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2>(1);
  const [pdfPath, setPdfPath] = useState<string | null>(null);
  const [pdfName, setPdfName] = useState('');
  // Blob-URL für die Vorschau. Bewusst KEINE data:-URL – die rendert der
  // Desktop-WebView im iframe/embed unzuverlässig (besonders bei großen PDFs).
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const isMobile = useIsMobile();
  // Mobile: Formular und Vorschau passen nicht nebeneinander → Umschalter
  const [mobileView, setMobileView] = useState<'form' | 'pdf'>('form');
  const { contentRef: sheetRef, onGrabberMouseDown } = useSheetDrag(() => handleClose());

  /** Erzeugt aus Base64 eine Blob-URL für die Vorschau (alte URL wird freigegeben). */
  const setPreviewFromBase64 = (b64: string | null) => {
    setPdfPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      if (!b64) return null;
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    });
  };
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [allInvoices, setAllInvoices] = useState<Invoice[]>([]);
  const [duplicates, setDuplicates] = useState<Invoice[]>([]);
  const [showDuplicateWarning, setShowDuplicateWarning] = useState(false);
  const [pendingData, setPendingData] = useState<FormData | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const setInvoices = useAppStore((s) => s.setInvoices);
  const addDraft = useAppStore((s) => s.addDraft);
  const drafts = useAppStore((s) => s.drafts ?? []);
  const branchenprofil = useAppStore((s) => s.branchenprofil);
  const angestellt = useAppStore((s) => s.rechtsform === 'angestellt');
  const steuerregelung = useAppStore((s) => s.steuerregelung);

  // If this dialog was opened from a draft, track its id so we can remove it on save/draft-resave
  const currentDraftId = initialPdfPath
      ? (drafts.find((d) => d.filePath === initialPdfPath)?.id ?? null)
      : null;

  const saveAsDraft = async () => {
    if (!pdfPath) return;
    // If already a draft (opened from DraftsPanel), just close — it's still in the list
    if (currentDraftId) {
      reset();
      onClose();
      return;
    }
    try {
      const id = crypto.randomUUID();
      const fileName = `${id}.pdf`;
      const name = pdfName || (pdfPath.split(/[\\/]/).pop() ?? 'document.pdf');
      const addedAt = new Date().toISOString();
      const relativePath = await copyPdfToDraftsFolder(pdfPath, fileName);
      const absPath = await getAbsolutePdfPath(relativePath);
      await insertDraftDb(id, relativePath, name, addedAt);
      const draft: InvoiceDraft = { id, filePath: absPath, relativePath, fileName: name, addedAt };
      addDraft(draft);
      toast.success('Als Entwurf gespeichert');
      reset();
      onClose();
    } catch (e) {
      toast.error('Fehler beim Speichern als Entwurf: ' + String(e));
    }
  };

  const form = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      date: new Date().toISOString().slice(0, 10),
      description: '',
      partner: '',
      netto: 0,
      fee: 0,
      ust: 0,
      brutto: 0,
      type: 'ausgabe',
      category: 'sonstiges',
      currency: 'EUR',
      note: '',
      project_id: '',
    },
  });

  const reset = () => {
    setStep(1);
    setPdfPath(null);
    setPdfName('');
    setPreviewFromBase64(null);
    setMobileView('form');
    setAiLoading(false);
    setSaving(false);
    setDuplicates([]);
    setShowDuplicateWarning(false);
    setPendingData(null);
    form.reset();
  };

  // Tauri native drag-drop listener (liefert echte Dateipfade)
  useEffect(() => {
    if (!isOpen || step !== 1) return;
    let unlisten: (() => void) | undefined;
    getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === 'over') {
        setIsDragOver(true);
      } else if (event.payload.type === 'leave') {
        setIsDragOver(false);
      } else if (event.payload.type === 'drop') {
        setIsDragOver(false);
        const paths: string[] = event.payload.paths ?? [];
        const pdfs = paths.filter((p) => p.toLowerCase().endsWith('.pdf'));
        if (pdfs.length === 0) return;
        processFiles(pdfs);
      }
    }).then((fn) => { unlisten = fn; });
    return () => { unlisten?.(); };
  }, [isOpen, step]);

  const processFiles = async (files: string[]) => {
    if (files.length === 1) {
      const filePath = files[0];
      setPdfPath(filePath);
      setPdfName(filePath.split(/[\\/]/).pop() ?? 'document.pdf');
      try {
        const base64 = await readPdfAsBase64(filePath);
        setPreviewFromBase64(base64);
      } catch {
        setPreviewFromBase64(null);
      }
      setStep(2);
    } else {
      for (const filePath of files) {
        const id = crypto.randomUUID();
        const fileName = `${id}.pdf`;
        const name = filePath.split(/[\\/]/).pop() ?? 'document.pdf';
        const addedAt = new Date().toISOString();
        try {
          const relativePath = await copyPdfToDraftsFolder(filePath, fileName);
          const absPath = await getAbsolutePdfPath(relativePath);
          await insertDraftDb(id, relativePath, name, addedAt);
          addDraft({ id, filePath: absPath, relativePath, fileName: name, addedAt });
        } catch { /* skip */ }
      }
      toast.success(`${files.length} Entwürfe gespeichert`);
      handleClose();
    }
  };

  // Load all invoices when dialog opens (for AI context + duplicate check)
  useEffect(() => {
    if (isOpen) {
      getAllInvoices().then(setAllInvoices).catch(() => {});
    }
  }, [isOpen]);

  // Pre-fill when opened with a PDF from Gmail import
  useEffect(() => {
    if (isOpen && initialPdfPath) {
      setPdfPath(initialPdfPath);
      setPdfName(initialPdfName ?? initialPdfPath.split(/[\\/]/).pop() ?? 'document.pdf');
      readPdfAsBase64(initialPdfPath)
          .then((b64) => setPreviewFromBase64(b64))
          .catch(() => setPreviewFromBase64(null));
      setStep(2);
    }
  }, [isOpen, initialPdfPath]);

  const handleClose = () => {
    reset();
    onClose();
  };

  const selectPdf = async () => {
    try {
      const result = await open({
        multiple: true,
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (!result) return;
      const files = (Array.isArray(result) ? result : [result]) as string[];
      await processFiles(files);
    } catch (e) {
      toast.error('Fehler beim Auswählen der PDF: ' + String(e));
    }
  };

  const handleAiAnalyze = async () => {
    if (!pdfPath) return;
    setAiLoading(true);
    try {
      const base64 = await readPdfAsBase64(pdfPath);
      const result = await analyzeInvoicePdf(base64 as string, allInvoices);
      if (!result.is_invoice) {
        toast.warning(
            `Kein Buchhaltungsdokument erkannt${result.rejection_reason ? `: ${result.rejection_reason}` : '. Bitte prüfe das hochgeladene Dokument.'}`,
            { duration: 6000 }
        );
        return;
      }
      form.setValue('date', result.date);
      form.setValue('description', result.description);
      form.setValue('partner', result.partner);
      form.setValue('netto', result.netto);
      form.setValue('fee', Number.isFinite(result.fee) ? Math.max(0, result.fee) : 0);
      form.setValue('ust', result.ust);
      form.setValue('brutto', result.brutto);
      form.setValue('currency', normalizeCurrency(result.currency));
      form.setValue('type', result.type);
      form.setValue('category', result.suggested_category);
      toast.success('Angaben ausgelesen – bitte kurz prüfen.');
    } catch (e) {
      toast.error(String(e));
    } finally {
      setAiLoading(false);
    }
  };

  const performSave = async (data: FormData) => {
    if (!pdfPath) return;
    setSaving(true);
    try {
      const id = crypto.randomUUID();
      const dateObj = new Date(data.date);
      const fileName = `${id}.pdf`;
      const relativePath = await copyPdfToAppData(pdfPath, fileName);

      const invoice: Invoice = {
        id,
        date: data.date,
        year: dateObj.getFullYear(),
        month: dateObj.getMonth() + 1,
        category: data.category,
        description: data.description,
        partner: data.partner,
        netto: data.netto,
        fee: data.fee,
        ust: data.ust,
        brutto: data.brutto,
        type: data.type,
        currency: data.currency,
        pdf_path: relativePath,
        note: data.note,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        is_locked: false,
        pdf_sha256: '',
        delivery_date: '',
        storno_of: '',
        project_id: data.project_id ?? '',
      };

      await insertInvoice(invoice);

      // PDF-Volltext direkt beim Speichern extrahieren (damit der DataIssuesIndicator keine Warnung zeigt)
      try {
        const absPath = await getAbsolutePdfPath(relativePath);
        const text = await invoke<string>('extract_pdf_text', { path: absPath });
        await setPdfText(id, text || '[kein Text extrahierbar]');
      } catch {
        // PDF nicht lesbar – trotzdem als versucht markieren, damit keine "nicht indiziert"-Warnung erscheint
        await setPdfText(id, '[PDF nicht lesbar]').catch(() => {});
      }

      const all = await getAllInvoices();
      setInvoices(all);
      toast.success('Rechnung gespeichert!');
      if (pdfPath && (pdfPath.includes('/invoices/') || pdfPath.includes('\\invoices\\'))) {
        const fname = pdfPath.split(/[\\/]/).pop();
        if (fname) invoke('delete_invoice_file', { filename: fname }).catch(() => {});
      }
      reset();
      onClose(true);
    } catch (e) {
      toast.error('Fehler beim Speichern: ' + String(e));
    } finally {
      setSaving(false);
    }
  };

  const onSubmit = async (data: FormData) => {
    if (steuerregelung === 'kleinunternehmer' && data.type === 'einnahme' && Math.abs(data.ust) > 0.001) {
      toast.error('Bei Kleinunternehmer-Einnahmen muss USt 0 sein. Trage Quellensteuer/Gebuehren separat ein.');
      return;
    }
    if (data.fee > data.brutto) {
      toast.error('Gebuehr darf nicht hoeher als der Bruttobetrag sein.');
      return;
    }
    const sumDiff = Math.abs((data.netto + data.ust) - data.brutto);
    if (sumDiff > 0.01) {
      toast.error('Netto + USt muss dem Bruttobetrag entsprechen. Gebühren fließen hier nicht ein – sie werden separat gespeichert. Beispiel: Brutto 140 €, USt 0 €, Netto 140 € → Fee 22 € separat.');
      return;
    }
    // Duplicate check: same date, partner (case-insensitive), brutto
    const dups = allInvoices.filter(
        (inv) =>
            inv.date === data.date &&
            inv.partner.trim().toLowerCase() === data.partner.trim().toLowerCase() &&
            Math.abs(inv.brutto - data.brutto) < 0.01,
    );
    if (dups.length > 0) {
      setDuplicates(dups);
      setPendingData(data);
      setShowDuplicateWarning(true);
      return;
    }
    await performSave(data);
  };

  const mobileCurrency = normalizeCurrency(form.watch('currency'));

  const duplicateDialog = (
    <>
        {/* Duplicate Warning Dialog */}
        <Dialog open={showDuplicateWarning} onOpenChange={(v) => { if (!v) setShowDuplicateWarning(false); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-warning">
                <AlertTriangle className="h-5 w-5" />
                Möglicher Duplikat-Beleg
              </DialogTitle>
              <DialogDescription>
                Es gibt bereits {duplicates.length} Beleg{duplicates.length > 1 ? 'e' : ''} mit demselben Datum, Partner und Betrag. Bitte prüfe, ob dieser Beleg bereits erfasst wurde.
              </DialogDescription>
            </DialogHeader>

            <div className="divide-y rounded-lg border overflow-hidden my-2">
              {duplicates.map((inv) => (
                  <div
                      key={inv.id}
                      className="flex items-center justify-between px-3 py-2 hover:bg-muted/60 cursor-pointer group transition-colors"
                      onClick={() => {
                        setShowDuplicateWarning(false);
                        navigate(`/invoices/${inv.id}`);
                      }}
                      title="Beleg öffnen"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-sm truncate flex items-center gap-1">
                        {inv.partner}
                        <ExternalLink className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                      </p>
                      <p className="text-xs text-muted-foreground truncate">{inv.description}</p>
                      <p className="text-xs text-muted-foreground">{format(new Date(inv.date), 'dd.MM.yyyy', { locale: de })}</p>
                    </div>
                    <span className={`font-semibold text-sm shrink-0 ml-3 ${inv.type === 'einnahme' ? 'text-positive' : 'text-destructive'}`}>
                {inv.type === 'einnahme' ? '+' : inv.type === 'ausgabe' ? '−' : ''}{fmtCurrency(inv.brutto, false)}
              </span>
                  </div>
              ))}
            </div>

            <DialogFooter className="gap-2 flex-row justify-end">
              <Button
                  variant="outline"
                  onClick={() => setShowDuplicateWarning(false)}
              >
                Abbrechen
              </Button>
              <Button
                  variant="destructive"
                  disabled={saving}
                  onClick={async () => {
                    setShowDuplicateWarning(false);
                    if (pendingData) await performSave(pendingData);
                  }}
              >
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Trotzdem speichern
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
    </>
  );

  // ── Handy ──
  // Statt eines Dialogkastens ein Blatt über fast die volle Höhe, mit der
  // iOS-üblichen Leiste oben: „Abbrechen" links, „Sichern" rechts. Der Kasten
  // davor ließ auf dem Handy kaum Platz für das Formular – und drei Knöpfe am
  // Ende einer engen Spalte fanden sich schlecht.
  if (isMobile) {
    return (
      <>
        <Sheet open={isOpen} onOpenChange={(v) => { if (!v) handleClose(); }}>
          <SheetContent
            ref={sheetRef}
            side="bottom"
            showCloseButton={false}
            aria-describedby={undefined}
            className="gap-0 rounded-t-2xl p-0"
            // Höhe als Stil, nicht als Klasse: Die Sheet-Basis setzt
            // `data-[side=bottom]:h-auto`, und das gewinnt gegen eine
            // Utility-Klasse – das Blatt wuchs dann über den Bildschirm hinaus.
            style={{ height: '94dvh' }}
          >
            <SheetTitle className="sr-only">Neue Rechnung</SheetTitle>
            <SheetGrabber onMouseDown={onGrabberMouseDown} />

            <div className="flex h-11 shrink-0 items-center px-4">
              <button
                type="button"
                onClick={handleClose}
                className="w-24 text-left text-[17px] text-primary active:opacity-60"
              >
                Abbrechen
              </button>
              <span className="min-w-0 flex-1 truncate text-center text-[17px] font-semibold">
                {step === 1 ? 'Neuer Beleg' : 'Beleg erfassen'}
              </span>
              <div className="flex w-24 justify-end">
                {step === 2 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void form.handleSubmit(onSubmit, (errs) => reportInvalid(errs))()}
                    className="text-[17px] font-semibold text-primary active:opacity-60 disabled:opacity-40"
                  >
                    {saving ? 'Sichere …' : 'Sichern'}
                  </button>
                )}
              </div>
            </div>

            {step === 1 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-12 text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted">
                  <Upload className="h-9 w-9 text-muted-foreground" />
                </div>
                <div className="space-y-1">
                  <p className="text-[17px] font-semibold">Beleg als PDF hinzufügen</p>
                  <p className="text-[13px] leading-snug text-muted-foreground">
                    Mehrere Dateien landen als Entwürfe in der Liste.
                  </p>
                </div>
                <Button className="h-[50px] w-full max-w-xs text-[17px] font-semibold" onClick={selectPdf}>
                  <FileText className="mr-2 h-5 w-5" />
                  PDF auswählen
                </Button>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-1">
                <Segmented
                  value={mobileView}
                  onChange={setMobileView}
                  options={[
                    { value: 'form', label: 'Erfassen' },
                    { value: 'pdf', label: 'Vorschau' },
                  ]}
                />

                {/* ── Erfassen ── */}
                <div
                  className={cn(
                    'min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain',
                    mobileView === 'pdf' && 'hidden',
                  )}
                  style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.5rem)' }}
                >
                  <ListGroup>
                    <ListRow
                      icon={<FileText />}
                      label={pdfName || 'Beleg'}
                      hint="Angehängtes Dokument"
                      noChevron
                    />
                    <ListRow
                      tint="blue"
                      icon={aiLoading ? <Loader2 className="animate-spin" /> : <Sparkles />}
                      label={aiLoading ? 'Analysiere …' : 'Mit KI ausfüllen'}
                      hint="Beträge und Partner automatisch auslesen"
                      onClick={() => { if (!aiLoading) void handleAiAnalyze(); }}
                      noChevron
                    />
                  </ListGroup>

                  <FormGroup title="Beleg">
                    <FormRow label="Datum">
                      <input type="date" {...form.register('date')} className={FIELD_DATE} />
                    </FormRow>
                    <FormRow label="Partner">
                      <input {...form.register('partner')} className={FIELD} placeholder="Name" />
                    </FormRow>
                    <FormRow label="Beschreibung">
                      <input {...form.register('description')} className={FIELD} placeholder="Wofür?" />
                    </FormRow>
                  </FormGroup>

                  <FormGroup
                    title={mobileCurrency === 'EUR' ? 'Beträge' : `Beträge in ${mobileCurrency}`}
                    footer={angestellt ? 'Der Betrag, der auf dem Beleg steht.' : 'Netto + USt muss dem Brutto entsprechen. Gebühren stehen daneben und zählen nicht hinein.'}
                  >
                    {/* Angestellte haben mit Netto und Umsatzsteuer nichts zu
                        tun – für sie zählt der Betrag, der auf dem Beleg
                        steht. Netto zieht dann einfach mit. */}
                    {angestellt ? (
                      <FormRow label="Betrag">
                        <input
                          type="number"
                          step="0.01"
                          className={FIELD}
                          {...form.register('brutto', {
                            valueAsNumber: true,
                            onChange: (e) => {
                              const wert = Number(e.target.value) || 0;
                              form.setValue('netto', wert, { shouldDirty: true });
                              form.setValue('ust', 0, { shouldDirty: true });
                            },
                          })}
                        />
                      </FormRow>
                    ) : (
                      <>
                        <FormRow label="Netto">
                          <input type="number" step="0.01" {...form.register('netto', { valueAsNumber: true })} className={FIELD} />
                        </FormRow>
                        <FormRow label="USt">
                          <input type="number" step="0.01" {...form.register('ust', { valueAsNumber: true })} className={FIELD} />
                        </FormRow>
                        <FormRow label="Brutto">
                          <input type="number" step="0.01" {...form.register('brutto', { valueAsNumber: true })} className={FIELD} />
                        </FormRow>
                        <FormRow label="Gebühren">
                          <input type="number" min={0} step="0.01" {...form.register('fee', { valueAsNumber: true })} className={FIELD} />
                        </FormRow>
                      </>
                    )}
                    <FormRow label="Währung">
                      <CurrencySelect
                        value={form.watch('currency')}
                        onChange={(v) => form.setValue('currency', v, { shouldDirty: true })}
                      />
                    </FormRow>
                  </FormGroup>

                  {mobileCurrency !== 'EUR' && (
                    <CurrencyConversionHint
                      brutto={form.watch('brutto') || 0}
                      currency={form.watch('currency')}
                      date={form.watch('date')}
                    />
                  )}

                  <FormGroup title="Einordnung">
                    <FormRow label="Typ">
                      <Select
                        value={form.watch('type')}
                        onValueChange={(v) => {
                          const newType = v as 'einnahme' | 'ausgabe' | 'info';
                          form.setValue('type', newType);
                          form.setValue('category', getDefaultCategoryForType(newType));
                        }}
                      >
                        <SelectTrigger className={FIELD_SELECT}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {INVOICE_TYPES.map((t) => (
                            <SelectItem key={t} value={t}>{TYPE_LABELS[t]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormRow>
                    <FormRow label="Kategorie">
                      <Select
                        value={form.watch('category')}
                        onValueChange={(v) => form.setValue('category', v as typeof CATEGORIES[number])}
                      >
                        <SelectTrigger className={FIELD_SELECT}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {getCategoriesForBranche(form.watch('type'), branchenprofil, form.watch('category'), angestellt).map((c) => (
                            <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormRow>
                    <FormRow label="Projekt">
                      <ProjectSelector
                        value={form.watch('project_id')}
                        onChange={(v) => form.setValue('project_id', v)}
                      />
                    </FormRow>
                  </FormGroup>

                  <FormGroup title="Notiz">
                    <FormFullRow>
                      <input
                        {...form.register('note')}
                        className="w-full bg-transparent text-[17px] outline-none placeholder:text-muted-foreground"
                        placeholder="Optionale Notiz"
                      />
                    </FormFullRow>
                  </FormGroup>

                  <Button
                    type="button"
                    variant="secondary"
                    className="h-11 w-full text-[17px]"
                    onClick={saveAsDraft}
                  >
                    <BookmarkPlus className="mr-2 h-4 w-4" />
                    {currentDraftId ? 'Entwurf behalten' : 'Als Entwurf speichern'}
                  </Button>
                </div>

                {/* ── Vorschau ── */}
                <div
                  className={cn(
                    'min-h-0 flex-1 overflow-hidden rounded-xl bg-muted/30',
                    mobileView === 'form' && 'hidden',
                  )}
                >
                  {pdfPreviewUrl ? (
                    <PdfCanvasViewer url={pdfPreviewUrl} />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      Keine Vorschau verfügbar
                    </div>
                  )}
                </div>
              </div>
            )}
          </SheetContent>
        </Sheet>
        {duplicateDialog}
      </>
    );
  }

  return (
      <>
        <Dialog open={isOpen} onOpenChange={(v) => { if (!v) handleClose(); }}>
          <DialogContent className={step === 2 ? 'max-w-[90vw] w-[90vw] max-h-[92vh] overflow-hidden' : 'max-w-lg'}>
            <DialogHeader>
              <DialogTitle>{step === 2 ? 'Beleg prüfen und speichern' : 'Beleg hinzufügen'}</DialogTitle>
            </DialogHeader>

            {step === 1 && (
                <div
                    ref={dropZoneRef}
                    className={cn(
                      'flex cursor-pointer flex-col items-center gap-4 rounded-xl border border-dashed px-6 py-10 text-center transition-colors select-none',
                      isDragOver ? 'border-primary bg-primary/5' : 'border-input hover:bg-muted/50',
                    )}
                    onClick={selectPdf}
                >
                  <Upload className={cn('h-7 w-7', isDragOver ? 'text-primary' : 'text-muted-foreground')} strokeWidth={1.5} />
                  <div className="space-y-1">
                    <p className="text-[15px] font-semibold">{isDragOver ? 'Hier loslassen' : 'PDF hierher ziehen'}</p>
                    <p className="text-sm text-muted-foreground">
                      oder eine Datei auswählen. Mehrere auf einmal landen als Entwürfe, die du nacheinander durchgehst.
                    </p>
                  </div>
                  <Button onClick={(e) => { e.stopPropagation(); selectPdf(); }}>
                    Datei auswählen
                  </Button>
                </div>
            )}

            {step === 2 && (
                <div className="flex flex-col md:flex-row gap-3 md:gap-4 h-[78vh]">
                  {/* Mobile: Umschalter Erfassen ↔ Vorschau */}
                  <div className="flex md:hidden shrink-0 gap-1 rounded-lg border bg-muted/40 p-1">
                    {([
                      ['form', 'Erfassen'],
                      ['pdf', 'Vorschau'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setMobileView(key)}
                        className={cn(
                          'flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                          mobileView === key ? 'bg-background shadow-sm' : 'text-muted-foreground',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Left: form */}
                  <div className={cn(
                    'flex-1 min-w-0 overflow-y-auto pr-1 space-y-4',
                    isMobile && mobileView === 'pdf' && 'hidden',
                  )}>
                    {/* Datei und Auslesen: Die Angaben stehen auf dem Beleg –
                        ein Klick füllt das Formular, du prüfst nur noch. */}
                    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted px-3 py-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-sm">{pdfName}</span>
                      <Button type="button" variant="outline" onClick={handleAiAnalyze} disabled={aiLoading} className="bg-background">
                        {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                        {aiLoading ? 'Lese aus …' : 'Angaben auslesen'}
                      </Button>
                    </div>

                    <form
                      onSubmit={form.handleSubmit(onSubmit, (errs) => reportInvalid(errs))}
                      className="space-y-4 [&_[data-slot=select-trigger]]:w-full [&_input]:min-w-0"
                    >
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[10rem_1fr]">
                        <div className="space-y-1.5">
                          <Label>Datum</Label>
                          <Input type="date" {...form.register('date')} />
                          {form.formState.errors.date && <p className="text-[13px] text-destructive">{form.formState.errors.date.message}</p>}
                        </div>
                        <div className="space-y-1.5">
                          <Label>Von oder an</Label>
                          <Input {...form.register('partner')} placeholder="Firma oder Person" />
                          {form.formState.errors.partner && <p className="text-[13px] text-destructive">{form.formState.errors.partner.message}</p>}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label>Wofür</Label>
                        <Input {...form.register('description')} placeholder="z. B. Monitor, Hosting März, Honorar Projekt X" />
                        {form.formState.errors.description && <p className="text-[13px] text-destructive">{form.formState.errors.description.message}</p>}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>
                            Betrag (brutto)
                            <InfoTooltip text="Der Gesamtbetrag, wie er auf dem Beleg steht – einschließlich Umsatzsteuer." side="top" />
                          </Label>
                          <Input type="number" step="0.01" className="text-right font-medium" {...form.register('brutto', { valueAsNumber: true })} />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Währung</Label>
                          <CurrencySelect
                            value={form.watch('currency')}
                            onChange={(v) => form.setValue('currency', v, { shouldDirty: true })}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1.5">
                          <Label>
                            Umsatzsteuer
                            <InfoTooltip text="Nur eintragen, wenn sie auf dem Beleg ausgewiesen ist. Sonst 0." side="top" />
                          </Label>
                          <Input type="number" step="0.01" className="text-right" {...form.register('ust', { valueAsNumber: true })} />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Netto</Label>
                          <Input type="number" step="0.01" className="text-right" {...form.register('netto', { valueAsNumber: true })} />
                        </div>
                        <div className="space-y-1.5">
                          <Label>
                            Gebühr
                            <InfoTooltip text="Was ein Zahlungsanbieter einbehalten hat, z. B. PayPal oder Wise. Steht bei Ausgaben schon im Betrag." side="top" />
                          </Label>
                          <Input type="number" step="0.01" min="0" className="text-right" {...form.register('fee', { valueAsNumber: true })} />
                        </div>
                      </div>

                      <CurrencyConversionHint
                        brutto={form.watch('brutto') || 0}
                        currency={form.watch('currency')}
                        date={form.watch('date')}
                      />

                      <div className="space-y-1.5 border-t border-border pt-4">
                        <Label>Art</Label>
                        <Segmented
                          value={form.watch('type')}
                          onChange={(newType) => {
                            form.setValue('type', newType);
                            form.setValue('category', getDefaultCategoryForType(newType));
                          }}
                          options={INVOICE_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>
                          Kategorie
                          <InfoTooltip text="Bestimmt, wie der Beleg in der Steuer zählt – als Betriebsausgabe, über mehrere Jahre abgeschrieben, privat oder gar nicht." side="top" />
                        </Label>
                        <Select value={form.watch('category')} onValueChange={(v) => form.setValue('category', v as typeof CATEGORIES[number])}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {getCategoriesForBranche(form.watch('type'), branchenprofil, form.watch('category'), angestellt).map((c) => (
                                <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label>Projekt</Label>
                          <ProjectSelector
                              value={form.watch('project_id')}
                              onChange={(v) => form.setValue('project_id', v)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Notiz</Label>
                          <Input {...form.register('note')} placeholder="freiwillig" />
                        </div>
                      </div>

                      <div className="sticky bottom-0 -mx-1 flex items-center gap-2 border-t border-border bg-popover px-1 pt-3 pb-1">
                        <Button type="button" variant="ghost" className="text-muted-foreground" onClick={saveAsDraft}>
                          <BookmarkPlus className="h-4 w-4" />
                          {currentDraftId ? 'Als Entwurf lassen' : 'Später fertig machen'}
                        </Button>
                        <Button type="button" variant="outline" className="ml-auto" onClick={handleClose}>Abbrechen</Button>
                        <Button type="submit" disabled={saving} className="min-w-28">
                          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                          Speichern
                        </Button>
                      </div>
                    </form>
                  </div>

                  {/* Right: PDF preview – Desktop: <embed> mit Blob-URL (zuverlässig),
                      Mobile: eigener Tab mit pdf.js-Renderer (Android kann kein embed) */}
                  <div className={cn(
                    'rounded-lg border overflow-hidden bg-muted/30 flex-col',
                    isMobile
                      ? (mobileView === 'pdf' ? 'flex flex-1 min-h-0' : 'hidden')
                      : 'flex w-[45%] shrink-0',
                  )}>
                    <div className="text-xs text-muted-foreground px-3 py-1.5 border-b font-medium shrink-0">Vorschau</div>
                    {pdfPreviewUrl ? (
                        isMobile ? (
                            <div className="flex-1 min-h-0">
                              <PdfCanvasViewer url={pdfPreviewUrl} />
                            </div>
                        ) : (
                            <embed
                                src={pdfPreviewUrl}
                                type="application/pdf"
                                className="flex-1 w-full"
                                title="PDF Vorschau"
                            />
                        )
                    ) : (
                        <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
                          Keine Vorschau verfügbar
                        </div>
                    )}
                  </div>
                </div>
            )}
          </DialogContent>
        </Dialog>

        {duplicateDialog}
      </>
  );
}









