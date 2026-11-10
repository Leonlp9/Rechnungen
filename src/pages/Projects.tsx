import { useState } from 'react';
import { nurText } from '@/lib/sicheresHtml';
import { EmptyState, Page, Panel } from '@/components/ui/page';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { projects } from '@/lib/db';
import { queryKeys } from '@/lib/queryKeys';
import type { Project } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DialogFooter } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { FolderKanban, Plus, Trash2, ChevronRight } from 'lucide-react';
import { useAppStore } from '@/store';
import { cn, fmtCurrency } from '@/lib/utils';
import { useIsMobile } from '@/hooks/useIsMobile';
import { PageHeader } from '@/components/layout/PageHeader';
import { ListGroup, ListRow } from '@/components/ui/list-group';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { FormGroup, FormFullRow } from '@/components/ui/form-list';

export default function ProjectsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const invoices = useAppStore((s) => s.invoices);
  const privacyMode = useAppStore((s) => s.privacyMode);
  const isMobile = useIsMobile();

  const { data: projectList = [], isLoading } = useQuery<Project[]>({
    queryKey: queryKeys.projects.all,
    queryFn: () => projects.getAll(),
    staleTime: 30_000,
  });

  const statsById = projectList.reduce<Record<string, { count: number; total: number }>>(
      (acc, p) => {
        const projectInvoices = invoices.filter((inv) => inv.project_id === p.id);
        acc[p.id] = {
          count: projectInvoices.length,
          total: projectInvoices.reduce((s, inv) => {
            if (inv.type === 'ausgabe') return s - inv.brutto;
            if (inv.type === 'einnahme') return s + inv.brutto;
            return s;
          }, 0),
        };
        return acc;
      },
      {},
  );

  const handleCreate = async () => {
    const title = newTitle.trim();
    if (!title) return;
    setCreating(true);
    try {
      const project = await projects.create(title);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      toast.success(`Projekt „${title}" erstellt`);
      setCreateOpen(false);
      navigate(`/projects/${project.id}`);
    } catch (e) {
      toast.error('Fehler beim Erstellen: ' + String(e));
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    try {
      await projects.delete(deletingId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all });
      toast.success('Projekt gelöscht');
    } catch (e) {
      toast.error('Fehler beim Löschen: ' + String(e));
    } finally {
      setDeletingId(null);
    }
  };

  // Beschreibung kommt als HTML aus dem Editor – für die Listenzeile reicht
  // der reine Text, sonst stünden dort Auszeichnungen mitten im Satz.
  const plainText = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

  const createModal = (
    <ResponsiveModal
      open={createOpen}
      onClose={() => setCreateOpen(false)}
      title="Neues Projekt"
      desktopClassName="max-w-sm"
    >
      {isMobile ? (
        <div className="space-y-6">
          <FormGroup footer="Rechnungen lassen sich später einem Projekt zuordnen.">
            <FormFullRow>
              <input
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="z. B. Website-Relaunch 2026"
                onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
                className="w-full bg-transparent text-[17px] outline-none placeholder:text-muted-foreground"
              />
            </FormFullRow>
          </FormGroup>
          <Button
            onClick={handleCreate}
            disabled={creating || !newTitle.trim()}
            className="h-[50px] w-full text-[17px] font-semibold"
          >
            Projekt erstellen
          </Button>
        </div>
      ) : (
        <>
          <div className="space-y-2 py-1">
            <Label>Projektname</Label>
            <Input
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="z. B. Website-Relaunch 2026"
              onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              Abbrechen
            </Button>
            <Button onClick={handleCreate} disabled={creating || !newTitle.trim()}>
              Erstellen
            </Button>
          </DialogFooter>
        </>
      )}
    </ResponsiveModal>
  );

  const deleteConfirm = (
    <AlertDialog open={!!deletingId} onOpenChange={(o) => { if (!o) setDeletingId(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Projekt löschen?</AlertDialogTitle>
          <AlertDialogDescription>
            Das Projekt wird gelöscht. Die verknüpften Rechnungen bleiben erhalten, verlieren aber die Projektzuordnung.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleDelete}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            Löschen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  // ── Handy ──
  if (isMobile) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Projekte"
          subtitle={projectList.length > 0 ? `${projectList.length} angelegt` : undefined}
          actions={
            <Button size="icon" onClick={() => { setNewTitle(''); setCreateOpen(true); }} aria-label="Neues Projekt">
              <Plus className="h-5 w-5" />
            </Button>
          }
        />

        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Lade …</p>
        ) : projectList.length === 0 ? (
          <ListGroup footer="Projekte bündeln Rechnungen, damit die Gesamtkosten sichtbar bleiben.">
            <ListRow
              icon={<FolderKanban />}
              label="Noch keine Projekte"
              hint="Mit + oben rechts anlegen"
              noChevron
            />
          </ListGroup>
        ) : (
          <ListGroup>
            {projectList.map((project) => {
              const stats = statsById[project.id] ?? { count: 0, total: 0 };
              const desc = project.description ? plainText(project.description) : '';
              return (
                <div key={project.id} className="flex w-full items-stretch">
                  <button
                    type="button"
                    onClick={() => navigate(`/projects/${project.id}`)}
                    className="flex min-w-0 flex-1 items-stretch text-left active:bg-accent"
                  >
                    <span
                      data-tint="yellow"
                      className="my-[7px] ml-4 flex h-[29px] w-[29px] shrink-0 items-center justify-center rounded-[8px] bg-muted text-muted-foreground"
                    >
                      <FolderKanban className="h-4 w-4" />
                    </span>
                    <span data-row-body className="ml-3 flex min-h-[44px] min-w-0 flex-1 items-center gap-3 border-b border-border py-2 pr-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] leading-tight">{project.title}</span>
                        <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                          {stats.count} Rechnung{stats.count !== 1 ? 'en' : ''}{desc ? ` · ${desc}` : ''}
                        </span>
                      </span>
                      {stats.total !== 0 && (
                        <span className={`shrink-0 text-[17px] ${stats.total >= 0 ? 'text-positive' : 'text-destructive'}`}>
                          {fmtCurrency(stats.total, privacyMode)}
                        </span>
                      )}
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingId(project.id)}
                    aria-label={`${project.title} löschen`}
                    className="flex shrink-0 items-center active:opacity-60"
                  >
                    <span data-row-body className="flex h-full items-center border-b border-border pr-4 pl-1 text-destructive">
                      <Trash2 className="h-[18px] w-[18px]" />
                    </span>
                  </button>
                </div>
              );
            })}
          </ListGroup>
        )}

        {createModal}
        {deleteConfirm}
      </div>
    );
  }

  // ── Desktop: Liste statt Kachelwand ──
  return (
    <Page width="wide" className="space-y-4 md:space-y-4">
      <PageHeader
        title="Projekte"
        subtitle="Fasst Belege zu einem Vorhaben zusammen – so siehst du, was es gekostet und gebracht hat."
        actions={
          <Button onClick={() => { setNewTitle(''); setCreateOpen(true); }}>
            <Plus className="h-4 w-4" />Neues Projekt
          </Button>
        }
      />

      <Panel>
        {isLoading ? (
          <p className="py-12 text-center text-sm text-muted-foreground">Lade …</p>
        ) : projectList.length === 0 ? (
          <EmptyState
            icon={<FolderKanban />}
            title="Noch keine Projekte"
            text="Leg ein Projekt an und ordne ihm Belege zu – im Beleg selbst oder beim Rechnungschreiben."
            action={<Button onClick={() => { setNewTitle(''); setCreateOpen(true); }}><Plus className="h-4 w-4" />Neues Projekt</Button>}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Projekt</TableHead>
                <TableHead className="text-right">Belege</TableHead>
                <TableHead className="text-right">Ergebnis</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {projectList.map((project) => {
                const stats = statsById[project.id] ?? { count: 0, total: 0 };
                const text = nurText(project.description);
                return (
                  <TableRow key={project.id} className="group cursor-pointer" onClick={() => navigate(`/projects/${project.id}`)}>
                    <TableCell className="max-w-[520px]">
                      <div className="truncate font-medium">{project.title}</div>
                      {text && <div className="truncate text-[13px] text-muted-foreground">{text}</div>}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{stats.count}</TableCell>
                    <TableCell className={cn('text-right font-medium', stats.total > 0 && 'text-positive')}>
                      {stats.count === 0
                        ? <span className="font-normal text-muted-foreground">—</span>
                        : `${stats.total > 0 ? '+' : stats.total < 0 ? '−' : ''}${fmtCurrency(Math.abs(stats.total), privacyMode)}`}
                    </TableCell>
                    <TableCell className="py-0 text-right" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Projekt löschen"
                        aria-label={`Projekt ${project.title} löschen`}
                        className="text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100"
                        onClick={() => setDeletingId(project.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Panel>

      {createModal}
      {deleteConfirm}
    </Page>
  );
}
