'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useTransition } from 'react';
import { FOCUS_RING } from '@/components/ui/Button';
import { SelectField } from '@/components/ui/Fields';
import type { Leaderboard } from '@/lib/gamification-types';
import { RANKING_PERIODS, rankingHref, type RankingFilter } from '@/lib/ranking-filter';

/**
 * Pasek nad rankingiem (D-346): okres, dział i własna pozycja. Filtry są w adresie strony - dane liczy serwer, a „wstecz” i odświeżenie
 * działają. Okres to linki; lista działów ma tylko działy od 5 osób (z API), bez nich nie ma czego wybierać i lista się nie pokazuje.
 */
export default function RankingToolbar({ filter, leaderboard }: { filter: RankingFilter; leaderboard: Leaderboard }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const selectId = useId();
  const { departments, me, total, available } = leaderboard;
  // Dział z adresu spoza listy (stary link, dział spadł poniżej 5 osób): osobna pozycja, żeby lista nie udawała „Wszystkie działy”.
  const unknownDepartment = filter.departmentId !== null && !departments.some((department) => department.id === filter.departmentId);

  return (
    <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center" data-testid="ranking-toolbar" aria-busy={pending || undefined}>
      <nav aria-label="Okres rankingu" className="flex gap-1 rounded-btn border border-border bg-surface p-1">
        {RANKING_PERIODS.map((period) => {
          const active = period.key === filter.period;
          return (
            <Link
              key={period.key}
              href={rankingHref({ ...filter, period: period.key })}
              scroll={false}
              aria-current={active ? 'true' : undefined}
              className={`inline-flex h-11 flex-1 items-center justify-center whitespace-nowrap rounded px-2.5 text-sm font-medium sm:px-3 md:h-9 md:flex-none ${FOCUS_RING} ${
                active ? 'bg-accent-solid text-white' : 'text-muted hover:bg-hover hover:text-ink'
              }`}
            >
              {period.label}
            </Link>
          );
        })}
      </nav>
      {(departments.length > 0 || unknownDepartment) && (
        <>
          <label htmlFor={selectId} className="sr-only">
            Dział
          </label>
          <SelectField
            id={selectId}
            className="md:w-56"
            value={filter.departmentId ?? ''}
            onChange={(event) => {
              const departmentId = event.target.value || null;
              startTransition(() => router.push(rankingHref({ ...filter, departmentId }), { scroll: false }));
            }}
          >
            <option value="">Wszystkie działy</option>
            {unknownDepartment && <option value={filter.departmentId ?? ''}>Niedostępny dział</option>}
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </SelectField>
        </>
      )}
      {available && me && (
        <p className="text-sm tabular-nums text-muted md:ml-auto" data-testid="ranking-position">
          Twoja pozycja:{' '}
          <span className="font-semibold text-accent-ink">
            #{me.rank} z {total}
          </span>
        </p>
      )}
    </div>
  );
}
