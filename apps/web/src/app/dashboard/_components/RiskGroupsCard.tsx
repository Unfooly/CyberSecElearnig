import Link from 'next/link';
import { BarChart3 } from 'lucide-react';
import Card from '@/components/ui/Card';
import { FOCUS_RING } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import { visibilityDelayNote } from '@/lib/dashboard-format';
import Pill from '@/components/ui/Pill';
import type { RiskGroupRow, RiskGroups } from '@/lib/dashboard-insights-types';
import type { ReactionGroup, ReactionHistoryEntry, RiskGroupReactions } from '@/lib/risk-group-reactions';
import RiskGroupPeople from './RiskGroupPeople';
import InfoTip from './InfoTip';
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

function GroupRow({ group, total, minCount, auto }: { group: RiskGroupRow; total: number; minCount: number; auto: boolean }) {
  const copy = GROUP_COPY[group.kind];
  if (!group.available) {
    // Kierownictwo (D-241): brak ścieżki zarządu albo oznaczonego kierownictwa - wskazówka z odnośnikiem zamiast liczby.
    const setup = group.unavailableReason ? MANAGEMENT_SETUP[group.unavailableReason] : null;
    return (
      <li className="grid grid-cols-1 gap-1 py-3" data-unavailable="true">
        <span className="text-sm font-semibold text-ink-2">
          {copy.label}
          <span className="sr-only"> (niedostępne)</span>
        </span>
        {setup ? (
          <Link href={setup.href} className={`w-fit rounded text-xs font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
            {setup.text}
          </Link>
        ) : (
          <span className="text-xs text-muted">{copy.detail}</span>
        )}
      </li>
    );
  }
  const share = group.count !== null && total > 0 ? Math.round((group.count / total) * 100) : null;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_7rem]">
      <span className="min-w-0">
        <span className="block text-sm font-semibold">
          {copy.label}
          {auto && <AutoBadge />}
        </span>
        <span className="block text-xs text-muted">{copy.detail}</span>
      </span>
      <span className="order-3 col-span-2 h-1.5 rounded-full bg-border sm:order-none sm:col-span-1" aria-hidden="true">
        {share !== null && group.count !== 0 && <span className={`block h-1.5 rounded-full ${copy.bar}`} style={{ width: `${Math.max(share, 2)}%` }} />}
      </span>
      {group.count === null ? (
        <span className="text-right text-xs text-muted">
          mniej niż {minCount} {peopleWord(minCount)}
        </span>
      ) : (
        <span className="text-right text-base font-bold [font-variant-numeric:tabular-nums]">
          {group.count}
          <span className="sr-only">
            {` ${peopleWord(group.count)}`}
            {share !== null ? `, ${share}% wszystkich osób` : ''}
          </span>
        </span>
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
    <Card role="region" aria-labelledby="risk-groups-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <BarChart3 size={20} className="mt-0.5 text-accent" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-1.5">
              <h2 id="risk-groups-heading" className="text-lg font-bold tracking-[-0.01em]">
                Grupy ryzyka
              </h2>
              {riskGroups && (
                <InfoTip label="Jak liczymy grupy ryzyka" icon>
                  Pasek to odsetek wszystkich osób w organizacji ({riskGroups.people}). Liczbę pokazujemy od {riskGroups.minCount}{' '}
                  {plural(riskGroups.minCount, 'osoby', 'osób', 'osób')}, żeby nie wskazywać konkretnych ludzi. Grupy kliknięć wypełnią się po
                  kampaniach phishingowych, zaległości - po terminach szkoleń obowiązkowych.{delay ? ` ${delay}.` : ''} Reakcje automatyczne (kurs,
                  ścieżka, przypomnienie) są domyślnie wyłączone - „auto” przy grupie oznacza włączoną.
                </InfoTip>
              )}
            </div>
            <p className="text-xs text-muted">Osoby z podobną potrzebą szkoleniową</p>
          </div>
        </div>
        {riskGroups !== null && (
          <div className="print:hidden">
            <RiskGroupReactionsButton
              timezone={timezone}
              initialData={reactionsPreview?.data}
              initialHistory={reactionsPreview?.history}
              defaultOpen={reactionsPreview?.open}
            />
          </div>
        )}
      </div>
      {riskGroups === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać grup ryzyka. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border">
            {riskGroups.groups.map((group) => (
              <GroupRow key={group.kind} group={group} total={riskGroups.people} minCount={riskGroups.minCount} auto={auto.has(group.kind)} />
            ))}
          </ul>
          <RiskGroupPeople />
        </>
      )}
    </Card>
  );
}
