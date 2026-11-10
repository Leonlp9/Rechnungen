import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SettingsRow, SettingsSection } from '@/components/settings/SettingsRow';
import { cn } from '@/lib/utils';
import { FormGroup, FormRow, FIELD } from '@/components/ui/form-list';
import { ListGroup, ListRow } from '@/components/ui/list-group';
import { Segmented } from '@/components/ui/segmented';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useAppStore } from '@/store';
import { werteFuer } from '@/lib/steuer/jahreswerte';
import { Switch } from '@/components/ui/switch';

/**
 * Die Profilfelder. `label` ist die ausführliche Beschriftung für den
 * Rechner; auf dem Handy stehen Beschriftung und Feld nebeneinander in einer
 * Zeile, dort passt nur `short` – der erklärende Teil wird zum Platzhalter.
 * `group` fasst die Felder auf dem Handy zu Abschnitten zusammen.
 */
export const PROFILE_FIELDS = [
  // Reihenfolge und Beschriftung sind hier nicht Kosmetik. Vorher stand das
  // einzeilige Feld oben und hiess „für Rechnungsvorlagen", während Straße, PLZ
  // und Stadt als „für XRechnung" abgetan wurden – als gingen sie die gedruckte
  // Rechnung nichts an. Wer sich daran hielt, bekam eine Rechnung ohne
  // Postleitzahl, und die ist nach § 14 Abs. 4 Nr. 1 UStG unvollständig.
  { key: 'profile_name', label: 'Name / Firma', short: 'Name', hint: 'Name oder Firma', group: 'Anschrift' },
  { key: 'profile_street', label: 'Straße & Hausnummer', short: 'Straße', hint: 'Straße & Hausnummer', group: 'Anschrift' },
  { key: 'profile_zip', label: 'Postleitzahl', short: 'PLZ', hint: 'Postleitzahl', group: 'Anschrift' },
  { key: 'profile_city', label: 'Stadt', short: 'Stadt', hint: 'Stadt', group: 'Anschrift' },
  { key: 'profile_country', label: 'Land-Code (ISO 3166, z.B. DE)', short: 'Land', hint: 'DE', group: 'Anschrift' },
  { key: 'profile_address', label: 'Adresse einzeilig – nur als Ersatz', short: 'Adresse', hint: 'Nur genutzt, wenn Straße, PLZ oder Stadt fehlen', group: 'Anschrift' },
  { key: 'profile_tax_number', label: 'Steuernummer (z.B. 123/456/78901)', short: 'Steuernummer', hint: '123/456/78901', group: 'Steuer' },
  { key: 'profile_w_idnr', label: 'W-IdNr. – Wirtschafts-Identifikationsnummer', short: 'W-IdNr.', hint: 'Wirtschafts-Ident.-Nr.', group: 'Steuer' },
  { key: 'profile_vat_id', label: 'USt-IdNr. (z.B. DE123456789 – für XRechnung & Regelbesteuerung)', short: 'USt-IdNr.', hint: 'DE123456789', group: 'Steuer' },
  { key: 'profile_finanzamt', label: 'Finanzamt', short: 'Finanzamt', hint: 'Zuständiges Finanzamt', group: 'Steuer' },
  { key: 'profile_iban', label: 'IBAN', short: 'IBAN', hint: 'DE00 0000 0000 0000 0000 00', group: 'Bank' },
  { key: 'profile_bic', label: 'BIC', short: 'BIC', hint: 'BIC', group: 'Bank' },
  { key: 'profile_email', label: 'E-Mail', short: 'E-Mail', hint: 'name@beispiel.de', group: 'Kontakt' },
  { key: 'profile_phone', label: 'Telefon', short: 'Telefon', hint: 'Telefonnummer', group: 'Kontakt' },
  { key: 'profile_business_type', label: 'Branche / Tätigkeit (z.B. "Softwareentwicklung, Freelancer")', short: 'Branche', hint: 'z.B. Softwareentwicklung', group: 'Kontakt' },
] as const;

/** Reihenfolge der Abschnitte auf dem Handy */
const PROFILE_GROUPS = ['Anschrift', 'Steuer', 'Bank', 'Kontakt'] as const;

