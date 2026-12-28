import Database from '@tauri-apps/plugin-sql';
import { convertAmounts, convertWithRate, normalizeCurrency } from '@/lib/currency';

let db: Database | null = null;
// Promise-basiertes Mutex – verhindert Race Conditions bei parallelen Aufrufen
let dbInitPromise: Promise<Database> | null = null;

/**
 * Bei `ALTER TABLE … ADD COLUMN` darf genau ein Fehler vorkommen: dass es die
 * Spalte schon gibt. Vorher wurde JEDER Fehler geschluckt – auch „Datenbank
 * gesperrt" oder ein Schreibfehler. Die Versionsnummer stieg dann trotzdem,
 * die Spalte fehlte für immer, und spätere Schreibvorgänge scheiterten.
 */
function nurWennSpalteSchonDa(e: unknown): void {
  const text = String((e as { message?: string })?.message ?? e).toLowerCase();
  if (text.includes('duplicate column')) return;
  throw e;
}

/** Warum die Datenbank nicht geöffnet werden konnte – für eine sichtbare Meldung beim Start. */
let dbFehler: string | null = null;
export function getDbFehler(): string | null {
  return dbFehler;
}

/**
 * Schreibt alles, was noch im Schreibprotokoll (WAL) steht, in die
 * Datenbankdatei. Nötig vor einer Sicherung: Die kopiert nur die Hauptdatei,
 * und ohne diesen Schritt fehlten ihr die jüngsten Änderungen.
 */
