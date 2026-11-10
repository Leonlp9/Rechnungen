import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAppStore } from '@/store';
import { getAllInvoices } from '@/lib/db';
import { InvoiceTable } from '@/components/invoices/InvoiceTable';
import { NewInvoiceDialog } from '@/components/invoices/NewInvoiceDialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Download, FileText, Plus } from 'lucide-react';
import { useShellStore } from '@/store/shellStore';
import { useIsMobile } from '@/hooks/useIsMobile';
import { PageHeader } from '@/components/layout/PageHeader';

export default function AllInvoices() {
  const invoices = useAppStore((s) => s.invoices);
  const setInvoices = useAppStore((s) => s.setInvoices);
  // Skip loading skeleton if invoices are already cached in the store
  const [loading, setLoading] = useState(invoices.length === 0);
  const location = useLocation();
  const setExportOpen = useShellStore((s) => s.setExportOpen);
  const isMobile = useIsMobile();

  // Support Gmail import: navigate('/invoices', { state: { pdf_path, pdf_name } })
  const importState = location.state as { pdf_path?: string; pdf_name?: string } | null;
  const [dialogOpen, setDialogOpen] = useState(() => !!importState?.pdf_path);
  const [importPdfPath, setImportPdfPath] = useState<string | undefined>(importState?.pdf_path);
  const [importPdfName, setImportPdfName] = useState<string | undefined>(importState?.pdf_name);

  useEffect(() => {
    if (importState?.pdf_path) {
      setImportPdfPath(importState.pdf_path);
      setImportPdfName(importState.pdf_name);
      setDialogOpen(true);
      // Clear state so refresh doesn't re-open
      window.history.replaceState({}, '');
    }
  }, [importState?.pdf_path]);

  useEffect(() => {
    getAllInvoices()
      .then((data) => { setInvoices(data); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Belege"
        actions={
          invoices.length > 0 ? (
            isMobile ? (
              <Button variant="ghost" size="icon" onClick={() => setExportOpen(true)} aria-label="Exportieren">
                <Download className="h-5 w-5" />
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setExportOpen(true)}>
                <Download className="h-4 w-4" />
                Exportieren
              </Button>
            )
          ) : undefined
        }
      />

      {invoices.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-24 text-center">
          <FileText className="h-8 w-8 text-muted-foreground" strokeWidth={1.5} />
          <div className="space-y-1">
            <p className="text-base font-semibold">Noch keine Belege</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Füge eine Rechnung als PDF oder Foto hinzu. Datum, Betrag und Kategorie werden ausgelesen – du prüfst nur noch.
            </p>
          </div>
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            Beleg hinzufügen
          </Button>
        </div>
      ) : (
        <div data-tutorial="invoices-table">
          <InvoiceTable invoices={invoices} showYearFilter={true} />
        </div>
      )}

      <NewInvoiceDialog
        open={dialogOpen}
        onClose={() => { setDialogOpen(false); setImportPdfPath(undefined); }}
        initialPdfPath={importPdfPath}
        initialPdfName={importPdfName}
      />
    </div>
  );
}
