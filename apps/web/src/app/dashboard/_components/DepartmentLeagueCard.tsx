import Link from 'next/link';
import { Trophy } from 'lucide-react';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { FOCUS_RING } from '@/components/ui/Button';
import { plural } from '@/lib/plural';
import type { DepartmentLeague } from '@/lib/dashboard-standing-types';

// „Liga działów” (D-240, etap B2): działy od 5 aktywnych osób, ranking po punktach NA OSOBĘ (działy mają różną liczebność) z bieżącego
// kwartału w strefie organizacji. Punkty (decyzja właściciela): 100 za każde ukończone szkolenie, bez premii za wynik i bez osiągnięć - inaczej
// zmiana średniej po czyimś ukończeniu zdradzałaby jego wynik. Pasek względem lidera, liczba punktów zawsze obok (kolor nie jest jedynym
// sygnałem). Bez imion. Ranking wyłączony w Ustawieniach (leaderboardEnabled) => notka z linkiem zamiast listy. Pod listą liczby całej
// organizacji (bez osiągnięć za wynik 100%); serii aktywności nie ma jeszcze w danych - kafelek „wkrótce” bez liczby.

const pointsWord = (count: number) => plural(count, 'punkt', 'punkty', 'punktów');

function Tile({ label, value, hint }: { label: string; value: number | null; hint?: string }) {
  const muted = value === null;
  return (
    <div className={`flex min-w-0 flex-col justify-between gap-2 rounded-btn border px-3 py-3 sm:px-3.5 ${muted ? 'border-dashed border-border' : 'border-border bg-raised'}`}>
      <span className="break-words text-xs font-semibold text-muted">{label}</span>
      {muted ? (
        <span className="text-sm font-semibold text-muted">{hint ?? 'wkrótce'}</span>
      ) : (
        <span className="text-2xl font-extrabold leading-none [font-variant-numeric:tabular-nums]">{value}</span>
      )}
    </div>
  );
}

export default function DepartmentLeagueCard({ league }: { league: DepartmentLeague | null }) {
  const leader = league?.departments[0]?.pointsPerPerson ?? 0;
  return (
    <Card role="region" aria-labelledby="league-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Trophy size={20} className="mt-0.5 text-accent" aria-hidden="true" />
          <div>
            <h2 id="league-heading" className="text-lg font-bold tracking-[-0.01em]">
              Liga działów
            </h2>
            <p className="text-xs text-muted">100 punktów za każde ukończone szkolenie w tym kwartale, na osobę</p>
          </div>
        </div>
        {league && (
          <Pill tone="acc">
            {league.quarter.label}
            <span className="sr-only"> {league.quarter.year}</span>
          </Pill>
        )}
      </div>

      {league === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać ligi działów. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          {!league.enabled ? (
            <p className="rounded-btn border border-dashed border-border bg-raised p-5 text-sm text-muted">
              Ranking wyłączony w Ustawieniach.{' '}
              <Link href="/dashboard/settings?sekcja=pracownicy" className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
                Przejdź do Ustawień
              </Link>
            </p>
          ) : league.departments.length === 0 ? (
            <p className="rounded-btn border border-dashed border-border bg-raised p-5 text-sm text-muted">
              Liga pojawi się, gdy co najmniej {league.minDepartments} działy będą miały po {league.minDepartmentSize} lub więcej aktywnych osób. Przypisz
              pracowników do działów w zakładce Zespół.
            </p>
          ) : (
            <ol className="flex flex-col divide-y divide-border" aria-label={`Ranking działów, ${league.quarter.label} ${league.quarter.year}`}>
              {league.departments.map((department, index) => {
                const share = leader > 0 ? Math.round((department.pointsPerPerson / leader) * 100) : 0;
                return (
                  <li
                    key={department.departmentId}
                    className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,8rem)_3.5rem]"
                  >
                    <span className="text-sm font-semibold text-muted [font-variant-numeric:tabular-nums]">{index + 1}.</span>
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-bold">{department.name}</span>
                      <span className="block text-xs text-muted">
                        {department.people} {plural(department.people, 'osoba', 'osoby', 'osób')}
                      </span>
                    </span>
                    <span className="order-last col-span-3 col-start-2 h-1.5 rounded-full bg-border sm:order-none sm:col-span-1 sm:col-start-auto" aria-hidden="true">
                      {share > 0 && <span className={`block h-1.5 rounded-full ${index === 0 ? 'bg-lilac' : 'bg-muted'}`} style={{ width: `${Math.max(share, 3)}%` }} />}
                    </span>
                    <span className="text-right text-base font-bold [font-variant-numeric:tabular-nums]">
                      {department.pointsPerPerson}
                      <span className="sr-only">{` ${pointsWord(department.pointsPerPerson)} na osobę`}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Tile label="Osiągnięcia" value={league.totals.achievements} />
            <Tile label="Easter eggi" value={league.totals.easterEggs} />
            <Tile label="Serie 7+ dni" value={league.totals.streaks} />
          </div>
          <p className="text-xs text-muted">
            Punkty nie zależą od wyników. Działy od {league.minDepartmentSize} aktywnych osób. Liczby pod listą - cała organizacja w tym kwartale, bez
            osiągnięć za wynik lub jakość rozwiązania.
          </p>
        </>
      )}
    </Card>
  );
}