export async function schreibeAllesInDieDatei(): Promise<void> {
  const d = await getDb();
  try {
    await d.select('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch { /* Im Journal-Modus ohne WAL gibt es nichts zu tun. */ }
}

/**
 * Schließt die Verbindung, damit die Datei ersetzt werden kann (Sicherung
 * einspielen). Danach öffnet der nächste Zugriff sie neu.
 */
export async function closeDb(): Promise<void> {
  const d = db;
  if (!d) { dbInitPromise = null; return; }
  try { await d.select('PRAGMA wal_checkpoint(TRUNCATE)'); } catch { /* siehe oben */ }
  try { await d.close(); } catch { /* war schon zu */ }
  db = null;
  dbInitPromise = null;
}

export async function getDb(): Promise<Database> {
  if (db) return db;
  if (!dbInitPromise) {
    dbInitPromise = Database.load('sqlite:rechnungen.db').then(async (instance) => {
      await migrate(instance);
      db = instance;
      return db!;
    }).catch((err) => {
      dbInitPromise = null; // Fehler zurücksetzen, damit erneut versucht werden kann
      dbFehler = String((err as { message?: string })?.message ?? err);
      throw err;
    });
  }
  return dbInitPromise;
}

// ─── Schema-Migrationssystem ──────────────────────────────────────────────────

async function getSchemaVersion(db: Database): Promise<number> {
  await db.execute(`CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL DEFAULT 0)`);
  const rows: { version: number }[] = await db.select('SELECT version FROM schema_version LIMIT 1');
  if (rows.length === 0) {
    await db.execute('INSERT INTO schema_version (version) VALUES (0)');
    return 0;
  }
  return rows[0].version;
}

async function setSchemaVersion(db: Database, version: number): Promise<void> {
  await db.execute('UPDATE schema_version SET version = $1', [version]);
}

const MIGRATIONS: Array<(db: Database) => Promise<void>> = [
  // v0 → v1: Neue Spalten für GoBD-Konformität
  async (db) => {
    const cols = [
      "ALTER TABLE invoices ADD COLUMN is_locked INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE invoices ADD COLUMN pdf_sha256 TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE invoices ADD COLUMN delivery_date TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE invoices ADD COLUMN storno_of TEXT NOT NULL DEFAULT ''",
    ];
    for (const sql of cols) {
      try { await db.execute(sql); } catch (e) { nurWennSpalteSchonDa(e); }
    }
    await db.execute('CREATE INDEX IF NOT EXISTS idx_invoices_year ON invoices(year)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_invoices_type ON invoices(type)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_invoices_category ON invoices(category)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_invoices_partner ON invoices(partner)');
  },
  // v1 → v2: Atomare Rechnungsnummern-Sequenz (GoBD-lückenlos)
  async (db) => {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS invoice_sequences (
        prefix TEXT NOT NULL,
        year INTEGER NOT NULL,
        last_number INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (prefix, year)
      )
    `);
  },
  // v2 → v3: Fahrtenbuch + Kunden-CRM + Audit-Trail Hash-Verkettung
  async (db) => {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS fahrtenbuch (
        id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        datum       TEXT NOT NULL,
        abfahrt     TEXT NOT NULL,
        ziel        TEXT NOT NULL,
        km          REAL NOT NULL,
        zweck       TEXT NOT NULL,
        art         TEXT NOT NULL CHECK(art IN ('dienst', 'privat')),
        kfz_kennz   TEXT NOT NULL DEFAULT '',
        created_at  TEXT DEFAULT (datetime('now'))
      )
    `);
    await db.execute(`
      CREATE TABLE IF NOT EXISTS customers (
        id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        name            TEXT NOT NULL,
        customer_number TEXT UNIQUE,
        email           TEXT,
        phone           TEXT,
        website         TEXT,
        street          TEXT,
        zip             TEXT,
        city            TEXT,
        country         TEXT DEFAULT 'DE',
        tax_id          TEXT,
        payment_days    INTEGER DEFAULT 14,
        notes           TEXT,
        created_at      TEXT DEFAULT (datetime('now')),
        updated_at      TEXT DEFAULT (datetime('now'))
      )
    `);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name)`);
    // Audit-Trail Hash-Verkettung
    for (const col of ['prev_hash TEXT DEFAULT ""', 'entry_hash TEXT DEFAULT ""']) {
      try { await db.execute(`ALTER TABLE audit_log ADD COLUMN ${col}`); } catch (e) { nurWennSpalteSchonDa(e); }
    }
    // Customer link on invoices
    try { await db.execute(`ALTER TABLE invoices ADD COLUMN customer_id TEXT DEFAULT ''`); } catch (e) { nurWennSpalteSchonDa(e); }
  },
  // v3 → v4: Bank-Transaktionen persistieren
  async (db) => {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS bank_transactions (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        transaction_id TEXT NOT NULL,
        booking_date TEXT NOT NULL,
        value_date TEXT NOT NULL DEFAULT '',
        amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'EUR',
        creditor_name TEXT,
        debtor_name TEXT,
        remittance_info TEXT NOT NULL DEFAULT '',
        source_file TEXT,
        matched_invoice_id TEXT,
        import_batch TEXT NOT NULL DEFAULT '',
        created_at TEXT DEFAULT (datetime('now')),
        UNIQUE(transaction_id, booking_date, amount)
      )
    `);
    await db.execute('CREATE INDEX IF NOT EXISTS idx_bank_tx_date ON bank_transactions(booking_date)');
    await db.execute('CREATE INDEX IF NOT EXISTS idx_bank_tx_batch ON bank_transactions(import_batch)');
  },
  // v4 → v5: PDF-Volltext für Offline-Volltextsuche
  async (db) => {
    try { await db.execute("ALTER TABLE invoices ADD COLUMN pdf_text TEXT NOT NULL DEFAULT ''"); } catch (e) { nurWennSpalteSchonDa(e); }
  },
  // v5 → v6: Projekte
  async (db) => {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        links TEXT NOT NULL DEFAULT '[]',
        youtube_url TEXT NOT NULL DEFAULT '',
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      )
    `);
    try { await db.execute("ALTER TABLE invoices ADD COLUMN project_id TEXT NOT NULL DEFAULT ''"); } catch (e) { nurWennSpalteSchonDa(e); }
    await db.execute('CREATE INDEX IF NOT EXISTS idx_invoices_project ON invoices(project_id)');
  },
  // v6 → v7: Nicht steuerbare Gebuehren (fee)
  async (db) => {
    try { await db.execute("ALTER TABLE invoices ADD COLUMN fee REAL NOT NULL DEFAULT 0"); } catch (e) { nurWennSpalteSchonDa(e); }
  },
  // v7 → v8: XRechnung-Archivpfad (E-Rechnungspflicht § 14 UStG ab 2025)
  async (db) => {
    try { await db.execute("ALTER TABLE invoices ADD COLUMN xrechnung_path TEXT NOT NULL DEFAULT ''"); } catch (e) { nurWennSpalteSchonDa(e); }
  },
  // v8 → v9: Koordinaten für Fahrtenbuch (für Kartenansicht)
  async (db) => {
    for (const col of [
      'ALTER TABLE fahrtenbuch ADD COLUMN abfahrt_lat REAL',
      'ALTER TABLE fahrtenbuch ADD COLUMN abfahrt_lon REAL',
      'ALTER TABLE fahrtenbuch ADD COLUMN ziel_lat REAL',
      'ALTER TABLE fahrtenbuch ADD COLUMN ziel_lon REAL',
    ]) {
      try { await db.execute(col); } catch (e) { nurWennSpalteSchonDa(e); }
    }
  },
  // v9 → v10: Kranken- & Pflegeversicherung – Beitragssätze & Zahlungen
  async (db) => {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS krankenkasse_saetze (
        id TEXT PRIMARY KEY,
        gueltig_ab TEXT NOT NULL,
        kv_grundbeitrag_prozent REAL NOT NULL DEFAULT 14.0,
        kv_zusatzbeitrag_prozent REAL NOT NULL DEFAULT 3.65,
        pv_prozent REAL NOT NULL DEFAULT 3.6,
        bemessungsgrundlage_monat REAL NOT NULL DEFAULT 0,
        notiz TEXT NOT NULL DEFAULT '',
        created_at TEXT DEFAULT (datetime('now'))
      )
    `);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_kk_saetze_datum ON krankenkasse_saetze(gueltig_ab)`);
    await db.execute(`
      CREATE TABLE IF NOT EXISTS krankenkasse_zahlungen (
        id TEXT PRIMARY KEY,
        monat TEXT NOT NULL UNIQUE,
        kv_betrag REAL NOT NULL DEFAULT 0,
        pv_betrag REAL NOT NULL DEFAULT 0,
        notiz TEXT NOT NULL DEFAULT '',
        created_at TEXT DEFAULT (datetime('now'))
      )
    `);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_kk_zahlungen_monat ON krankenkasse_zahlungen(monat)`);
  },
  // v10 → v11: Fremdwährungen – Originalbetrag + eingefrorener Stichtagskurs
  async (db) => {
    const cols = [
      'netto_original REAL',
      'ust_original REAL',
      'brutto_original REAL',
      'fee_original REAL',
      "fx_rate REAL NOT NULL DEFAULT 1",
      "fx_date TEXT NOT NULL DEFAULT ''",
      "fx_source TEXT NOT NULL DEFAULT ''",
    ];
    for (const col of cols) {
      try { await db.execute(`ALTER TABLE invoices ADD COLUMN ${col}`); } catch (e) { nurWennSpalteSchonDa(e); }
    }

    await db.execute(`
      CREATE TABLE IF NOT EXISTS fx_rates (
        currency TEXT NOT NULL,
        date TEXT NOT NULL,
        rate REAL NOT NULL,
        rate_date TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'ecb',
        fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (currency, date)
      )
    `);

    // Währungsangaben vereinheitlichen: Leerwerte und Schreibvarianten → EUR
    await db.execute(`UPDATE invoices SET currency = UPPER(TRIM(currency))`);
    await db.execute(`
      UPDATE invoices SET currency = 'EUR'
      WHERE currency IS NULL OR currency = '' OR currency IN ('€', 'EURO', 'EUROS')
    `);

    // Euro-Belege (der Normalfall): Betrag = Originalbetrag, Kurs 1.
    // Damit rechnen sofort alle Auswertungen korrekt weiter – ohne Netzzugriff
    // und ohne dass der Nutzer irgendetwas tun muss.
    await db.execute(`
      UPDATE invoices
         SET netto_original = netto,
             ust_original   = ust,
             brutto_original = brutto,
             fee_original   = fee,
             fx_rate        = 1,
             fx_date        = date,
             fx_source      = 'identity'
       WHERE currency = 'EUR'
    `);

    // Fremdwährungsbelege: Die bisherigen Beträge SIND die Originalbeträge
    // (sie wurden bisher fälschlich als Euro aufsummiert). Sie werden gesichert
    // und als „Umrechnung ausstehend" markiert – ensureCurrencyConversions()
    // holt die Stichtagskurse nach, sobald Netz da ist.
    await db.execute(`
      UPDATE invoices
         SET netto_original = netto,
             ust_original   = ust,
             brutto_original = brutto,
             fee_original   = fee,
             fx_rate        = 0,
             fx_date        = '',
             fx_source      = 'pending'
       WHERE currency <> 'EUR'
    `);

    await db.execute(`CREATE INDEX IF NOT EXISTS idx_invoices_fx_source ON invoices(fx_source)`);
  },
  // v11 → v12: Gehalt für Angestellte
  //
  // Wer angestellt ist, bekommt für sein Gehalt keine Rechnung – es kommt
  // jeden Monat von selbst. Deshalb steht es nicht als Beleg in der Liste,
  // sondern als Angabe: ab wann, wie viel und an welchem Tag. Ändert sich das
  // Gehalt, kommt ein neuer Eintrag dazu; der alte bleibt stehen, damit
  // vergangene Monate richtig bleiben.
  //
  // Einmalzahlungen (13. Gehalt, Bonus, Urlaubsgeld) stehen daneben, weil sie
  // sich nicht wiederholen.
  async (db) => {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS salaries (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        valid_from TEXT NOT NULL,
        employer TEXT NOT NULL DEFAULT '',
        gross REAL NOT NULL DEFAULT 0,
        net REAL NOT NULL DEFAULT 0,
        payday INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    await db.execute('CREATE INDEX IF NOT EXISTS idx_salaries_from ON salaries(valid_from)');

    await db.execute(`
      CREATE TABLE IF NOT EXISTS salary_extras (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
        date TEXT NOT NULL,
        label TEXT NOT NULL DEFAULT '',
        gross REAL NOT NULL DEFAULT 0,
        net REAL NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    await db.execute('CREATE INDEX IF NOT EXISTS idx_salary_extras_date ON salary_extras(date)');
  },
  // v12 → v13: Angaben, die für die Steuer fehlten
  //
  // Nur zusätzliche Spalten mit Vorgabewert. Bestehende Belege ändern sich
  // dadurch nicht: ohne Zahlungsdatum zählt weiter das Belegdatum, ohne
  // Privatanteil der volle Betrag, ohne gespeicherte Art die erkannte.
  async (db) => {
    const cols = [
      "paid_date TEXT NOT NULL DEFAULT ''",
      'reverse_charge INTEGER NOT NULL DEFAULT 0',
      'private_share REAL NOT NULL DEFAULT 0',
      "asset_kind TEXT NOT NULL DEFAULT ''",
      "asset_method TEXT NOT NULL DEFAULT ''",
    ];
    for (const col of cols) {
      try { await db.execute(`ALTER TABLE invoices ADD COLUMN ${col}`); } catch (e) { nurWennSpalteSchonDa(e); }
    }
  },
];

async function migrate(db: Database) {
  // Basis-Tabellen (idempotent)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      partner TEXT NOT NULL DEFAULT '',
      netto REAL NOT NULL DEFAULT 0,
      fee REAL NOT NULL DEFAULT 0,
      ust REAL NOT NULL DEFAULT 0,
      brutto REAL NOT NULL DEFAULT 0,
      type TEXT NOT NULL DEFAULT 'ausgabe',
      currency TEXT NOT NULL DEFAULT 'EUR',
      pdf_path TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_locked INTEGER NOT NULL DEFAULT 0,
      pdf_sha256 TEXT NOT NULL DEFAULT '',
      delivery_date TEXT NOT NULL DEFAULT '',
      storno_of TEXT NOT NULL DEFAULT ''
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY,
      file_path TEXT NOT NULL,
      file_name TEXT NOT NULL,
      added_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // GoBD-konformer Audit-Trail – unveränderliches Änderungsprotokoll
  await db.execute(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id TEXT NOT NULL,
      action TEXT NOT NULL,
      field_name TEXT,
      old_value TEXT,
      new_value TEXT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      user_note TEXT NOT NULL DEFAULT ''
    )
  `);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_audit_invoice ON audit_log(invoice_id)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp)`);

  // Versionierte Migrationen ausführen
  const currentVersion = await getSchemaVersion(db);
  // Eine Datenbank aus einer NEUEREN App-Version nicht anfassen: Die ältere
  // App kennt deren Aufbau nicht und könnte Daten beschädigen.
  if (currentVersion > MIGRATIONS.length) {
    throw new Error(
      `Diese Daten stammen aus einer neueren Version von Klevr (Stand ${currentVersion}, diese App kennt ${MIGRATIONS.length}). `
      + 'Bitte aktualisiere die App. An den Daten wurde nichts verändert.',
    );
  }
  for (let i = currentVersion; i < MIGRATIONS.length; i++) {
    await MIGRATIONS[i](db);
    await setSchemaVersion(db, i + 1);
  }
}

// --- Drafts ---

export interface DraftRow {
  id: string;
  file_path: string;
  file_name: string;
  added_at: string;
}

export async function getAllDrafts(): Promise<DraftRow[]> {
  const db = await getDb();
  return db.select('SELECT * FROM drafts ORDER BY added_at ASC');
}

export async function insertDraftDb(id: string, filePath: string, fileName: string, addedAt: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    'INSERT OR REPLACE INTO drafts (id, file_path, file_name, added_at) VALUES ($1, $2, $3, $4)',
    [id, filePath, fileName, addedAt]
  );
}

export async function deleteDraftDb(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM drafts WHERE id = $1', [id]);
}

export async function deleteAllDraftsDb(): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM drafts');
}

// --- Invoices ---

/** Rohe DB-Zeile aus der invoices-Tabelle */
interface InvoiceRow {
  id: string;
  date: string;
  year: number;
  month: number;
  category: string;
  description: string;
  partner: string;
  netto: number;
  fee?: number;
  ust: number;
  brutto: number;
  type: string;
  currency: string;
  pdf_path: string;
  note: string;
  created_at: string;
  updated_at: string;
  is_locked: number | boolean;
  pdf_sha256: string;
  delivery_date: string;
  storno_of: string;
  customer_id?: string;
  pdf_text?: string;
  project_id?: string;
  xrechnung_path?: string;
  paid_date?: string | null;
  reverse_charge?: number | boolean | null;
  private_share?: number | null;
  asset_kind?: string | null;
  asset_method?: string | null;
  netto_original?: number | null;
  ust_original?: number | null;
  brutto_original?: number | null;
  fee_original?: number | null;
  fx_rate?: number | null;
  fx_date?: string | null;
  fx_source?: string | null;
}

export async function getAllInvoices(): Promise<import('@/types').Invoice[]> {
  const db = await getDb();
  const rows: InvoiceRow[] = await db.select('SELECT * FROM invoices ORDER BY date DESC');
  return rows.map(mapInvoiceRow);
}

export async function getInvoiceById(id: string): Promise<import('@/types').Invoice | undefined> {
  const db = await getDb();
  const rows: InvoiceRow[] = await db.select('SELECT * FROM invoices WHERE id = $1', [id]);
  return rows[0] ? mapInvoiceRow(rows[0]) : undefined;
}

/** Mappt DB-Zeile auf Invoice-Interface (is_locked: 0/1 → boolean) */
function mapInvoiceRow(row: InvoiceRow): import('@/types').Invoice {
  return {
    id: row.id,
    date: row.date,
    year: row.year,
    month: row.month,
    category: row.category as import('@/types').Category,
    description: row.description,
    partner: row.partner,
    netto: row.netto,
    fee: row.fee ?? 0,
    ust: row.ust,
    brutto: row.brutto,
    type: row.type as import('@/types').InvoiceType,
    currency: row.currency,
    pdf_path: row.pdf_path,
    note: row.note,
    created_at: row.created_at,
    updated_at: row.updated_at,
    is_locked: row.is_locked === 1 || row.is_locked === true,
    pdf_sha256: row.pdf_sha256 ?? '',
    delivery_date: row.delivery_date ?? '',
    storno_of: row.storno_of ?? '',
    pdf_text: row.pdf_text ?? '',
    project_id: row.project_id ?? '',
    xrechnung_path: row.xrechnung_path ?? '',
    paid_date: row.paid_date ?? '',
    reverse_charge: row.reverse_charge === 1 || row.reverse_charge === true,
    private_share: Math.min(100, Math.max(0, Number(row.private_share ?? 0) || 0)),
    asset_kind: row.asset_kind ?? '',
    asset_method: row.asset_method ?? '',
    // Fremdwährung: Originalbeträge fallen auf die Euro-Werte zurück, solange
    // die Migration noch nicht gelaufen ist (z. B. sehr alte Backups).
    netto_original: row.netto_original ?? row.netto,
    ust_original: row.ust_original ?? row.ust,
    brutto_original: row.brutto_original ?? row.brutto,
    fee_original: row.fee_original ?? row.fee ?? 0,
    fx_rate: row.fx_rate ?? 1,
    fx_date: row.fx_date ?? '',
    fx_source: (row.fx_source ?? 'identity') as import('@/types').FxSource,
  };
}

/**
 * Bringt einen Beleg vor dem Schreiben in die Doppel-Darstellung
 * (Originalbetrag + Euro-Betrag + eingefrorener Kurs).
 *
 * Die Originalbeträge kommen aus `*_original`, falls gesetzt – sonst werden
 * `netto/ust/brutto/fee` als Originalbeträge verstanden. Dadurch funktioniert
 * sowohl ein frisch aus einem Formular gebauter Beleg als auch ein aus der DB
 * geladener und wieder gespeicherter, ohne doppelt umzurechnen.
 *
 * Scheitert die Kursermittlung (offline, Kurs noch nicht veröffentlicht),
 * wird der Beleg trotzdem gespeichert und als 'pending' markiert –
 * `ensureCurrencyConversions()` holt das später nach.
 */
async function withConversion(
  inv: import('@/types').Invoice,
): Promise<import('@/types').Invoice> {
  const currency = normalizeCurrency(inv.currency);
  const original = {
    netto: inv.netto_original ?? inv.netto,
    ust: inv.ust_original ?? inv.ust,
    brutto: inv.brutto_original ?? inv.brutto,
    fee: inv.fee_original ?? inv.fee ?? 0,
  };

  // Vorgegebener Kurs (fx_source='manual'): nicht neu abrufen. Das nutzen
  // Stornobuchungen, die exakt den Euro-Betrag des Originalbelegs umkehren
  // müssen, sowie manuell gesetzte Kurse (z. B. BMF-Durchschnittskurse).
  if (inv.fx_source === 'manual' && (inv.fx_rate ?? 0) > 0) {
    const c = convertWithRate(original, currency, inv.fx_rate!, inv.fx_date || inv.date);
    return { ...inv, ...c, fx_source: 'manual' };
  }

  try {
    const c = await convertAmounts(original, currency, inv.date);
    return { ...inv, ...c, fx_source: c.fx_source as import('@/types').FxSource };
  } catch {
    return {
      ...inv,
      currency,
      netto: original.netto,
      ust: original.ust,
      brutto: original.brutto,
      fee: original.fee,
      netto_original: original.netto,
      ust_original: original.ust,
      brutto_original: original.brutto,
      fee_original: original.fee,
      fx_rate: 0,
      fx_date: '',
      fx_source: 'pending',
    };
  }
}

/**
 * Schreibt die steuerlichen Zusatzangaben eines Belegs. Eigener Schritt nach
 * dem Anlegen oder Ändern, damit die langen Spaltenlisten dort unverändert
 * bleiben.
 */
async function schreibeZusatzangaben(db: Database, inv: import('@/types').Invoice): Promise<void> {
  const anteil = Math.min(100, Math.max(0, Number(inv.private_share ?? 0) || 0));
  await db.execute(
    'UPDATE invoices SET paid_date=$1, reverse_charge=$2, private_share=$3, asset_kind=$4, asset_method=$5 WHERE id=$6',
    [inv.paid_date ?? '', inv.reverse_charge ? 1 : 0, anteil, inv.asset_kind ?? '', inv.asset_method ?? '', inv.id],
  );
}

/** Berechnet die SHA-256-Prüfsumme der Belegdatei und speichert sie. Scheitert still. */
async function merkePdfPruefsumme(invoiceId: string, pdfPath: string): Promise<void> {
  try {
    const [{ getAbsolutePdfPath }, { readFile }] = await Promise.all([
      import('@/lib/pdf'),
      import('@tauri-apps/plugin-fs'),
    ]);
    const bytes = await readFile(await getAbsolutePdfPath(pdfPath));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    await setPdfHash(invoiceId, hex);
  } catch { /* Datei nicht lesbar – dann bleibt das Feld leer wie bisher */ }
}

export async function insertInvoice(raw: import('@/types').Invoice): Promise<void> {
  const db = await getDb();
  const inv = await withConversion(raw);
  await db.execute(
    `INSERT INTO invoices (id, date, year, month, category, description, partner, netto, fee, ust, brutto, type, currency, pdf_path, note, created_at, updated_at, is_locked, pdf_sha256, delivery_date, storno_of, pdf_text, project_id, xrechnung_path, netto_original, ust_original, brutto_original, fee_original, fx_rate, fx_date, fx_source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31)`,
    [inv.id, inv.date, inv.year, inv.month, inv.category, inv.description, inv.partner, inv.netto, inv.fee ?? 0, inv.ust, inv.brutto, inv.type, inv.currency, inv.pdf_path, inv.note, inv.created_at, inv.updated_at, inv.is_locked ? 1 : 0, inv.pdf_sha256 ?? '', inv.delivery_date ?? '', inv.storno_of ?? '', inv.pdf_text ?? '', inv.project_id ?? '', inv.xrechnung_path ?? '',
     inv.netto_original, inv.ust_original, inv.brutto_original, inv.fee_original, inv.fx_rate, inv.fx_date, inv.fx_source]
  );
  await schreibeZusatzangaben(db, inv);
  await addAuditLog(inv.id, 'created');
  // Prüfsumme der Belegdatei festhalten – damit lässt sich später zeigen,
  // dass die Datei seit dem Erfassen nicht verändert wurde. Die Spalte gab es
  // schon, sie blieb aber bei jedem Beleg leer.
  if (inv.pdf_path && !inv.pdf_sha256) void merkePdfPruefsumme(inv.id, inv.pdf_path);
}

/**
 * Ändert sich an Datum, Währung, Kurs und Fremdbetrag nichts, bleibt der
 * Euro-Betrag stehen. Sonst stünde nach einer reinen Umbuchung ohne Internet
 * der Fremdbetrag als Euro im Beleg, bis der Kurs nachgeladen ist.
 */
function gleicherKurs(alt: import('@/types').Invoice, neu: import('@/types').Invoice): boolean {
  return normalizeCurrency(alt.currency) !== 'EUR' && (alt.fx_rate ?? 0) > 0 && alt.fx_source !== 'pending'
    && (['date', 'currency', 'fx_rate', 'fx_source', 'netto_original', 'ust_original', 'brutto_original', 'fee_original'] as const)
      .every((f) => alt[f] === neu[f]);
}

export async function updateInvoice(raw: import('@/types').Invoice): Promise<void> {
  const db = await getDb();
  // GoBD: Festgeschriebene Belege dürfen nicht bearbeitet werden
  const old = await getInvoiceById(raw.id);
  if (old?.is_locked) {
    throw new Error('Dieser Beleg ist festgeschrieben und kann nicht bearbeitet werden. Erstelle eine Stornobuchung.');
  }
  const inv = old && gleicherKurs(old, raw)
    ? { ...raw, netto: old.netto, ust: old.ust, brutto: old.brutto, fee: old.fee }
    : await withConversion(raw);
  if (old) await logInvoiceChanges(old, inv);

  await db.execute(
    `UPDATE invoices SET date=$1, year=$2, month=$3, category=$4, description=$5, partner=$6, netto=$7, fee=$8, ust=$9, brutto=$10, type=$11, currency=$12, pdf_path=$13, note=$14, updated_at=$15, delivery_date=$16, project_id=$17, xrechnung_path=$18, netto_original=$19, ust_original=$20, brutto_original=$21, fee_original=$22, fx_rate=$23, fx_date=$24, fx_source=$25 WHERE id=$26`,
    [inv.date, inv.year, inv.month, inv.category, inv.description, inv.partner, inv.netto, inv.fee ?? 0, inv.ust, inv.brutto, inv.type, inv.currency, inv.pdf_path, inv.note, new Date().toISOString(), inv.delivery_date ?? '', inv.project_id ?? '', inv.xrechnung_path ?? '',
     inv.netto_original, inv.ust_original, inv.brutto_original, inv.fee_original, inv.fx_rate, inv.fx_date, inv.fx_source, inv.id]
  );
  await schreibeZusatzangaben(db, inv);
}

/**
 * Festschreiben eines Belegs – ab dann nur noch per Storno korrigierbar.
 */
export async function lockInvoice(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('UPDATE invoices SET is_locked = 1 WHERE id = $1', [id]);
  await addAuditLog(id, 'locked');
}

/**
 * GoBD-konforme Stornobuchung: Erstellt einen Gegenbeleg mit negativem Betrag
 * und sperrt den Originalbeleg.
 */
export async function stornoInvoice(
  id: string,
  angaben: { date?: string; description?: string; note?: string; pdf_path?: string } = {},
): Promise<import('@/types').Invoice> {
  const original = await getInvoiceById(id);
  if (!original) throw new Error('Beleg nicht gefunden');
  if (original.storno_of) {
    throw new Error('Das ist bereits eine Stornobuchung – sie lässt sich nicht noch einmal stornieren.');
  }
  const db = await getDb();
  const vorhanden: { id: string }[] = await db.select('SELECT id FROM invoices WHERE storno_of = $1', [id]);
  if (vorhanden.length > 0) throw new Error('Dieser Beleg ist bereits storniert.');

  // Der Gegenbeleg kehrt ALLE Beträge um – auch die Originalbeträge in der
  // Belegwährung. Vorher blieben die positiv stehen, und weil die Umrechnung
  // genau von ihnen ausgeht, kam der Gegenbeleg wieder mit positiven Zahlen
  // heraus: Das Storno verdoppelte den Betrag, statt ihn aufzuheben.
  const stornoId = `storno-${id}-${Date.now()}`;
  const now = new Date().toISOString();
  const datum = angaben.date || now.slice(0, 10);
  const fremd = normalizeCurrency(original.currency) !== 'EUR';
  const stornoInv: import('@/types').Invoice = {
    ...original,
    id: stornoId,
    netto: -original.netto,
    fee: -(original.fee ?? 0),
    ust: -original.ust,
    brutto: -original.brutto,
    netto_original: -(original.netto_original ?? original.netto),
    ust_original: -(original.ust_original ?? original.ust),
    brutto_original: -(original.brutto_original ?? original.brutto),
    fee_original: -(original.fee_original ?? original.fee ?? 0),
    // Derselbe Kurs wie beim Original, sonst ginge der Saldo nicht auf null.
    fx_rate: original.fx_rate ?? 1,
    fx_date: original.fx_date || original.date,
    fx_source: fremd && (original.fx_rate ?? 0) > 0 ? 'manual' : original.fx_source,
    description: angaben.description?.trim() || `Storno: ${original.description}`,
    note: angaben.note?.trim() || `Stornobuchung zu ${original.description || id}`,
    storno_of: id,
    is_locked: true,
    pdf_path: angaben.pdf_path ?? original.pdf_path,
    pdf_sha256: '',
    xrechnung_path: '',
    created_at: now,
    updated_at: now,
    date: datum,
    year: Number.parseInt(datum.slice(0, 4), 10),
    month: Number.parseInt(datum.slice(5, 7), 10),
  };
  // Erst der Gegenbeleg, dann die Sperre: Scheitert das Anlegen, bleibt das
  // Original unverändert, statt gesperrt und ohne Gegenbuchung dazustehen.
  await insertInvoice(stornoInv);
  if (!original.is_locked) await lockInvoice(id);
  await addAuditLog(id, 'storno', null, null, stornoId);
  return stornoInv;
}

/** Soft-Delete: Beleg wird storniert statt gelöscht (GoBD-konform) */
export async function deleteInvoice(id: string): Promise<void> {
  const db = await getDb();
  const inv = await getInvoiceById(id);
  if (inv?.is_locked) {
    throw new Error('Festgeschriebene Belege können nicht gelöscht werden. Verwende eine Stornobuchung.');
  }
  await addAuditLog(id, 'deleted');
  await db.execute('DELETE FROM invoices WHERE id = $1', [id]);
}

/** Löscht alle Stornobuchungen (storno_of IS NOT NULL) – nur für Testzwecke */
export async function deleteAllStornoInvoices(): Promise<number> {
  const db = await getDb();
  // Erst die IDs sammeln für Audit-Log
  const rows: { id: string }[] = await db.select("SELECT id FROM invoices WHERE storno_of IS NOT NULL AND storno_of != ''");
  for (const row of rows) {
    await addAuditLog(row.id, 'deleted');
  }
  // Originalbelege entsperren, BEVOR die Stornos gelöscht werden – danach
  // liefe die Unterabfrage ins Leere und die Originale blieben gesperrt.
  await db.execute("UPDATE invoices SET is_locked = 0 WHERE id IN (SELECT storno_of FROM invoices WHERE storno_of IS NOT NULL AND storno_of != '') AND is_locked = 1");
  await db.execute("DELETE FROM invoices WHERE storno_of IS NOT NULL AND storno_of != ''");
  return rows.length;
}

// --- Settings ---

export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const rows: { value: string }[] = await db.select('SELECT value FROM settings WHERE key = $1', [key]);
  return rows[0]?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = $2`,
    [key, value]
  );
}

