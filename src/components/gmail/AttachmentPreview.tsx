import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';

interface Props {
  filename: string;
  base64: string;
  mimeType: string;
  onClose: () => void;
}

/** Bildformate, die als Bild angezeigt werden. SVG fehlt bewusst – es kann Skripte enthalten. */
const BILDTYPEN = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp'];

export function AttachmentPreview({ filename, base64, mimeType, onClose }: Props) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [art, setArt] = useState<'pdf' | 'bild' | 'andere'>('andere');

  useEffect(() => {
    // Convert base64 → Blob → object URL
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    // Was die Datei IST, entscheidet ihr Inhalt, nicht die Angabe in der
    // Mail. Vorher wurde der Typ aus der Mail übernommen: Ein Anhang
    // „Rechnung.pdf" mit dem Typ text/html lief dann als Webseite im Fenster
    // der App – mit Zugriff auf alles, was die App darf.
    const kopf = String.fromCharCode(...bytes.slice(0, 5));
    const echtesPdf = kopf === '%PDF-';
    const bildtyp = BILDTYPEN.includes(mimeType.toLowerCase()) ? mimeType.toLowerCase() : null;
    setArt(echtesPdf ? 'pdf' : bildtyp ? 'bild' : 'andere');
    const blob = new Blob([bytes], {
      type: echtesPdf ? 'application/pdf' : bildtyp ?? 'application/octet-stream',
    });
    const url = URL.createObjectURL(blob);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [base64, mimeType]);

  const isPdf = art === 'pdf';
  const isImage = art === 'bild';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="flex h-[90vh] w-[90vw] max-w-5xl flex-col rounded-xl border border-border bg-background shadow-2xl">
        {/* Titlebar */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <span className="truncate text-sm font-medium">{filename}</span>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-hidden">
          {!objectUrl ? (
            <div className="flex h-full items-center justify-center text-muted-foreground text-sm">
              Lade Vorschau…
            </div>
          ) : isPdf ? (
            <iframe
              src={objectUrl}
              className="h-full w-full border-0"
              title={filename}
            />
          ) : isImage ? (
            <div className="flex h-full items-center justify-center overflow-auto p-4">
              <img src={objectUrl} alt={filename} className="max-h-full max-w-full object-contain" />
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-4 text-muted-foreground">
              <p className="text-sm">Keine Vorschau für diesen Dateityp verfügbar.</p>
              <a
                href={objectUrl}
                download={filename}
                className="text-sm text-primary underline"
              >
                Datei herunterladen
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

