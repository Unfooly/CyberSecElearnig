import Link from 'next/link';
import { BarChart3 } from 'lucide-react';
import Card from '@/components/ui/Card';
import { FOCUS_RING } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import { visibilityDelayNote } from '@/lib/dashboard-format';
import type { RiskGroupRow, RiskGroups } from '@/lib/dashboard-insights-types';
import RiskGroupPeople from './RiskGroupPeople';
import { GROUP_COPY, MANAGEMENT_SETUP } from './risk-groups-copy';

// „Grupy ryzyka” (D-239, etap B1): ile osób jest w każdej grupie (agregat organizacji, pasek = odsetek wszystkich osób). Liczba od 3 osób
// (0 też) - 1-2 osoby API zwraca jako null i pokazujemy „mniej niż 3 osoby”. Kierownictwo bez ścieżki NIS2 (D-241): bez wskazanej ścieżki
// zarządu albo oznaczonego kierownictwa - wiersz ze wskazówką i odnośnikiem, bez liczby. Kliknięcia z opóźnieniem widoczności (API). Automatyczne reakcje
// (przypisanie kursu, przypomnienie) to etap C. Lista osób - tylko przez bramkę wyników osobowych (RiskGroupPeople).

const peopleWord = (count: number) => plural(count, 'osoba', 'osoby', 'osób');

function GroupRow({ group, total, minCount }: { group: RiskGroupRow; total: number; minCount: number }) {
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
        <span className="block text-sm font-semibold">{copy.label}</span>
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

export default function RiskGroupsCard({ riskGroups, delayMinutes }: { riskGroups: RiskGroups | null; delayMinutes: number }) {
  const delay = visibilityDelayNote(delayMinutes);
  return (
    <Card role="region" aria-labelledby="risk-groups-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-2.5">
        <BarChart3 size={20} className="mt-0.5 text-accent" aria-hidden="true" />
        <div>
          <h2 id="risk-groups-heading" className="text-lg font-bold tracking-[-0.01em]">
            Grupy ryzyka
          </h2>
          <p className="text-xs text-muted">
            {riskGroups
              ? `Osoby z podobną potrzebą szkoleniową · pasek = odsetek wszystkich osób (${riskGroups.people})`
              : 'Osoby z podobną potrzebą szkoleniową'}
          </p>
        </div>
      </div>
      {riskGroups === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać grup ryzyka. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border">
            {riskGroups.groups.map((group) => (
              <GroupRow key={group.kind} group={group} total={riskGroups.people} minCount={riskGroups.minCount} />
            ))}
          </ul>
          <p className="text-xs text-muted">
            Liczbę pokazujemy od {riskGroups.minCount} {plural(riskGroups.minCount, 'osoby', 'osób', 'osób')}, żeby nie wskazywać konkretnych ludzi. Grupy kliknięć
            wypełnią się po kampaniach phishingowych, zaległości - po terminach szkoleń obowiązkowych.{delay ? ` ${delay}.` : ''} Automatyczne
            reakcje dla grup - wkrótce.
          </p>
          <RiskGroupPeople />
        </>
      )}
    </Card>
  );
}