// --- Audit Log (GoBD) ---

export interface AuditLogEntry {
  id: number;
  invoice_id: string;
  action: 'created' | 'updated' | 'deleted' | 'restored' | string;
  field_name: string | null;
  old_value: string | null;
  new_value: string | null;
  timestamp: string;
  user_note: string;
  /** Hash-Verkettung (GoBD) – optional für ältere Einträge ohne Hash */
  prev_hash?: string;
  entry_hash?: string;
}

/** SHA-256 eines Strings – nutzt die Web Crypto API (immer verfügbar in Tauri WebView). */
async function sha256(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function addAuditLog(
  invoiceId: string,
  action: string,
  fieldName?: string | null,
  oldValue?: string | null,
  newValue?: string | null,
  userNote?: string,
): Promise<void> {
  const database = await getDb();

  // Letzten Eintrag für Hash-Verkettung holen
  const last = await database.select<{ entry_hash: string }[]>(
    'SELECT entry_hash FROM audit_log ORDER BY id DESC LIMIT 1'
  );
  const prevHash = last[0]?.entry_hash ?? '';

  // WICHTIG: Timestamp hier erzeugen und explizit in INSERT übergeben,
  // damit der gespeicherte Wert exakt mit dem Hash-Input übereinstimmt.
  // (SQLite DEFAULT datetime('now') verwendet anderes Format als JS ISO-String.)
  const timestamp = new Date().toISOString();
  const hashInput = [invoiceId, action, fieldName ?? '', oldValue ?? '', newValue ?? '', timestamp, prevHash].join('|');
  const entryHash = await sha256(hashInput);

  await database.execute(
    `INSERT INTO audit_log (invoice_id, action, field_name, old_value, new_value, user_note, prev_hash, entry_hash, timestamp)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [invoiceId, action, fieldName ?? null, oldValue ?? null, newValue ?? null, userNote ?? '', prevHash, entryHash, timestamp],
  );
}

export async function getAuditLog(invoiceId: string): Promise<AuditLogEntry[]> {
  const db = await getDb();
  return db.select('SELECT * FROM audit_log WHERE invoice_id = $1 ORDER BY timestamp DESC', [invoiceId]);
}

export async function getFullAuditLog(limit = 200): Promise<AuditLogEntry[]> {
  const db = await getDb();
  return db.select('SELECT * FROM audit_log ORDER BY timestamp DESC LIMIT $1', [limit]);
}

/** DEV-ONLY: Einen einzelnen Audit-Log-Eintrag bearbeiten. */
export async function updateAuditLogEntry(
  id: number,
  fields: Partial<Pick<AuditLogEntry, 'field_name' | 'old_value' | 'new_value' | 'user_note' | 'action' | 'invoice_id' | 'timestamp'>>,
): Promise<void> {
  const db = await getDb();
  const sets: string[] = [];
  const vals: unknown[] = [];
  let idx = 1;
  for (const [k, v] of Object.entries(fields)) {
    sets.push(`${k} = $${idx++}`);
    vals.push(v ?? null);
  }
  if (sets.length === 0) return;
  vals.push(id);
  await db.execute(`UPDATE audit_log SET ${sets.join(', ')} WHERE id = $${idx}`, vals);
}

/** DEV-ONLY: Einen einzelnen Audit-Log-Eintrag löschen. */
export async function deleteAuditLogEntry(id: number): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM audit_log WHERE id = $1', [id]);
}

/** DEV-ONLY: Alle Audit-Log-Einträge löschen. */
export async function clearAuditLog(): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM audit_log');
}

export interface AuditIntegrityBrokenEntry {
  id: number;
  invoice_id: string;
  action: string;
  field_name: string | null;
  timestamp: string;
  /** Why this entry failed – helps diagnose the root cause */
  reason: 'hash_mismatch' | 'chain_break';
}

/**
 * GoBD-Integritätsprüfung: Verifiziert die Hash-Verkettung des Audit-Logs.
 * Gibt die Anzahl der beschädigten Einträge zurück (0 = integer).
 */
export async function verifyAuditIntegrity(): Promise<{
  ok: boolean;
  brokenEntries: number;
  total: number;
  details: AuditIntegrityBrokenEntry[];
}> {
  const db = await getDb();
  const entries: AuditLogEntry[] = await db.select(
    'SELECT * FROM audit_log ORDER BY id ASC'
  );
  const details: AuditIntegrityBrokenEntry[] = [];
  let prevHashInChain = '';

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const storedHash = e.entry_hash ?? '';

    if (!storedHash) {
      // Pre-migration entry without hash – skip from hash verification,
      // but keep prevHashInChain as empty since these entries have no hash
      continue;
    }

    // Check chain linkage: stored prev_hash must equal our tracked prevHash
    const storedPrev = e.prev_hash ?? '';
    if (storedPrev !== prevHashInChain) {
      details.push({
        id: e.id,
        invoice_id: e.invoice_id,
        action: e.action,
        field_name: e.field_name,
        timestamp: e.timestamp,
        reason: 'chain_break',
      });
      // Continue chain with stored hash to detect further breaks independently
      prevHashInChain = storedHash;
      continue;
    }

    // Recompute hash and compare
    const hashInput = [
      e.invoice_id,
      e.action,
      e.field_name ?? '',
      e.old_value ?? '',
      e.new_value ?? '',
      e.timestamp,
      prevHashInChain,
    ].join('|');
    const expectedHash = await sha256(hashInput);

    if (storedHash !== expectedHash) {
      details.push({
        id: e.id,
        invoice_id: e.invoice_id,
        action: e.action,
        field_name: e.field_name,
        timestamp: e.timestamp,
        reason: 'hash_mismatch',
      });
    }

    prevHashInChain = storedHash;
  }

  return {
    ok: details.length === 0,
    brokenEntries: details.length,
    total: entries.length,
    details,
  };
}

/**
 * Loggt alle Feldänderungen zwischen alter und neuer Invoice-Version.
 */
export async function logInvoiceChanges(
  oldInv: import('@/types').Invoice,
  newInv: import('@/types').Invoice,
): Promise<void> {
  const fields: (keyof import('@/types').Invoice)[] = [
    'date', 'category', 'description', 'partner', 'netto', 'fee', 'ust', 'brutto', 'type', 'currency', 'pdf_path', 'note',
  ];
  for (const f of fields) {
    const ov = String(oldInv[f] ?? '');
    const nv = String(newInv[f] ?? '');
    if (ov !== nv) {
      await addAuditLog(newInv.id, 'updated', f, ov, nv);
    }
  }
}

// --- Rechnungsnummern-Generator ---

const rechnungsnummer = (prefix: string, jahr: number, n: number) => `${prefix}-${jahr}-${String(n).padStart(3, '0')}`;

/**
 * Die nächste freie Rechnungsnummer, z. B. „R-2026-015". Ansehen verbraucht
 * nichts: Man kann beliebig oft fragen und bekommt dieselbe Nummer. Weiter
 * zählt die Folge erst mit `merkeRechnungsnummer`, also nach dem Buchen.
 */
export async function peekNextInvoiceNumber(prefix = 'R', year?: number): Promise<string> {
  const y = year ?? new Date().getFullYear();
  const db = await getDb();
  const rows: { last_number: number }[] = await db.select(
    'SELECT last_number FROM invoice_sequences WHERE prefix = $1 AND year = $2',
    [prefix, y]
  );
  let n = (rows[0]?.last_number ?? 0) + 1;
  // Von Hand eingetragene Nummern überspringen, sonst gäbe es sie zweimal
  const grenze = n + 500;
  while (n < grenze && !(await isInvoiceNumberUnique(rechnungsnummer(prefix, y, n)))) n++;
  return rechnungsnummer(prefix, y, n);
}

/**
 * Hält eine gebuchte Nummer in der Folge fest. Zählt nie zurück, und zweimal
 * dieselbe Nummer zu melden ändert nichts. Nummern in einem anderen Format
 * gehören zu keiner Folge und werden übergangen.
 */
export async function merkeRechnungsnummer(nummer: string): Promise<void> {
  const teile = nummer.trim().match(/^(.+)-(\d{4})-(\d{1,6})$/);
  if (!teile) return;
  const db = await getDb();
  await db.execute(
    `INSERT INTO invoice_sequences (prefix, year, last_number) VALUES ($1, $2, $3)
     ON CONFLICT(prefix, year) DO UPDATE SET last_number = MAX(last_number, excluded.last_number)`,
    [teile[1], Number(teile[2]), Number(teile[3])]
  );
}

/**
 * Prüft ob eine Rechnungsnummer bereits vergeben ist.
 */
export async function isInvoiceNumberUnique(docNumber: string, excludeId?: string): Promise<boolean> {
  const db = await getDb();
  const query = excludeId
    ? `SELECT COUNT(*) as cnt FROM invoices WHERE description = $1 AND id != $2`
    : `SELECT COUNT(*) as cnt FROM invoices WHERE description = $1`;
  const params = excludeId ? [docNumber, excludeId] : [docNumber];
  const rows: { cnt: number }[] = await db.select(query, params);
  return rows[0].cnt === 0;
}

// --- PDF-Integritätsprüfung (SHA-256) ---

/**
 * Berechnet SHA-256 Hash einer Datei und speichert ihn in der DB.
 */
export async function setPdfHash(invoiceId: string, hash: string): Promise<void> {
  const db = await getDb();
  await db.execute('UPDATE invoices SET pdf_sha256 = $1 WHERE id = $2', [hash, invoiceId]);
}

/**
 * Gibt den gespeicherten PDF-Hash zurück.
 */
export async function getPdfHash(invoiceId: string): Promise<string> {
  const db = await getDb();
  const rows: { pdf_sha256: string }[] = await db.select('SELECT pdf_sha256 FROM invoices WHERE id = $1', [invoiceId]);
  return rows[0]?.pdf_sha256 ?? '';
}

/**
 * Speichert den extrahierten PDF-Volltext für die Volltextsuche.
 */
export async function setPdfText(invoiceId: string, text: string): Promise<void> {
  const db = await getDb();
  await db.execute('UPDATE invoices SET pdf_text = $1 WHERE id = $2', [text, invoiceId]);
}

/**
 * Gibt alle Rechnungen zurück, die ein PDF haben, aber noch keinen extrahierten Text.
 */
export async function getInvoicesWithoutPdfText(): Promise<import('@/types').Invoice[]> {
  const db = await getDb();
  const rows: InvoiceRow[] = await db.select(
    "SELECT * FROM invoices WHERE pdf_path != '' AND (pdf_text IS NULL OR pdf_text = '') ORDER BY date DESC"
  );
  return rows.map(mapInvoiceRow);
}

// --- Rechnungsnummern-Dubletten-Prüfung ---

/**
 * Prüft ob eine Kombination aus Partner + Brutto + Datum bereits existiert.
 * Gibt die IDs der möglichen Dubletten zurück.
 */
export async function findDuplicateInvoices(
  partner: string,
  brutto: number,
  date: string,
  excludeId?: string,
): Promise<import('@/types').Invoice[]> {
  const db = await getDb();
  const query = excludeId
    ? 'SELECT * FROM invoices WHERE partner = $1 AND brutto = $2 AND date = $3 AND id != $4'
    : 'SELECT * FROM invoices WHERE partner = $1 AND brutto = $2 AND date = $3';
  const params = excludeId ? [partner, brutto, date, excludeId] : [partner, brutto, date];
  return db.select(query, params);
}

// --- Fahrtenbuch ---

export interface Fahrt {
  id: string;
  datum: string;
  abfahrt: string;
  ziel: string;
  km: number;
  zweck: string;
  art: 'dienst' | 'privat';
  kfz_kennz: string;
  abfahrt_lat?: number | null;
  abfahrt_lon?: number | null;
  ziel_lat?: number | null;
  ziel_lon?: number | null;
  created_at?: string;
}

export const fahrtenbuch = {
  async getAll(): Promise<Fahrt[]> {
    const db = await getDb();
    return db.select<Fahrt[]>('SELECT * FROM fahrtenbuch ORDER BY datum DESC');
  },

  async add(fahrt: Omit<Fahrt, 'id' | 'created_at'>): Promise<void> {
    const db = await getDb();
    await db.execute(
      `INSERT INTO fahrtenbuch (datum, abfahrt, ziel, km, zweck, art, kfz_kennz, abfahrt_lat, abfahrt_lon, ziel_lat, ziel_lon)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [fahrt.datum, fahrt.abfahrt, fahrt.ziel, fahrt.km, fahrt.zweck, fahrt.art, fahrt.kfz_kennz,
       fahrt.abfahrt_lat ?? null, fahrt.abfahrt_lon ?? null, fahrt.ziel_lat ?? null, fahrt.ziel_lon ?? null]
    );
  },

  async update(id: string, fahrt: Partial<Fahrt>): Promise<void> {
    const db = await getDb();
    const sets = Object.keys(fahrt).filter(k => k !== 'id' && k !== 'created_at').map((k, i) => `${k}=$${i + 2}`).join(', ');
    const values = Object.entries(fahrt).filter(([k]) => k !== 'id' && k !== 'created_at').map(([, v]) => v);
    await db.execute(`UPDATE fahrtenbuch SET ${sets} WHERE id=$1`, [id, ...values]);
  },

  async delete(id: string): Promise<void> {
    const db = await getDb();
    await db.execute('DELETE FROM fahrtenbuch WHERE id=$1', [id]);
  },

  async getJahresauswertung(year: number, kmPauschale = 0.30) {
    const db = await getDb();
    const fahrten = await db.select<Fahrt[]>(
      `SELECT * FROM fahrtenbuch WHERE strftime('%Y', datum) = $1`,
      [String(year)]
    );
    const dienst = fahrten.filter(f => f.art === 'dienst');
    const privat = fahrten.filter(f => f.art === 'privat');
    const kmDienst = dienst.reduce((s, f) => s + f.km, 0);
    const kmPrivat = privat.reduce((s, f) => s + f.km, 0);
    // Reisekostenpauschale für Dienstfahrten: 0,30 € je tatsächlich
    // gefahrenem Kilometer (§ 9 Abs. 1 Nr. 4a EStG), ohne Höchstbetrag.
    // Nicht zu verwechseln mit der Entfernungspauschale für den Weg zur
    // Arbeit – die ist gestaffelt, gedeckelt und zählt nur die einfache
    // Strecke. Sie steht in src/lib/steuer/jahreswerte.ts.
    const absetzbar = kmDienst * kmPauschale;
    return { kmDienst, kmPrivat, kmGesamt: kmDienst + kmPrivat, absetzbar, fahrten };
  },
};

