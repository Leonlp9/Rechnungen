// Welcher Baustein zu welchem Eintrag im Layout gehört. Kennzahlen stehen in
// Kennzahlen.tsx, alles andere in Diagramme, Listen und Karten.

import { lazy, Suspense } from 'react';
import type { ElementType } from '@/types/dashboard';
import { Skeleton } from '@/components/ui/skeleton';
import { useDashboardContext } from './DashboardContext';
import { kennzahl } from './Kennzahlen';
import {
  AbschreibungJahreBaustein, JahreBaustein, JahresprognoseBaustein, Letzte28TageBaustein, MonatsverlaufBaustein, StandGesamtBaustein, StandImJahrBaustein, TageBaustein,
} from './Diagramme';
import {
  AbosBaustein, AbschreibungArtBaustein, Erwartet28TageBaustein, ErwartetMonatBaustein, GroessteBelegeBaustein, KategorienBaustein, KundenBaustein, LetzteBelegeBaustein,
  MonatstabelleBaustein, PrivatBaustein, VorjahrTabelleBaustein,
} from './Listen';

export { ELEMENT_LABELS } from './elementCatalog';

// Bringen Karte, Postfach oder Systemaufrufe mit – erst laden, wenn sie auf der Tafel liegen
const karte = <K extends keyof typeof import('./Karten')>(name: K) => lazy(() => import('./Karten').then((m) => ({ default: m[name] })));
const AnschaffungenBaustein = karte('AnschaffungenBaustein');
const RestwerteBaustein = karte('RestwerteBaustein');
const VermoegenBaustein = karte('VermoegenBaustein');
const KleinunternehmerBaustein = karte('KleinunternehmerBaustein');
const FahrtenbuchBaustein = karte('FahrtenbuchBaustein');
const FahrtenkarteBaustein = karte('FahrtenkarteBaustein');
const SpeicherBaustein = karte('SpeicherBaustein');
const RecentEmailsCard = lazy(() => import('./RecentEmailsCard').then((m) => ({ default: m.RecentEmailsCard })));
const PartnerCard = lazy(() => import('./PartnerCard').then((m) => ({ default: m.PartnerCard })));

interface Props {
  type: ElementType;
  settingsOpen?: boolean;
  onSettingsClose?: () => void;
}

export function DashboardElementNode(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-full min-h-[120px] w-full rounded-xl" />}>
      <Inhalt {...props} />
    </Suspense>
  );
}

function Inhalt({ type, settingsOpen, onSettingsClose }: Props) {
  const { loading, invoices, selectedYear, selectedMonth, editMode } = useDashboardContext();
  switch (type) {
    // Diagramme
    case 'chart-revenue': return <MonatsverlaufBaustein />;
    case 'chart-cashflow': return <StandImJahrBaustein />;
    case 'chart-last28days': return <Letzte28TageBaustein />;
    case 'chart-month': return <TageBaustein />;
    case 'chart-jahresprognose': return <JahresprognoseBaustein />;
    case 'chart-gesamt-revenue': return <JahreBaustein />;
    case 'chart-gesamt-cashflow': return <StandGesamtBaustein />;
    case 'chart-afa-timeline': return <AbschreibungJahreBaustein />;
    // Ranglisten
    case 'chart-category-donut': return <KategorienBaustein />;
    case 'chart-afa-typ': return <AbschreibungArtBaustein />;
    case 'chart-afa-donut': return <AbschreibungArtBaustein anteile />;
    case 'list-top-partner': return <KundenBaustein />;
    // Listen und Tabellen
    case 'list-recent-invoices': return <LetzteBelegeBaustein />;
    case 'list-top-einnahmen': return <GroessteBelegeBaustein art="einnahme" />;
    case 'list-top-ausgaben': return <GroessteBelegeBaustein art="ausgabe" />;
    case 'list-forecast': return <ErwartetMonatBaustein />;
    case 'list-forecast-28d': return <Erwartet28TageBaustein />;
    case 'list-abos': return <AbosBaustein />;
    case 'card-monatsuebersicht': return <MonatstabelleBaustein />;
    case 'card-jahresvergleich': return <VorjahrTabelleBaustein />;
    case 'card-sonderausgaben': return <PrivatBaustein />;
    // Karten
    case 'card-afa-uebersicht': return <AnschaffungenBaustein />;
    case 'card-investitionsspiegel': return <RestwerteBaustein />;
    case 'card-vermoegenscheck': return <VermoegenBaustein />;
    case 'kpi-kleinunternehmer': return <KleinunternehmerBaustein />;
    case 'card-fahrtenbuch': return <FahrtenbuchBaustein />;
    case 'chart-fahrt-map': return <FahrtenkarteBaustein />;
    case 'card-system-stats': return <SpeicherBaustein />;
    case 'list-recent-emails':
      return <RecentEmailsCard editMode={editMode} settingsOpen={settingsOpen} onSettingsClose={onSettingsClose} />;
    case 'card-partner':
      return (
        <PartnerCard
          loading={loading} invoices={invoices} selectedYear={selectedYear} selectedMonth={selectedMonth}
          editMode={editMode} settingsOpen={settingsOpen} onSettingsClose={onSettingsClose}
        />
      );
    default:
      return kennzahl(type) ?? <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">Dieses Element gibt es nicht mehr. Du kannst es entfernen.</div>;
  }
}
