'use client';

import { useState } from 'react';
import { FOCUS_RING } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import InfoTip from '@/components/ui/InfoTip';
import Pill from '@/components/ui/Pill';
import ProgressBar from '@/components/ui/ProgressBar';
import type { DepartmentLeaderboard, DepartmentPeriod } from '@/lib/gamification-types';
import { plural } from '@/lib/plural';

const POINTS = new Intl.NumberFormat('pl-PL');

// Liga działów dla pracownika (makieta „ranking”, prawa kolumna; D-309, D-310): punkty na osobę z paskiem, „Twój dział”. Przełącznik
// okresu (bieżący kwartał / cały czas) tylko tutaj - XP osób nie ma okresów (D-307). Oba okresy przychodzą z serwera (bez BFF).
export default function DepartmentLeague({ quarter, all }: { quarter: DepartmentLeaderboard | null; all: DepartmentLeaderboard | null }) {
  const [period, setPeriod] = useState<DepartmentPeriod>('quarter');
  const data = period === 'quarter' ? quarter : all;
  const quarterLabel = quarter ? `${quarter.quarter.label} ${quarter.quarter.year}` : 'Kwartał';
  const max = Math.max(1, ...(data?.departments.map((row) => row.pointsPerPerson) ?? []));
  // Remis = to samo miejsce, jak w rankingu osób (D-309): 1 + liczba działów z większym wynikiem.
  const rankOf = (points: number) => 1 + (data?.departments.filter((row) => row.pointsPerPerson > points).length ?? 0);

  return (
    <Card className="p-5 sm:p-6" data-testid="department-league">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <h2 className="text-lg font-bold tracking-[-0.01em]">Działy</h2>
          <InfoTip label="Jak liczymy ranking działów">
            100 punktów za każdy ukończony moduł, przeliczone na osobę w dziale. Widać działy od 5 aktywnych osób; ranking działów pojawia
            się, gdy są co najmniej dwa takie działy.
          </InfoTip>
        </div>
        <div role="group" aria-label="Okres rankingu działów" className="flex gap-0.5 rounded-btn border border-border bg-hover p-0.5">
          {(
            [
              ['quarter', quarterLabel],
              ['all', 'Cały czas'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={period === key}
              onClick={() => setPeriod(key)}
              className={`inline-flex h-11 items-center rounded border px-3.5 text-sm ${FOCUS_RING} focus-visible:outline-offset-[-2px] ${
                // D-343: przełącznik segmentowy jak okres na Dashboardzie - szary tor, aktywny biały z ramką.
                period === key ? 'border-border-strong bg-surface font-semibold text-ink' : 'border-transparent font-medium text-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-right text-xs text-muted" aria-hidden="true">
        punkty na osobę
      </p>
      {!data ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-danger">
          Nie udało się załadować rankingu działów.
        </p>
      ) : data.departments.length === 0 ? (
        <p className="mt-3 text-sm text-muted" data-testid="department-league-empty">
          Ranking działów jeszcze niedostępny.
        </p>
      ) : (
        <ol className="mt-1 divide-y divide-border" aria-label="Działy" data-testid="department-rows">
          {data.departments.map((row) => (
            <li key={row.name} className="py-4" data-testid="department-row" data-mine={row.mine || undefined}>
              <div className="flex items-baseline gap-3">
                <span className="w-5 shrink-0 text-sm font-bold tabular-nums text-muted">{rankOf(row.pointsPerPerson)}</span>
                <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="truncate font-bold">{row.name}</span>
                  {row.mine && <Pill tone="acc">Twój dział</Pill>}
                  <span className="text-xs text-muted">
                    {row.people} {plural(row.people, 'osoba', 'osoby', 'osób')}
                  </span>
                </div>
                <span className="font-extrabold tabular-nums">
                  {POINTS.format(row.pointsPerPerson)}
                  <span className="sr-only"> pkt na osobę</span>
                </span>
              </div>
              <div className="mt-2.5 pl-8">
                {/* Cienki pasek 6 px (D-319). */}
                <ProgressBar value={(row.pointsPerPerson / max) * 100} label={`${row.name}: ${POINTS.format(row.pointsPerPerson)} pkt na osobę`} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
