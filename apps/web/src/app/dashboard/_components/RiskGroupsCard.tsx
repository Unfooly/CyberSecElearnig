import Link from 'next/link';
import { FOCUS_RING } from '@/components/ui/Button';
import InfoTip from '@/components/ui/InfoTip';
import DashCard, { Bar } from './DashCard';
import { plural } from '@/lib/plural';
import { visibilityDelayNote } from '@/lib/dashboard-format';
import Pill from '@/components/ui/Pill';
import type { RiskGroupRow, RiskGroups } from '@/lib/dashboard-insights-types';
import type { ReactionGroup, ReactionHistoryEntry, RiskGroupReactions } from '@/lib/risk-group-reactions';
import RiskGroupPeople from './RiskGroupPeople';
import RiskGroupReactionsButton from './RiskGroupReactionsButton';
import { GROUP_COPY, MANAGEMENT_SETUP } from './risk-groups-copy';

// „Grupy ryzyka” (D-239, etap B1): ile osób jest w każdej grupie (agregat organizacji, pasek = odsetek wszystkich osób). Liczba od 3 osób
// (0 też) - 1-2 osoby API zwraca jako null i pokazujemy „mniej niż 3 osoby”. Kierownictwo bez ścieżki NIS2 (D-241): bez wskazanej ścieżki
// zarządu albo oznaczonego kierownictwa - wiersz ze wskazówką i odnośnikiem, bez liczby. Kliknięcia z opóźnieniem widoczności (API).
// Reakcje automatyczne (D-244): przycisk otwiera ustawienia, znacznik „auto” przy grupach z włączoną reakcją. Lista osób - tylko przez
// bramkę wyników osobowych (RiskGroupPeople).

const peopleWord = (count: number) => plural(count, 'osoba', 'osoby', 'osób');

function AutoBadge() {
  return (
    <span className="ml-2 inline-block align-middle">
      <Pill tone="acc">
        <span aria-hidden="true">auto</span>
        <span className="sr-only">reakcja automatyczna włączona</span>
      </Pill>
    </span>
  );
}

// Wiersz wg makiety (D-299): nazwa grupy, pasek (odsetek wszystkich osób), liczba. 1-2 osoby - „< 3”; kierownictwo bez danych - kreska, a
// co zrobić - w dymku „i” z odnośnikiem.
const ROW = 'grid min-h-[39px] grid-cols-[minmax(0,1fr)_minmax(60px,140px)_44px] items-center gap-3.5 text-[14.5px]';

function GroupRow({ group, total, minCount, auto }: { group: RiskGroupRow; total: number; minCount: number; auto: boolean }) {
  const copy = GROUP_COPY[group.kind];
  if (!group.available) {
    // Kierownictwo (D-241): brak ścieżki zarządu albo oznaczonego kierownictwa - kreska, wskazówka z odnośnikiem w dymku.
    const setup = group.unavailableReason ? MANAGEMENT_SETUP[group.unavailableReason] : null;
    return (
      <li className={ROW} data-unavailable="true">
        <span className="flex min-w-0 items-center gap-1.5">
          {copy.short}
          <InfoTip label={`${copy.label}: brak danych`}>
            {setup ? (
              <Link href={setup.href} className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
                {setup.text}
              </Link>
            ) : (
              copy.detail
            )}
          </InfoTip>
        </span>
        <Bar value={0} />
        <b className="text-right font-extrabold">
          <span aria-hidden="true">–</span>
          <span className="sr-only">niedostępne</span>
        </b>
      </li>
    );
  }
  const share = group.count !== null && total > 0 ? Math.round((group.count / total) * 100) : null;
  return (
    <li className={ROW}>
      <span className="min-w-0" title={copy.detail}>
        {copy.short}
        {/* Opis grupy był widoczny pod nazwą - teraz w `title` dla myszy i tutaj dla czytnika (dotyk: dymek karty). */}
        <span className="sr-only">: {copy.detail}</span>
        {auto && <AutoBadge />}
      </span>
      <Bar value={share !== null && group.count !== 0 ? Math.max(share, 3) : 0} />
      {group.count === null ? (
        <b className="text-right font-extrabold">
          <span aria-hidden="true">&lt; {minCount}</span>
          <span className="sr-only">
            mniej niż {minCount} {peopleWord(minCount)}
          </span>
        </b>
      ) : (
        <b className="text-right font-extrabold [font-variant-numeric:tabular-nums]">
          {group.count}
          <span className="sr-only">
            {` ${peopleWord(group.count)}`}
            {share !== null ? `, ${share}% wszystkich osób` : ''}
          </span>
        </b>
      )}
    </li>
  );
}

export default function RiskGroupsCard({
  riskGroups,
  delayMinutes,
  autoReactions = [],
  timezone,
  reactionsPreview,
}: {
  riskGroups: RiskGroups | null;
  delayMinutes: number;
  /** Grupy z włączoną reakcją automatyczną (D-244) - znacznik „auto”. */
  autoReactions?: readonly ReactionGroup[];
  /** Strefa organizacji - daty w historii zmian reakcji. */
  timezone?: string;
  /** Tylko podgląd /dev/dashboard-harness: dane okna reakcji bez pobierania. */
  reactionsPreview?: { data: RiskGroupReactions; history: ReactionHistoryEntry[]; open?: boolean };
}) {
  const delay = visibilityDelayNote(delayMinutes);
  const auto = new Set<string>(autoReactions);
  return (
    <DashCard
      title="Grupy ryzyka"
      titleId="risk-groups-heading"
      action={
        riskGroups !== null && (
          <>
            <InfoTip label="Grupy ryzyka: jak czytać" align="right">
              Osoby z podobną potrzebą szkoleniową; pasek to odsetek wszystkich osób ({riskGroups.people}). Liczbę pokazujemy od{' '}
              {riskGroups.minCount} {plural(riskGroups.minCount, 'osoby', 'osób', 'osób')}, żeby nie wskazywać konkretnych ludzi. Grupy kliknięć
              wypełnią się po kampaniach phishingowych, zaległości - po terminach szkoleń obowiązkowych.{delay ? ` ${delay}.` : ''} Reakcje
              automatyczne (kurs, ścieżka, przypomnienie) są domyślnie wyłączone - „auto” przy grupie oznacza włączoną.
            </InfoTip>
            <span className="print:hidden">
              <RiskGroupReactionsButton
                timezone={timezone}
                initialData={reactionsPreview?.data}
                initialHistory={reactionsPreview?.history}
                defaultOpen={reactionsPreview?.open}
              />
            </span>
          </>
        )
      }
    >
      {riskGroups === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać grup ryzyka. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          <ul className="flex flex-col">
            {riskGroups.groups.map((group) => (
              <GroupRow key={group.kind} group={group} total={riskGroups.people} minCount={riskGroups.minCount} auto={auto.has(group.kind)} />
            ))}
          </ul>
          <RiskGroupPeople />
        </>
      )}
    </DashCard>
  );
}
