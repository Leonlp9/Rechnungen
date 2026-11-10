import { useEffect, useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { customers } from '@/lib/db';
import type { Customer } from '@/lib/db';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, Page, Panel } from '@/components/ui/page';
import { Field, Textarea } from '@/components/ui/field';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { ListGroup, ListRow } from '@/components/ui/list-group';
import { FormGroup, FormRow, FormFullRow, FIELD } from '@/components/ui/form-list';
import { PageHeader } from '@/components/layout/PageHeader';
import { SearchField } from '@/components/ui/search-field';
import { useIsMobile } from '@/hooks/useIsMobile';
import { toast } from 'sonner';
import { FilePlus2, Plus, Users, Trash2 } from 'lucide-react';
import { useAppStore } from '@/store';
import { fmtCurrency } from '@/lib/utils';

export default function CustomersPage() {
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const invoices = useAppStore((s) => s.invoices);
  const privacyMode = useAppStore((s) => s.privacyMode);
  const isMobile = useIsMobile();
  const navigate = useNavigate();

  // Umsatz pro Kunde aggregieren (Einnahmen, die den Kundennamen als Partner haben)
  const revenueByName = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of invoices) {
      if (inv.type !== 'einnahme') continue;
      const key = inv.partner.trim().toLowerCase();
      map.set(key, (map.get(key) ?? 0) + inv.brutto);
    }
    return map;
  }, [invoices]);

  const reload = () => customers.getAll().then(setAllCustomers).finally(() => setLoading(false));
  // dataVersion: nach einem Cloud-Sync neu laden, ohne Seitenwechsel
  const dataVersion = useAppStore((s) => s.dataVersion);
  useEffect(() => { reload(); }, [dataVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = allCustomers.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    (c.email ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (c.customer_number ?? '').toLowerCase().includes(search.toLowerCase())
  );

  const handleSave = async (data: Partial<Customer>) => {
    if (editing) {
      await customers.update(editing.id, data);
      toast.success('Kunde gespeichert');
    } else {
      const number = await customers.generateNextNumber();
      await customers.save({ name: data.name!, customer_number: number, country: data.country || 'DE', payment_days: data.payment_days ?? 14, ...data });
      toast.success('Kunde angelegt');
    }
    await reload();
    setShowForm(false);
  };

  const handleDelete = async (c: Customer) => {
    await customers.delete(c.id);
    await reload();
    setShowForm(false);
    toast.success('Kunde gelöscht');
  };

  const formModal = (
    <ResponsiveModal
      open={showForm}
      onClose={() => setShowForm(false)}
      title={editing ? 'Kunde bearbeiten' : 'Neuer Kunde'}
    >
      <CustomerForm
        initial={editing}
        onSave={handleSave}
        onDelete={editing ? () => handleDelete(editing) : undefined}
      />
    </ResponsiveModal>
  );

  // ── Handy ──
  // Karten mit je fünf Zeilen Kleingedrucktem passten dreimal auf den
  // Bildschirm. Als Liste sieht man zwölf Kunden auf einen Blick – die
  // Einzelheiten stehen im Formular, das ohnehin nur einen Tipper entfernt ist.
  if (isMobile) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Kunden"
          subtitle={allCustomers.length > 0 ? `${allCustomers.length} im Kundenstamm` : undefined}
          actions={
            <Button size="icon" onClick={() => { setEditing(null); setShowForm(true); }} aria-label="Neuer Kunde">
              <Plus className="h-5 w-5" />
            </Button>
          }
        />

        <SearchField value={search} onChange={setSearch} placeholder="Kunden suchen" />

        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Lade …</p>
        ) : filtered.length === 0 ? (
          <ListGroup>
            <ListRow
              icon={<Users />}
              label={search ? 'Keine Treffer' : 'Noch keine Kunden'}
              hint={search ? undefined : 'Mit + oben rechts anlegen'}
              noChevron
            />
          </ListGroup>
        ) : (
          <ListGroup footer="Tippe einen Kunden an, um ihn zu bearbeiten.">
            {filtered.map((c) => {
              const revenue = revenueByName.get(c.name.trim().toLowerCase()) ?? 0;
              const place = [c.zip, c.city].filter(Boolean).join(' ');
              return (
                <ListRow
                  key={c.id}
                  label={c.name}
                  hint={[c.email, place, c.customer_number].filter(Boolean).join(' · ') || undefined}
                  value={revenue > 0 ? fmtCurrency(revenue, privacyMode) : undefined}
                  onClick={() => { setEditing(c); setShowForm(true); }}
                />
              );
            })}
          </ListGroup>
        )}

        {formModal}
      </div>
    );
  }

  // ── Desktop ──
  // Eine Tabelle statt Karten: Kunden vergleicht man in Spalten (Ort, Umsatz),
  // und zwölf Zeilen passen dorthin, wo vorher sechs Karten standen. Ein Klick
  // auf die Zeile öffnet den Kunden; die Rechnung dazu ist einen Klick entfernt.
  return (
    <Page width="wide" className="space-y-4 md:space-y-4">
      <PageHeader
        title="Kunden"
        actions={
          <Button onClick={() => { setEditing(null); setShowForm(true); }}>
            <Plus className="h-4 w-4" />Neuer Kunde
          </Button>
        }
      />

      {allCustomers.length > 0 && (
        <Input placeholder="Kunden durchsuchen" value={search} onChange={(e) => setSearch(e.target.value)} className="w-64" />
      )}

      <Panel>
        {loading ? (
          <p className="py-12 text-center text-sm text-muted-foreground">Lade …</p>
        ) : allCustomers.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title="Noch keine Kunden"
            text="Leg einen Kunden an, dann füllt sich beim Rechnungschreiben die Anschrift von selbst."
            action={<Button onClick={() => { setEditing(null); setShowForm(true); }}><Plus className="h-4 w-4" />Neuer Kunde</Button>}
          />
        ) : filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">Kein Kunde passt zu „{search}“.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Ort</TableHead>
                <TableHead>Kontakt</TableHead>
                <TableHead className="text-right">Zahlungsziel</TableHead>
                <TableHead className="text-right">Umsatz</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((c) => {
                const revenue = revenueByName.get(c.name.trim().toLowerCase()) ?? 0;
                return (
                  <TableRow key={c.id} className="group cursor-pointer" onClick={() => { setEditing(c); setShowForm(true); }}>
                    <TableCell>
                      <div className="font-medium">{c.name}</div>
                      {c.customer_number && <div className="text-[13px] text-muted-foreground">{c.customer_number}</div>}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{[c.zip, c.city].filter(Boolean).join(' ') || '—'}</TableCell>
                    <TableCell className="text-muted-foreground">{c.email || c.phone || '—'}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{c.payment_days} Tage</TableCell>
                    <TableCell className="text-right">{revenue > 0 ? fmtCurrency(revenue, privacyMode) : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="py-0 text-right" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon"
                        title={`Rechnung an ${c.name} schreiben`}
                        aria-label={`Rechnung an ${c.name} schreiben`}
                        className="text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                        onClick={() => navigate(`/write-invoice?kunde=${encodeURIComponent(c.id)}`)}
                      >
                        <FilePlus2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Panel>

      {formModal}
    </Page>
  );
}

function CustomerForm({
  initial,
  onSave,
  onDelete,
}: {
  initial: Customer | null;
  onSave: (data: Partial<Customer>) => Promise<void>;
  onDelete?: () => void;
}) {
  const isMobile = useIsMobile();
  const [name, setName] = useState(initial?.name ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [street, setStreet] = useState(initial?.street ?? '');
  const [zip, setZip] = useState(initial?.zip ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [taxId, setTaxId] = useState(initial?.tax_id ?? '');
  const [paymentDays, setPaymentDays] = useState(String(initial?.payment_days ?? 14));
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [loeschenOffen, setLoeschenOffen] = useState(false);

  const handleSubmit = async () => {
    if (!name.trim()) { toast.error('Bitte einen Namen eintragen.'); return; }
    setSaving(true);
    try {
      await onSave({ name, email: email || undefined, phone: phone || undefined, street: street || undefined, zip: zip || undefined, city: city || undefined, tax_id: taxId || undefined, payment_days: parseInt(paymentDays) || 14, notes: notes || undefined });
    } finally { setSaving(false); }
  };

  // ── Handy: Beschriftung links, Eingabe rechts ──
  if (isMobile) {
    return (
      <div className="space-y-6">
        <FormGroup title="Kunde">
          <FormRow label="Name">
            <input value={name} onChange={e => setName(e.target.value)} className={FIELD} placeholder="Firma oder Person" />
          </FormRow>
          <FormRow label="E-Mail">
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} className={FIELD} placeholder="optional" />
          </FormRow>
          <FormRow label="Telefon">
            <input value={phone} onChange={e => setPhone(e.target.value)} className={FIELD} placeholder="optional" />
          </FormRow>
        </FormGroup>

        <FormGroup title="Anschrift">
          <FormRow label="Straße">
            <input value={street} onChange={e => setStreet(e.target.value)} className={FIELD} placeholder="optional" />
          </FormRow>
          <FormRow label="PLZ">
            <input value={zip} onChange={e => setZip(e.target.value)} className={FIELD} placeholder="optional" />
          </FormRow>
          <FormRow label="Stadt">
            <input value={city} onChange={e => setCity(e.target.value)} className={FIELD} placeholder="optional" />
          </FormRow>
        </FormGroup>

        <FormGroup title="Rechnung" footer="Das Zahlungsziel wird beim Schreiben einer Rechnung vorgeschlagen.">
          <FormRow label="USt-IdNr.">
            <input value={taxId} onChange={e => setTaxId(e.target.value)} className={FIELD} placeholder="optional" />
          </FormRow>
          <FormRow label="Zahlungsziel">
            <input type="number" value={paymentDays} onChange={e => setPaymentDays(e.target.value)} className={FIELD} />
          </FormRow>
        </FormGroup>

        <FormGroup title="Notizen">
          <FormFullRow>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={3}
              placeholder="Optionale Notiz"
              className="w-full resize-none bg-transparent text-[17px] outline-none placeholder:text-muted-foreground"
            />
          </FormFullRow>
        </FormGroup>

        <Button onClick={handleSubmit} disabled={saving} className="h-[50px] w-full text-[17px] font-semibold">
          {saving ? 'Speichere …' : (initial ? 'Aktualisieren' : 'Kunde anlegen')}
        </Button>

        {onDelete && (
          <ListGroup>
            <ListRow tint="red" icon={<Trash2 />} label="Kunde löschen" destructive noChevron onClick={onDelete} />
          </ListGroup>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Field label="Name oder Firma"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!initial} /></Field>
      <Field label="Straße und Hausnummer"><Input value={street} onChange={(e) => setStreet(e.target.value)} /></Field>
      <div className="grid grid-cols-[7rem_1fr] gap-3">
        <Field label="PLZ"><Input value={zip} onChange={(e) => setZip(e.target.value)} /></Field>
        <Field label="Ort"><Input value={city} onChange={(e) => setCity(e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="E-Mail" optional><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Telefon" optional><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="USt-IdNr." optional hint="Nur bei Geschäftskunden im EU-Ausland nötig.">
          <Input value={taxId} onChange={(e) => setTaxId(e.target.value)} />
        </Field>
        <Field label="Zahlungsziel in Tagen">
          <Input type="number" min={0} value={paymentDays} onChange={(e) => setPaymentDays(e.target.value)} />
        </Field>
      </div>
      <Field label="Notiz" optional><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} /></Field>
      <div className="flex items-center gap-2 pt-1">
        {onDelete && (
          <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setLoeschenOffen(true)}>
            <Trash2 className="h-4 w-4" />Löschen
          </Button>
        )}
        <Button onClick={handleSubmit} disabled={saving} className="ml-auto min-w-28">
          {saving ? 'Speichere …' : initial ? 'Speichern' : 'Kunde anlegen'}
        </Button>
      </div>
      <ConfirmDialog
        open={loeschenOffen}
        title={`„${initial?.name ?? ''}“ löschen?`}
        description="Der Kunde verschwindet aus dem Kundenstamm. Bereits geschriebene Rechnungen und Belege bleiben erhalten."
        confirmLabel="Löschen"
        cancelLabel="Abbrechen"
        destructive
        onConfirm={() => { setLoeschenOffen(false); onDelete?.(); }}
        onCancel={() => setLoeschenOffen(false)}
      />
    </div>
  );
}