const RECHTSFORM_OPTIONS = [
  { value: 'angestellt' as const, label: 'Angestellt', desc: 'Festes Arbeitsverhältnis. Kein Betrieb, keine Umsatzsteuer – dafür Werbungskosten, Sonderausgaben und § 35a in der Steuererklärung (Anlage N).' },
  { value: 'freiberufler' as const, label: 'Freiberufler', desc: '§ 18 EStG – Katalogberuf (Entwickler, Designer, Berater). Keine Gewerbesteuer, Anlage S.' },
  { value: 'gewerbetreibend' as const, label: 'Gewerbetreibend', desc: '§ 15 EStG – Gewerbeanmeldung, IHK-Pflicht. Gewerbesteuer ab 24.500 € Gewinn, Anlage G.' },
];

/** Kurzbezeichnung je Branchen-Profil – auch die Profilzeile zeigt sie. */
export const BRANCHEN_LABELS: Record<string, string> = {
  standard: 'Standard',
  content_creator: 'Content Creator',
  ecommerce: 'E-Commerce',
  handwerk: 'Handwerk',
  beratung: 'Beratung',
};

const BRANCHEN_OPTIONS = [
  { value: 'standard' as const, label: 'Standard', desc: 'Allgemein – Dienstleistung, IT, Büro, sonstige Freelancer-Tätigkeit.' },
  { value: 'content_creator' as const, label: 'Content Creator', desc: 'Streamer, YouTuber, Influencer. Kategorien: Donations, Sponsoring, Affiliate, Reverse Charge.' },
  { value: 'ecommerce' as const, label: 'E-Commerce', desc: 'Online-Handel, Dropshipping, Amazon FBA. Reverse Charge für internationale Plattformen.' },
  { value: 'handwerk' as const, label: 'Handwerk', desc: 'Handwerksbetrieb, Bauleistungen, Werkstatt. Standard-Kategorien.' },
  { value: 'beratung' as const, label: 'Beratung', desc: 'Consulting, Coaching, Agentur. Standard-Kategorien.' },
];

const STEUER_OPTIONS = [
  { value: 'kleinunternehmer' as const, label: 'Kleinunternehmer', desc: 'Keine Umsatzsteuer auf Rechnungen. Seit 2025 gilt: höchstens 25.000 € Gesamtumsatz im Vorjahr und höchstens 100.000 € im laufenden Jahr. Die Vorjahresgrenze wirkt ab dem 1. Januar, die 100.000 € sofort.' },
  { value: 'regelbesteuerung' as const, label: 'Regelbesteuerung', desc: 'USt-pflichtig – du weist Umsatzsteuer aus und führst sie ab. Dashboard zeigt deine Einnahmen ohne Grenzbalken.' },
];

interface ProfilTabProps {
  profile: Record<string, string>;
  setProfile: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  profileSaving: boolean;
  saveProfile: () => void;
}

