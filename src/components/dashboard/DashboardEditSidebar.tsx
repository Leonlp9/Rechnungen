import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import React, { useState, useMemo } from 'react';
import type { NodeType, ElementType } from '@/types/dashboard';
import { cn } from '@/lib/utils';
import { RotateCcw, X, Search, Eye } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { DashboardElementNode } from './DashboardElementNode';
import { ALL_ITEMS, itemsFor, type SidebarItemDef } from './elementCatalog';
import { useAppStore } from '@/store';

// ─── Sidebar Draggable Item ──────────────────────────────────────────────────

interface SidebarItemProps {
  type: NodeType;
  label: string;
  icon: React.ReactNode;
  description?: string;
  onPreview?: (type: NodeType) => void;
}

function SidebarDraggableItem({ type, label, icon, description, onPreview }: SidebarItemProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `sidebar-${type}`,
    data: { source: 'sidebar', elementType: type },
  });

  const pointerStart = React.useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent) => {
    pointerStart.current = { x: e.clientX, y: e.clientY };
    listeners?.onPointerDown?.(e as any);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (pointerStart.current && !type.startsWith('grid-') && onPreview) {
      const dx = Math.abs(e.clientX - pointerStart.current.x);
      const dy = Math.abs(e.clientY - pointerStart.current.y);
      if (dx < 5 && dy < 5) {
        onPreview(type);
      }
    }
    pointerStart.current = null;
  };

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={cn(
        'group flex cursor-grab touch-none items-center gap-3 bg-card px-3 py-2.5 transition-colors select-none hover:bg-muted/50 active:cursor-grabbing',
        isDragging && 'shadow-lg ring-2 ring-primary',
      )}
    >
      <span className="shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{label}</div>
        {description && (
          <div className="truncate text-xs text-muted-foreground" title={description}>{description}</div>
        )}
      </div>
      {onPreview && !type.startsWith('grid-') && <Eye className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />}
    </div>
  );
}

// ─── Section ─────────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h4 className="text-sm font-semibold">{title}</h4>
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">{children}</div>
    </section>
  );
}

// ─── Sidebar Component ───────────────────────────────────────────────────────


interface DashboardEditSidebarProps {
  onClose: () => void;
  onReset: () => void;
}

// ─── Statische Element-Liste (außerhalb der Komponente, damit kein Re-Create beim Render) ──


export function DashboardEditSidebar({ onClose, onReset }: DashboardEditSidebarProps) {
  const [search, setSearch] = useState('');
  const [previewType, setPreviewType] = useState<ElementType | null>(null);

  const rechtsform = useAppStore((s) => s.rechtsform);

  const filtered = useMemo(() => {
    // Bausteine, die einen Betrieb voraussetzen, tauchen für Angestellte
    // gar nicht erst auf.
    const verfuegbar = itemsFor(rechtsform, ALL_ITEMS);
    const q = search.trim().toLowerCase();
    if (!q) return verfuegbar;
    return verfuegbar.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q),
    );
  }, [search, rechtsform]);

  // Group filtered items by section
  const sections = useMemo(() => {
    const map = new Map<string, SidebarItemDef[]>();
    for (const item of filtered) {
      if (!map.has(item.section)) map.set(item.section, []);
      map.get(item.section)!.push(item);
    }
    return map;
  }, [filtered]);

  return (
    <>
    <div className="w-72 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b flex-shrink-0">
        <div>
          <h3 className="font-semibold text-sm">Tafel anpassen</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Auf die Tafel ziehen, anklicken zeigt eine Vorschau</p>
        </div>
        <button
          onClick={onClose}
          className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Search */}
      <div className="px-3 pt-3 pb-1 flex-shrink-0">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Suchen"
            className="pl-8"
          />
        </div>
      </div>

      {/* Palette – scrollable */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-6">
        {sections.size === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6">Nichts gefunden.</p>
        ) : (
          Array.from(sections.entries()).map(([sectionTitle, items]) => (
            <Section key={sectionTitle} title={sectionTitle}>
              {items.map((item) => (
                <SidebarDraggableItem
                  key={item.type}
                  {...item}
                  onPreview={(t) => setPreviewType(t as ElementType)}
                />
              ))}
            </Section>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t flex-shrink-0">
        <Button
          variant="outline"
          size="sm"
          className="w-full gap-2 text-muted-foreground"
          onClick={onReset}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Auf Standard zurücksetzen
        </Button>
      </div>
    </div>

    {/* Preview Dialog */}
    <Dialog open={previewType !== null} onOpenChange={(open) => { if (!open) setPreviewType(null); }}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto p-6">
        <DialogTitle>Vorschau</DialogTitle>
        {previewType && (
          <div className="flex min-h-[200px] flex-col">
            <DashboardElementNode type={previewType} />
          </div>
        )}
      </DialogContent>
    </Dialog>
    </>
  );
}