// --- Customers (CRM) ---

export interface Customer {
  id: string;
  name: string;
  customer_number?: string;
  email?: string;
  phone?: string;
  website?: string;
  street?: string;
  zip?: string;
  city?: string;
  country: string;
  tax_id?: string;
  payment_days: number;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export const customers = {
  async getAll(): Promise<Customer[]> {
    const db = await getDb();
    return db.select<Customer[]>('SELECT * FROM customers ORDER BY name ASC');
  },

  async getById(id: string): Promise<Customer | null> {
    const db = await getDb();
    const rows = await db.select<Customer[]>('SELECT * FROM customers WHERE id=$1', [id]);
    return rows[0] ?? null;
  },

  async save(c: Omit<Customer, 'id'>): Promise<string> {
    const db = await getDb();
    const id = crypto.randomUUID();
    await db.execute(
      `INSERT INTO customers (id, name, customer_number, email, phone, website, street, zip, city, country, tax_id, payment_days, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [id, c.name, c.customer_number ?? null, c.email ?? null, c.phone ?? null, c.website ?? null,
       c.street ?? null, c.zip ?? null, c.city ?? null, c.country ?? 'DE',
       c.tax_id ?? null, c.payment_days ?? 14, c.notes ?? null]
    );
    return id;
  },

  async update(id: string, c: Partial<Customer>): Promise<void> {
    const db = await getDb();
    const entries = Object.entries(c).filter(([k]) => k !== 'id' && k !== 'created_at');
    const sets = entries.map(([k], i) => `${k}=$${i + 2}`).join(', ');
    await db.execute(
      `UPDATE customers SET ${sets}, updated_at=datetime('now') WHERE id=$1`,
      [id, ...entries.map(([, v]) => v)]
    );
  },

  async delete(id: string): Promise<void> {
    const db = await getDb();
    await db.execute('DELETE FROM customers WHERE id=$1', [id]);
  },

  async getInvoices(customerId: string): Promise<import('@/types').Invoice[]> {
    const db = await getDb();
    const raw = await db.select<InvoiceRow[]>(
      'SELECT * FROM invoices WHERE customer_id=$1 ORDER BY date DESC',
      [customerId]
    );
    const rows = raw as InvoiceRow[];
    return rows.map(mapInvoiceRow);
  },

  async generateNextNumber(): Promise<string> {
    const db = await getDb();
    const row = await db.select<{ n: number }[]>(
      `SELECT COALESCE(MAX(CAST(REPLACE(customer_number, 'KD-', '') AS INTEGER)), 0) + 1 as n FROM customers`
    );
    return `KD-${String(row[0]?.n ?? 1).padStart(4, '0')}`;
  },
};

// --- Bank Transactions ---

export interface BankTransactionRow {
  id: string;
  transaction_id: string;
  booking_date: string;
  value_date: string;
  amount: number;
  currency: string;
  creditor_name: string | null;
  debtor_name: string | null;
  remittance_info: string;
  source_file: string | null;
  matched_invoice_id: string | null;
  import_batch: string;
  created_at: string;
}

export async function getAllBankTransactions(): Promise<BankTransactionRow[]> {
  const db = await getDb();
  return db.select('SELECT * FROM bank_transactions ORDER BY booking_date DESC, created_at DESC');
}

export async function saveBankTransactions(
  transactions: Omit<BankTransactionRow, 'id' | 'created_at'>[],
  batchId: string
): Promise<number> {
  const db = await getDb();
  let saved = 0;
  for (const tx of transactions) {
    try {
      await db.execute(
        `INSERT OR IGNORE INTO bank_transactions 
         (transaction_id, booking_date, value_date, amount, currency, creditor_name, debtor_name, remittance_info, source_file, matched_invoice_id, import_batch)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [tx.transaction_id, tx.booking_date, tx.value_date, tx.amount, tx.currency, tx.creditor_name, tx.debtor_name, tx.remittance_info, tx.source_file, tx.matched_invoice_id, batchId]
      );
      saved++;
    } catch {
      // duplicate – skip
    }
  }
  return saved;
}