export function ProfilTab({ profile, setProfile, profileSaving, saveProfile }: ProfilTabProps) {
  const steuerregelung = useAppStore((s) => s.steuerregelung);
  const setSteuerregelung = useAppStore((s) => s.setSteuerregelung);
  const rechtsform = useAppStore((s) => s.rechtsform);
  const setRechtsform = useAppStore((s) => s.setRechtsform);
  const branchenprofil = useAppStore((s) => s.branchenprofil);
  const setBranchenprofil = useAppStore((s) => s.setBranchenprofil);
  const isMobile = useIsMobile();
  const angestellt = rechtsform === 'angestellt';

  // Steuerprofil: Diese Angaben entscheiden über Beitragssätze, Freibeträge
  // und Abzugsgrenzen. Vorher galten überall dieselben Annahmen – ledig, ohne
  // Kinder, ohne Kirchensteuer, Fahrzeug im Privatvermögen.
  const verheiratet = useAppStore((s) => s.verheiratet);
  const setVerheiratet = useAppStore((s) => s.setVerheiratet);
  const kinder = useAppStore((s) => s.kinder);
  const setKinder = useAppStore((s) => s.setKinder);
  const kirchensteuerSatz = useAppStore((s) => s.kirchensteuerSatz);
  const setKirchensteuerSatz = useAppStore((s) => s.setKirchensteuerSatz);
  const gewerbesteuerHebesatz = useAppStore((s) => s.gewerbesteuerHebesatz);
  const gruendungsjahr = useAppStore((s) => s.gruendungsjahr);
  const setGruendungsjahr = useAppStore((s) => s.setGruendungsjahr);
  const setGewerbesteuerHebesatz = useAppStore((s) => s.setGewerbesteuerHebesatz);
  const fahrzeugImBetriebsvermoegen = useAppStore((s) => s.fahrzeugImBetriebsvermoegen);
  const setFahrzeugImBetriebsvermoegen = useAppStore((s) => s.setFahrzeugImBetriebsvermoegen);
  const kvKrankengeld = useAppStore((s) => s.kvKrankengeld);
  const setKvKrankengeld = useAppStore((s) => s.setKvKrankengeld);
  const grundfreibetragManuell = useAppStore((s) => s.grundfreibetragManuell);
  const setGrundfreibetragManuell = useAppStore((s) => s.setGrundfreibetragManuell);
  const jahr = useAppStore((s) => s.selectedYear);
  const werte = werteFuer(jahr);

  /**
   * Zwei Angaben, die sich widersprechen können, und die niemand von selbst
   * bemerkt – sie stehen an verschiedenen Stellen und wirken erst im
   * Steuerbericht.
   */
  const hinweise: string[] = [];
  if (branchenprofil === 'content_creator' && rechtsform === 'freiberufler') {
    hinweise.push(
      'Branche „Content Creator" und Rechtsform „Freiberufler" passen selten zusammen: Streaming, '
      + 'YouTube und Influencer-Tätigkeit gelten in aller Regel als Gewerbebetrieb nach § 15 EStG, '
      + 'nicht als Katalogberuf nach § 18 EStG. Das entscheidet über Gewerbeanmeldung, Gewerbesteuer '
      + 'und darüber, ob die Anlage G oder die Anlage S zur Steuererklärung gehört.',
    );
  }
  if (rechtsform === 'angestellt' && steuerregelung === 'regelbesteuerung') {
    hinweise.push(
      'Als Angestellter führst du keinen Betrieb – eine Steuerregelung brauchst du nur, wenn du '
      + 'nebenbei selbständig bist. Dann passt „Angestellt" als Rechtsform nicht.',
    );
  }

  // ── Handy: Gruppenlisten statt Karten mit gestapelten Feldern ──
  // Beschriftung über Feld ergab auf 375 px eine endlose Kolonne, in der der
  // Zusammenhang verloren ging. Hier steht die Beschriftung links, der Wert
  // rechts, und die Felder sind nach Themen gruppiert – so wie die
  // Einstellungen eines Telefons aufgebaut sind.
  if (isMobile) {
    return (
      <div className="space-y-8">
        {PROFILE_GROUPS.map((group) => (
          <FormGroup
            key={group}
            title={group}
            footer={
              group === 'Steuer'
                ? 'Straße, PLZ, Stadt und USt-IdNr. werden für den XRechnung-Export benötigt.'
                : undefined
            }
          >
            {PROFILE_FIELDS.filter((f) => f.group === group).map((f) => (
              <FormRow key={f.key} label={f.short}>
                <input
                  className={FIELD}
                  value={profile[f.key] ?? ''}
                  onChange={(e) => setProfile((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  placeholder={f.hint}
                />
              </FormRow>
            ))}
          </FormGroup>
        ))}

        <Button className="h-[50px] w-full text-[17px] font-semibold" onClick={saveProfile} disabled={profileSaving}>
          {profileSaving ? 'Speichere …' : 'Speichern'}
        </Button>

        {/* Zwei Möglichkeiten passen als Schalter nebeneinander … */}
        <div className="space-y-2">
          <h2 data-list-title className="px-4 text-[13px] font-medium text-muted-foreground">
            Rechtlicher Status
          </h2>
          <Segmented
            value={rechtsform}
            onChange={setRechtsform}
            options={RECHTSFORM_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
          <p className="px-4 text-[13px] leading-snug text-muted-foreground">
            {RECHTSFORM_OPTIONS.find((o) => o.value === rechtsform)?.desc}
          </p>
        </div>

        {/* Wer angestellt ist, hat weder Branchen-Profil noch Umsatzsteuer –
            beides gehört zum Betrieb. Stattdessen der Hinweis, wo das Gehalt
            hingehört. */}
        {angestellt ? (
          <ListGroup
            title="Angestellt"
            footer="Dein Gehalt trägst du unter „Gehalt“ ein – dafür gibt es keine Belege. Alles, was du für die Steuererklärung sammelst (Fahrten, Arbeitsmittel, Handwerker, Versicherungen), legst du wie gewohnt als Beleg ab."
          >
            <ListRow
              label="Umsatzsteuer"
              hint="Als Angestellter weist du keine Umsatzsteuer aus"
              value="entfällt"
              noChevron
            />
            <ListRow
              label="Krankenversicherung"
              hint="Zieht dein Arbeitgeber vom Lohn ab"
              value="über den Lohn"
              noChevron
            />
          </ListGroup>
        ) : (
        <ListGroup
          title="Branchen-Profil"
          footer="Schaltet branchenspezifische Kategorien frei – etwa Donations, Sponsoring oder Reverse Charge."
        >
          {BRANCHEN_OPTIONS.map((o) => (
            <ListRow
              key={o.value}
              label={o.label}
              hint={o.desc}
              active={branchenprofil === o.value}
              // Kein Chevron: Die Zeile führt nirgendwohin, sie wählt aus.
              noChevron
              onClick={() => setBranchenprofil(o.value)}
            />
          ))}
        </ListGroup>
        )}

        {!angestellt && (
          <div className="space-y-2">
            <h2 data-list-title className="px-4 text-[13px] font-medium text-muted-foreground">
              Steuer-Modus
            </h2>
            <Segmented
              value={steuerregelung}
              onChange={setSteuerregelung}
              options={STEUER_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
            <p className="px-4 text-[13px] leading-snug text-muted-foreground">
              {STEUER_OPTIONS.find((o) => o.value === steuerregelung)?.desc}
            </p>
          </div>
        )}

        {hinweise.length > 0 && (
          <div className="space-y-2 px-4">
            {hinweise.map((h, i) => (
              <p key={i} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-[13px] leading-snug text-amber-900 dark:border-amber-800">
                {h}
              </p>
            ))}
          </div>
        )}

        <FormGroup
          title="Persönliche Verhältnisse"
          footer="Bestimmt den Grundfreibetrag, die zumutbare Belastung bei außergewöhnlichen Belastungen und den Satz der Pflegeversicherung."
        >
          <FormRow label="Zusammenveranlagt">
            <Switch checked={verheiratet} onCheckedChange={setVerheiratet} />
          </FormRow>
          <FormRow label="Kinder">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              className={FIELD}
              value={kinder || ''}
              onChange={(e) => setKinder(Number(e.target.value) || 0)}
              placeholder="0"
            />
          </FormRow>
          <FormRow label="Kirchensteuer">
            <select
              className={FIELD}
              value={String(kirchensteuerSatz)}
              onChange={(e) => setKirchensteuerSatz(Number(e.target.value))}
            >
              <option value="0">keine</option>
              <option value="8">8 % (BW, BY)</option>
              <option value="9">9 % (übrige Länder)</option>
            </select>
          </FormRow>
        </FormGroup>

        {!angestellt && (
          <FormGroup
            title="Betrieb"
            footer="Der Hebesatz steht auf dem Gewerbesteuerbescheid oder auf der Seite deiner Gemeinde. Bis 400 % gleicht die Anrechnung nach § 35 EStG die Gewerbesteuer rechnerisch wieder aus."
          >
            {rechtsform === 'gewerbetreibend' && (
              <FormRow label="Hebesatz (%)">
                <input
                  type="number"
                  inputMode="decimal"
                  className={FIELD}
                  value={gewerbesteuerHebesatz || ''}
                  onChange={(e) => setGewerbesteuerHebesatz(Number(e.target.value) || 0)}
                  placeholder="400"
                />
              </FormRow>
            )}
            <FormRow
              label="Selbständig seit"
              hint="Das Jahr, in dem du angefangen hast. Im ersten Jahr gilt für Kleinunternehmer die Grenze von 25.000 € schon im laufenden Jahr."
            >
              <Input
                inputMode="numeric"
                className={FIELD}
                value={gruendungsjahr || ''}
                onChange={(e) => setGruendungsjahr(Number(e.target.value.replace(/\D/g, '').slice(0, 4)) || 0)}
                placeholder="Jahr"
              />
            </FormRow>
            <FormRow
              label="Fahrzeug im Betriebsvermögen"
              hint="Dann zählen die tatsächlichen Kosten, und die Kilometerpauschale aus dem Fahrtenbuch entfällt – beides zusammen wäre ein doppelter Abzug."
            >
              <Switch checked={fahrzeugImBetriebsvermoegen} onCheckedChange={setFahrzeugImBetriebsvermoegen} />
            </FormRow>
            <FormRow
              label="Krankengeldanspruch"
              hint={`Belegt einen neuen Beitragssatz mit ${werte.kvSatzAllgemein.toFixed(1).replace('.', ',')} % statt ${werte.kvSatzErmaessigt.toFixed(1).replace('.', ',')} % vor. Bestehende Sätze bleiben, wie sie sind.`}
            >
              <Switch checked={kvKrankengeld} onCheckedChange={setKvKrankengeld} />
            </FormRow>
          </FormGroup>
        )}

        <FormGroup
          title="Steuerwerte"
          footer={`Leer heißt: den amtlichen Wert des jeweiligen Jahres nehmen – für ${jahr} sind das ${werte.grundfreibetrag.toLocaleString('de-DE')} €. Nur eintragen, wenn du bewusst mit einem anderen Wert rechnen willst.`}
        >
          <FormRow label="Grundfreibetrag">
            <input
              type="number"
              inputMode="decimal"
              className={FIELD}
              value={grundfreibetragManuell || ''}
              onChange={(e) => setGrundfreibetragManuell(Number(e.target.value) || 0)}
              placeholder={String(werte.grundfreibetrag)}
            />
          </FormRow>
        </FormGroup>
      </div>
    );
  }

  // ── Rechner ──
  // Felder stehen in einem Raster, das ihrer Länge entspricht (PLZ schmal,
  // Stadt breit), statt als fünfzehn gleich breite Zeilen untereinander.
  const feld = (key: string, label: string, breite: string, platzhalter?: string) => (
    <div key={key} className={cn('space-y-1.5', breite)}>
      <Label htmlFor={`profil-${key}`} className="text-[13px] font-normal text-muted-foreground">{label}</Label>
      <Input
        id={`profil-${key}`}
        value={profile[key] ?? ''}
        onChange={(e) => setProfile((p) => ({ ...p, [key]: e.target.value }))}
        placeholder={platzhalter}
        className="h-9"
      />
    </div>
  );

  // Das einzeilige Adressfeld ist nur ein Ersatz für ältere Stände. Es
  // erscheint, solange die Einzelfelder nicht vollständig sind.
  const anschriftVollstaendig = ['profile_street', 'profile_zip', 'profile_city'].every((k) => (profile[k] ?? '').trim());

  /** Auswahl aus wenigen Möglichkeiten, jede mit einem Satz Erklärung. */
  const wahl = <T extends string>(
    name: string,
    aktuell: T,
    setzen: (v: T) => void,
    optionen: ReadonlyArray<{ value: T; label: string; desc: string }>,
    spalten: string,
  ) => (
    <div role="radiogroup" aria-label={name} className={cn('grid gap-2', spalten)}>
      {optionen.map((opt) => {
        const aktiv = aktuell === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={aktiv}
            onClick={() => setzen(opt.value)}
            className={cn(
              'relative rounded-lg border p-3 text-left transition-colors',
              aktiv ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:border-input',
            )}
          >
            {aktiv && (
              <span className="absolute top-2.5 right-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Check className="h-3 w-3" />
              </span>
            )}
            <p className="pr-6 text-sm font-medium">{opt.label}</p>
            <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{opt.desc}</p>
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <SettingsSection
        title="Absender"
        description="Steht auf deinen Rechnungen und in der E-Rechnung. Der KI-Assistent erkennt daran, ob ein Beleg von dir oder an dich ist."
        data-tutorial="settings-profile"
      >
        <div className="grid grid-cols-6 gap-x-3 gap-y-4 p-4">
          {feld('profile_name', 'Name oder Firma', 'col-span-6')}
          {feld('profile_street', 'Straße und Hausnummer', 'col-span-6')}
          {feld('profile_zip', 'PLZ', 'col-span-1')}
          {feld('profile_city', 'Ort', 'col-span-4')}
          {feld('profile_country', 'Land', 'col-span-1', 'DE')}
          {!anschriftVollstaendig && feld('profile_address', 'Anschrift in einer Zeile (nur solange oben etwas fehlt)', 'col-span-6')}
          {feld('profile_email', 'E-Mail', 'col-span-3', 'name@beispiel.de')}
          {feld('profile_phone', 'Telefon', 'col-span-3')}
          {feld('profile_business_type', 'Tätigkeit', 'col-span-6', 'z. B. Videoschnitt und Kanalbetreuung')}
        </div>
      </SettingsSection>

      <SettingsSection title="Steuer und Bank">
        <div className="grid grid-cols-6 gap-x-3 gap-y-4 p-4">
          {feld('profile_tax_number', 'Steuernummer', 'col-span-3', '123/456/78901')}
          {feld('profile_finanzamt', 'Finanzamt', 'col-span-3')}
          {feld('profile_vat_id', 'USt-IdNr.', 'col-span-3', 'DE123456789')}
          {feld('profile_w_idnr', 'Wirtschafts-IdNr.', 'col-span-3')}
          {feld('profile_iban', 'IBAN', 'col-span-4', 'DE00 0000 0000 0000 0000 00')}
          {feld('profile_bic', 'BIC', 'col-span-2')}
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <p className="text-[13px] text-muted-foreground">Änderungen an Absender, Steuer und Bank gelten erst nach dem Speichern.</p>
          <Button onClick={saveProfile} disabled={profileSaving}>
            {profileSaving ? 'Speichere …' : 'Speichern'}
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection
        title="So arbeitest du"
        description="Bestimmt, welche Kategorien, Auswertungen und Hinweise du siehst. Wirkt sofort."
        data-tutorial="settings-steuer"
      >
        <SettingsRow stacked label="Tätigkeit" hint="Entscheidet über Gewerbesteuer und die Anlage zur Steuererklärung.">
          {wahl('Tätigkeit', rechtsform, setRechtsform, RECHTSFORM_OPTIONS, 'grid-cols-3')}
        </SettingsRow>
        {!angestellt && (
          <SettingsRow stacked label="Umsatzsteuer" hint="Ob auf deinen Rechnungen Umsatzsteuer steht oder der Hinweis auf § 19 UStG.">
            {wahl('Umsatzsteuer', steuerregelung, setSteuerregelung, STEUER_OPTIONS, 'grid-cols-2')}
          </SettingsRow>
        )}
        <SettingsRow
          label="Branche"
          hint={BRANCHEN_OPTIONS.find((o) => o.value === branchenprofil)?.desc}
        >
          <Select value={branchenprofil} onValueChange={(v) => setBranchenprofil(v as typeof branchenprofil)}>
            <SelectTrigger className="w-48" aria-label="Branche"><SelectValue /></SelectTrigger>
            <SelectContent>
              {BRANCHEN_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </SettingsRow>
        {hinweise.map((h, i) => (
          <p key={i} className="px-4 py-3 text-[13px] leading-snug text-warning">{h}</p>
        ))}
      </SettingsSection>

      <SettingsSection
        title="Persönliche Steuerangaben"
        description="Für Freibeträge, Beitragssätze und die Steuerrücklage. Ohne Angaben rechnet die App mit: ledig, keine Kinder, keine Kirchensteuer."
      >
        <SettingsRow label="Zusammen veranlagt" hint="Verdoppelt den Grundfreibetrag und wendet den Splittingtarif an.">
          <Switch checked={verheiratet} onCheckedChange={setVerheiratet} aria-label="Zusammen veranlagt" />
        </SettingsRow>
        <SettingsRow label="Kinder" hint="Senkt den Satz der Pflegeversicherung und die zumutbare Belastung." htmlFor="profil-kinder">
          <Input
            id="profil-kinder"
            type="number"
            min={0}
            value={kinder || ''}
            onChange={(e) => setKinder(Number(e.target.value) || 0)}
            placeholder="0"
            className="w-20 text-right"
          />
        </SettingsRow>
        <SettingsRow label="Kirchensteuer" hint="Wird auf die Einkommensteuer aufgeschlagen.">
          <Select value={String(kirchensteuerSatz)} onValueChange={(v) => setKirchensteuerSatz(Number(v))}>
            <SelectTrigger className="w-64" aria-label="Kirchensteuer"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="0">Keine</SelectItem>
              <SelectItem value="8">8 % (Baden-Württemberg, Bayern)</SelectItem>
              <SelectItem value="9">9 % (übrige Länder)</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
        <SettingsRow
          label="Grundfreibetrag"
          hint={`Leer lassen nimmt den amtlichen Wert des jeweiligen Jahres – für ${jahr} sind das ${werte.grundfreibetrag.toLocaleString('de-DE')} €.`}
          htmlFor="profil-grundfreibetrag"
        >
          <div className="flex items-center gap-2">
            <Input
              id="profil-grundfreibetrag"
              type="number"
              value={grundfreibetragManuell || ''}
              onChange={(e) => setGrundfreibetragManuell(Number(e.target.value) || 0)}
              placeholder={String(werte.grundfreibetrag)}
              className="w-28 text-right"
            />
            <span className="text-sm text-muted-foreground">€</span>
          </div>
        </SettingsRow>
        {rechtsform === 'gewerbetreibend' && (
          <SettingsRow
            label="Hebesatz der Gewerbesteuer"
            hint="Steht auf dem Gewerbesteuerbescheid oder auf der Seite deiner Gemeinde."
            htmlFor="profil-hebesatz"
          >
            <div className="flex items-center gap-2">
              <Input
                id="profil-hebesatz"
                type="number"
                value={gewerbesteuerHebesatz || ''}
                onChange={(e) => setGewerbesteuerHebesatz(Number(e.target.value) || 0)}
                placeholder="400"
                className="w-24 text-right"
              />
              <span className="text-sm text-muted-foreground">%</span>
            </div>
          </SettingsRow>
        )}
        {!angestellt && (
          <SettingsRow
            label="Selbständig seit"
            hint="Das Jahr, in dem du angefangen hast. Im ersten Jahr gilt für Kleinunternehmer die Grenze von 25.000 € schon im laufenden Jahr."
          >
            <Input
              inputMode="numeric"
              className="h-9 w-24 text-right"
              value={gruendungsjahr || ''}
              onChange={(e) => setGruendungsjahr(Number(e.target.value.replace(/\D/g, '').slice(0, 4)) || 0)}
              placeholder="Jahr"
              aria-label="Selbständig seit (Jahr)"
            />
          </SettingsRow>
        )}
        {!angestellt && (
          <SettingsRow
            label="Fahrzeug gehört zum Betrieb"
            hint="Dann zählen die tatsächlichen Kosten (Tanken, Werkstatt) und die Kilometerpauschale entfällt. Die private Nutzung ist dafür zu versteuern."
          >
            <Switch checked={fahrzeugImBetriebsvermoegen} onCheckedChange={setFahrzeugImBetriebsvermoegen} aria-label="Fahrzeug gehört zum Betrieb" />
          </SettingsRow>
        )}
        {!angestellt && (
          <SettingsRow
            label="Anspruch auf Krankengeld"
            hint={`Neue Beitragssätze beginnen dann mit ${werte.kvSatzAllgemein.toFixed(1).replace('.', ',')} % statt ${werte.kvSatzErmaessigt.toFixed(1).replace('.', ',')} %. Bereits gespeicherte Sätze bleiben, wie sie sind.`}
          >
            <Switch checked={kvKrankengeld} onCheckedChange={setKvKrankengeld} aria-label="Anspruch auf Krankengeld" />
          </SettingsRow>
        )}
      </SettingsSection>
    </>
  );
}
