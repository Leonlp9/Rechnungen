import { useState } from 'react';
import {
  useListsStore,
  newListId,
  defaultTodoData,
  defaultKanbanData,
  defaultPinboardData,
  type AppList,
  type ListType,
  type TodoListData,
  type KanbanListData,
  type PinboardData,
} from '@/store/listsStore';
import { NewListDialog } from '@/components/lists/NewListDialog';
import { TodoList } from '@/components/lists/TodoList';
import { KanbanBoard } from '@/components/lists/KanbanBoard';
import { Pinboard } from '@/components/lists/Pinboard';
import { Button } from '@/components/ui/button';
import { Plus, Trash2, CheckSquare, Kanban, StickyNote, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/useIsMobile';
import { ListGroup, ListRow } from '@/components/ui/list-group';
import { EmptyState } from '@/components/ui/page';
import { ConfirmDialog } from '@/components/lists/ConfirmDialog';

const TYPE_ICON: Record<ListType, React.ReactNode> = {
  todo: <CheckSquare className="h-4 w-4 shrink-0" />,
  kanban: <Kanban className="h-4 w-4 shrink-0" />,
  pinboard: <StickyNote className="h-4 w-4 shrink-0" />,
};

const TYPE_LABEL: Record<ListType, string> = {
  todo: 'Aufgaben',
  kanban: 'Kanban',
  pinboard: 'Pinnwand',
};

export default function ListsPage() {
  const { lists, addList, updateList, deleteList, renameList } = useListsStore();
  const [selectedId, setSelectedId] = useState<string | null>(lists[0]?.id ?? null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [loeschen, setLoeschen] = useState<AppList | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const isMobile = useIsMobile();

  const selected = lists.find((l) => l.id === selectedId) ?? null;

  const handleCreate = (name: string, type: ListType) => {
    const dataMap = {
      todo: defaultTodoData(),
      kanban: defaultKanbanData(),
      pinboard: defaultPinboardData(),
    };
    const list: AppList = {
      id: newListId(),
      name,
      type,
      createdAt: new Date().toISOString(),
      data: dataMap[type],
    };
    addList(list);
    setSelectedId(list.id);
    setDialogOpen(false);
  };

  const handleDataChange = (id: string, newData: TodoListData | KanbanListData | PinboardData) => {
    updateList(id, { data: newData });
  };

  const listBody = selected && (
    selected.type === 'todo' ? (
      <TodoList
        data={selected.data as TodoListData}
        onChange={(d) => handleDataChange(selected.id, d)}
        listName={selected.name}
      />
    ) : selected.type === 'kanban' ? (
      <KanbanBoard
        data={selected.data as KanbanListData}
        onChange={(d) => handleDataChange(selected.id, d)}
        listName={selected.name}
      />
    ) : (
      <Pinboard
        data={selected.data as PinboardData}
        onChange={(d) => handleDataChange(selected.id, d)}
        listName={selected.name}
      />
    )
  );

  // ── Handy ──
  // Eine 208 px breite Seitenspalte neben dem Inhalt lässt auf einem Handy
  // für beides zu wenig Platz. Deshalb wie in den Einstellungen: erst die
  // Übersicht, dann die Liste selbst über die volle Breite.
  if (isMobile) {
    if (!selectedId || !selected) {
      return (
        <div
          className="h-full overflow-y-auto px-4 pt-3"
          style={{ paddingBottom: 'var(--app-main-pb, 2rem)' }}
        >
          <div className="mb-5 flex items-start gap-3">
            <h1 className="min-w-0 flex-1 truncate text-[34px] leading-tight font-bold tracking-tight">Listen</h1>
            <Button size="icon" className="mt-1 shrink-0" onClick={() => setDialogOpen(true)} aria-label="Neue Liste">
              <Plus className="h-5 w-5" />
            </Button>
          </div>

          {lists.length === 0 ? (
            <ListGroup footer="To-do-Listen, Kanban-Boards und Pinnwände liegen nur auf diesem Gerät.">
              <ListRow icon={<CheckSquare />} label="Noch keine Listen" hint="Mit + oben rechts anlegen" noChevron />
            </ListGroup>
          ) : (
            <ListGroup>
              {lists.map((l) => (
                <div key={l.id} className="flex w-full items-stretch">
                  <button
                    type="button"
                    onClick={() => setSelectedId(l.id)}
                    className="flex min-w-0 flex-1 items-stretch text-left active:bg-accent"
                  >
                    <span
                      data-tint={l.type === 'todo' ? 'blue' : l.type === 'kanban' ? 'purple' : 'orange'}
                      className="my-[7px] ml-4 flex h-[29px] w-[29px] shrink-0 items-center justify-center rounded-[8px] bg-muted text-muted-foreground"
                    >
                      {TYPE_ICON[l.type]}
                    </span>
                    <span data-row-body className="ml-3 flex min-h-[44px] min-w-0 flex-1 items-center gap-2 border-b border-border py-2 pr-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] leading-tight">{l.name}</span>
                        <span className="mt-0.5 block text-[13px] text-muted-foreground">{TYPE_LABEL[l.type]}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteList(l.id)}
                    aria-label={`${l.name} löschen`}
                    className="flex shrink-0 items-center active:opacity-60"
                  >
                    <span data-row-body className="flex h-full items-center border-b border-border pr-4 pl-1 text-destructive">
                      <Trash2 className="h-[18px] w-[18px]" />
                    </span>
                  </button>
                </div>
              ))}
            </ListGroup>
          )}

          <NewListDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onCreate={handleCreate} />
        </div>
      );
    }

    return (
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-2">
          <button
            onClick={() => setSelectedId(null)}
            className="-ml-1 flex h-9 shrink-0 items-center gap-0.5 rounded-md pr-2 pl-1 text-[17px] text-primary active:opacity-60"
          >
            <ChevronLeft className="h-5 w-5" />
            Listen
          </button>
          <span className="min-w-0 flex-1 truncate px-1 text-center text-[17px] font-semibold">{selected.name}</span>
          <span className="w-[5.5rem] shrink-0" aria-hidden />
        </div>
        {/* Das Board endet über der schwebenden Leiste, statt darunter
            weiterzulaufen – sonst liegen Karten und Notizen dahinter. */}
        <div
          className="min-h-0 flex-1 overflow-hidden"
          style={{ paddingBottom: 'var(--app-main-pb, 0px)' }}
        >
          {listBody}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full overflow-hidden">
      {/* ── Linke Spalte: alle Listen ── */}
      <div
        className={cn(
          'flex shrink-0 flex-col overflow-hidden border-r border-border',
          panelOpen ? 'w-60' : 'w-11',
        )}
      >
        <div className={cn('flex h-14 shrink-0 items-center border-b border-border', panelOpen ? 'gap-1 pr-2 pl-4' : 'justify-center')}>
          {panelOpen && <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">Listen</h1>}
          {panelOpen && (
            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              title="Neue Liste"
              aria-label="Neue Liste"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title={panelOpen ? 'Spalte einklappen' : 'Spalte ausklappen'}
            aria-label={panelOpen ? 'Spalte einklappen' : 'Spalte ausklappen'}
            onClick={() => setPanelOpen((o) => !o)}
          >
            {panelOpen ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        </div>

        <div className={cn('flex-1 space-y-0.5 overflow-y-auto p-2', !panelOpen && 'hidden')}>
          {lists.length === 0 && (
            <p className="px-2 pt-3 text-[13px] text-muted-foreground">Noch keine Liste.</p>
          )}
          {lists.map((l) => (
            <div
              key={l.id}
              className={cn(
                'group flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors',
                selectedId === l.id ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
              onClick={() => setSelectedId(l.id)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setRenamingId(l.id);
                setRenameValue(l.name);
              }}
              title={`${TYPE_LABEL[l.type]} – Doppelklick zum Umbenennen`}
            >
              {TYPE_ICON[l.type]}
              {renamingId === l.id ? (
                <input
                  autoFocus
                  className="h-7 min-w-0 flex-1 rounded border border-primary bg-background px-1.5 text-sm outline-none"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { renameList(l.id, renameValue.trim() || l.name); setRenamingId(null); }
                    if (e.key === 'Escape') setRenamingId(null);
                  }}
                  onBlur={() => { renameList(l.id, renameValue.trim() || l.name); setRenamingId(null); }}
                />
              ) : (
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
              )}
              <button
                type="button"
                className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive group-hover:flex"
                title="Liste löschen"
                aria-label={`${l.name} löschen`}
                onClick={(e) => {
                  e.stopPropagation();
                  setLoeschen(l);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* ── Main content ── */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {!selected ? (
          <div className="flex h-full items-center justify-center">
            <EmptyState
              icon={<CheckSquare />}
              title={lists.length === 0 ? 'Noch keine Liste' : 'Keine Liste gewählt'}
              text="Aufgaben, ein Kanban-Brett oder eine Pinnwand für Notizen."
              action={<Button onClick={() => setDialogOpen(true)}><Plus className="h-4 w-4" />Neue Liste</Button>}
            />
          </div>
        ) : selected.type === 'todo' ? (
          <TodoList
            data={selected.data as TodoListData}
            onChange={(d) => handleDataChange(selected.id, d)}
            listName={selected.name}
          />
        ) : selected.type === 'kanban' ? (
          <KanbanBoard
            data={selected.data as KanbanListData}
            onChange={(d) => handleDataChange(selected.id, d)}
            listName={selected.name}
          />
        ) : (
          <Pinboard
            data={selected.data as PinboardData}
            onChange={(d) => handleDataChange(selected.id, d)}
            listName={selected.name}
          />
        )}
      </div>

      <NewListDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreate={handleCreate}
      />
      {/* Vorher verschwand eine Liste beim ersten Klick auf den Papierkorb. */}
      <ConfirmDialog
        open={loeschen !== null}
        title="Liste löschen?"
        description={loeschen ? `„${loeschen.name}“ wird mit allen Einträgen gelöscht.` : ''}
        onConfirm={() => {
          if (!loeschen) return;
          deleteList(loeschen.id);
          if (selectedId === loeschen.id) setSelectedId(lists.find((x) => x.id !== loeschen.id)?.id ?? null);
          setLoeschen(null);
        }}
        onCancel={() => setLoeschen(null)}
      />
    </div>
  );
}