export async function deleteBankTransaction(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM bank_transactions WHERE id = $1', [id]);
}

export async function deleteAllBankTransactions(): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM bank_transactions');
}

export async function updateBankTransactionMatch(id: string, matchedInvoiceId: string | null): Promise<void> {
  const db = await getDb();
  await db.execute('UPDATE bank_transactions SET matched_invoice_id = $1 WHERE id = $2', [matchedInvoiceId, id]);
}

// --- Projekte ---

interface ProjectRow {
  id: string;
  title: string;
  description: string;
  links: string;
  youtube_url: string;
  created_at: string;
  updated_at: string;
}

function mapProjectRow(row: ProjectRow): import('@/types').Project {
  let links: import('@/types').ProjectLink[] = [];
  try { links = JSON.parse(row.links); } catch { links = []; }
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    links,
    youtube_url: row.youtube_url,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// ─── Gehalt (Angestellte) ────────────────────────────────────────────────────
//
// Zwei Listen: die Gehaltsstufen (ab wann wie viel) und die Einmalzahlungen.
// Aus beiden ergibt sich, was in einem Monat oder Jahr aufs Konto kam, ohne
// dass dafür ein Beleg existieren müsste.

export const salaries = {
  async getAll(): Promise<import('@/types').Salary[]> {
    const db = await getDb();
    return db.select<import('@/types').Salary[]>(
      'SELECT * FROM salaries ORDER BY valid_from DESC',
    );
  },

  async create(entry: Omit<import('@/types').Salary, 'id'>): Promise<void> {
    const db = await getDb();
    await db.execute(
      `INSERT INTO salaries (id, valid_from, employer, gross, net, payday, note)
       VALUES (lower(hex(randomblob(16))), $1, $2, $3, $4, $5, $6)`,
      [entry.valid_from, entry.employer, entry.gross, entry.net, entry.payday, entry.note],
    );
  },

  async update(id: string, entry: Partial<import('@/types').Salary>): Promise<void> {
    const db = await getDb();
    const fields: string[] = [];
    const values: unknown[] = [];
    for (const key of ['valid_from', 'employer', 'gross', 'net', 'payday', 'note'] as const) {
      if (entry[key] !== undefined) {
        fields.push(`${key} = $${fields.length + 1}`);
        values.push(entry[key]);
      }
    }
    if (fields.length === 0) return;
    values.push(id);
    await db.execute(
      `UPDATE salaries SET ${fields.join(', ')}, updated_at = datetime('now') WHERE id = $${values.length}`,
      values,
    );
  },

  async remove(id: string): Promise<void> {
    const db = await getDb();
    await db.execute('DELETE FROM salaries WHERE id = $1', [id]);
  },
};

export const salaryExtras = {
  async getAll(): Promise<import('@/types').SalaryExtra[]> {
    const db = await getDb();
    return db.select<import('@/types').SalaryExtra[]>(
      'SELECT * FROM salary_extras ORDER BY date DESC',
    );
  },

  async create(entry: Omit<import('@/types').SalaryExtra, 'id'>): Promise<void> {
    const db = await getDb();
    await db.execute(
      `INSERT INTO salary_extras (id, date, label, gross, net, note)
       VALUES (lower(hex(randomblob(16))), $1, $2, $3, $4, $5)`,
      [entry.date, entry.label, entry.gross, entry.net, entry.note],
    );
  },

  async remove(id: string): Promise<void> {
    const db = await getDb();
    await db.execute('DELETE FROM salary_extras WHERE id = $1', [id]);
  },
};

export const projects = {
  async getAll(): Promise<import('@/types').Project[]> {
    const db = await getDb();
    const rows = await db.select<ProjectRow[]>('SELECT * FROM projects ORDER BY created_at DESC');
    return rows.map(mapProjectRow);
  },

  async getById(id: string): Promise<import('@/types').Project | null> {
    const db = await getDb();
    const rows = await db.select<ProjectRow[]>('SELECT * FROM projects WHERE id=$1', [id]);
    return rows[0] ? mapProjectRow(rows[0]) : null;
  },

  async create(title: string): Promise<import('@/types').Project> {
    const db = await getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO projects (id, title, description, links, youtube_url, created_at, updated_at) VALUES ($1,$2,'','[]','',$3,$4)`,
      [id, title, now, now]
    );
    return { id, title, description: '', links: [], youtube_url: '', created_at: now, updated_at: now };
  },

  async update(id: string, fields: Partial<Omit<import('@/types').Project, 'id' | 'created_at'>>): Promise<void> {
    const db = await getDb();
    const updates: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    if (fields.title !== undefined) { updates.push(`title=$${i++}`); values.push(fields.title); }
    if (fields.description !== undefined) { updates.push(`description=$${i++}`); values.push(fields.description); }
    if (fields.links !== undefined) { updates.push(`links=$${i++}`); values.push(JSON.stringify(fields.links)); }
    if (fields.youtube_url !== undefined) { updates.push(`youtube_url=$${i++}`); values.push(fields.youtube_url); }
    updates.push(`updated_at=$${i++}`);
    values.push(new Date().toISOString());
    values.push(id);
    await db.execute(`UPDATE projects SET ${updates.join(', ')} WHERE id=$${i}`, values);
  },

  async delete(id: string): Promise<void> {
    const db = await getDb();
    await db.execute("UPDATE invoices SET project_id='' WHERE project_id=$1", [id]);
    await db.execute('DELETE FROM projects WHERE id=$1', [id]);
  },

  async getInvoices(projectId: string): Promise<import('@/types').Invoice[]> {
    const db = await getDb();
    const rows = await db.select<InvoiceRow[]>('SELECT * FROM invoices WHERE project_id=$1 ORDER BY date DESC', [projectId]);
    return rows.map(mapInvoiceRow);
  },
};

// ─── Produkt-Katalog ──────────────────────────────────────────────────────────

export interface CatalogItem {
  id: string;
  name: string;
  description: string;
  unit: string;
  unit_price: number;
  created_at: string;
  updated_at: string;
}

export const productCatalog = {
  async getAll(): Promise<CatalogItem[]> {
    const db = await getDb();
    return db.select<CatalogItem[]>('SELECT * FROM product_catalog ORDER BY name ASC');
  },

  async search(query: string): Promise<CatalogItem[]> {
    const db = await getDb();
    return db.select<CatalogItem[]>(
      'SELECT * FROM product_catalog WHERE name LIKE $1 OR description LIKE $1 ORDER BY name ASC LIMIT 10',
      [`%${query}%`]
    );
  },

  async upsert(item: Omit<CatalogItem, 'id' | 'created_at' | 'updated_at'> & { id?: string }): Promise<string> {
    const db = await getDb();
    if (item.id) {
      await db.execute(
        `UPDATE product_catalog SET name=$1, description=$2, unit=$3, unit_price=$4, updated_at=datetime('now') WHERE id=$5`,
        [item.name, item.description, item.unit, item.unit_price, item.id]
      );
      return item.id;
    }
    const id = crypto.randomUUID();
    await db.execute(
      `INSERT INTO product_catalog (id, name, description, unit, unit_price) VALUES ($1, $2, $3, $4, $5)`,
      [id, item.name, item.description, item.unit, item.unit_price]
    );
    return id;
  },

  async delete(id: string): Promise<void> {
    const db = await getDb();
    await db.execute('DELETE FROM product_catalog WHERE id=$1', [id]);
  },
};

// ─── Kranken- & Pflegeversicherung ───────────────────────────────────────────

export interface KKSatz {
  id: string;
  /** ISO-Datum ab dem dieser Satz gilt, z. B. "2026-01-01" */
  gueltig_ab: string;
  kv_grundbeitrag_prozent: number;
  kv_zusatzbeitrag_prozent: number;
  pv_prozent: number;
  /** Monatliches Arbeitseinkommen als Bemessungsgrundlage */
  bemessungsgrundlage_monat: number;
  notiz: string;
  created_at: string;
}

export interface KKZahlung {
  id: string;
  /** Format "YYYY-MM", z. B. "2026-03" */
  monat: string;
  kv_betrag: number;
  pv_betrag: number;
  notiz: string;
  created_at: string;
}

export const krankenkasse = {
  // ── Beitragssätze ────────────────────────────────────────────────────────

  async getAllSaetze(): Promise<KKSatz[]> {
    const db = await getDb();
    return db.select<KKSatz[]>('SELECT * FROM krankenkasse_saetze ORDER BY gueltig_ab ASC');
  },

  async saveSatz(satz: Omit<KKSatz, 'id' | 'created_at'>): Promise<string> {
    const db = await getDb();
    const id = crypto.randomUUID();
    await db.execute(
      `INSERT INTO krankenkasse_saetze
         (id, gueltig_ab, kv_grundbeitrag_prozent, kv_zusatzbeitrag_prozent, pv_prozent, bemessungsgrundlage_monat, notiz)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, satz.gueltig_ab, satz.kv_grundbeitrag_prozent, satz.kv_zusatzbeitrag_prozent, satz.pv_prozent, satz.bemessungsgrundlage_monat, satz.notiz]
    );
    return id;
  },

  async updateSatz(id: string, satz: Partial<Omit<KKSatz, 'id' | 'created_at'>>): Promise<void> {
    const db = await getDb();
    const entries = Object.entries(satz).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return;
    const sets = entries.map(([k], i) => `${k}=$${i + 2}`).join(', ');
    await db.execute(
      `UPDATE krankenkasse_saetze SET ${sets} WHERE id=$1`,
      [id, ...entries.map(([, v]) => v)]
    );
  },

  async deleteSatz(id: string): Promise<void> {
    const db = await getDb();
    await db.execute('DELETE FROM krankenkasse_saetze WHERE id=$1', [id]);
  },

  // ── Monatliche Zahlungen ─────────────────────────────────────────────────

  async getZahlungenForYear(year: number): Promise<KKZahlung[]> {
    const db = await getDb();
    return db.select<KKZahlung[]>(
      "SELECT * FROM krankenkasse_zahlungen WHERE monat LIKE $1 ORDER BY monat ASC",
      [`${year}-%`]
    );
  },

  async upsertZahlung(zahlung: Omit<KKZahlung, 'id' | 'created_at'>): Promise<void> {
    const db = await getDb();
    const id = crypto.randomUUID();
    await db.execute(
      `INSERT INTO krankenkasse_zahlungen (id, monat, kv_betrag, pv_betrag, notiz)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT(monat) DO UPDATE SET
         kv_betrag = excluded.kv_betrag,
         pv_betrag = excluded.pv_betrag,
         notiz     = excluded.notiz`,
      [id, zahlung.monat, zahlung.kv_betrag, zahlung.pv_betrag, zahlung.notiz]
    );
  },

  async deleteZahlung(monat: string): Promise<void> {
    const db = await getDb();
    await db.execute('DELETE FROM krankenkasse_zahlungen WHERE monat=$1', [monat]);
  },
};

