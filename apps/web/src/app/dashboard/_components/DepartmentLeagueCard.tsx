import Link from 'next/link';
import { FOCUS_RING } from '@/components/ui/Button';
import InfoTip from '@/components/ui/InfoTip';
import DashCard from './DashCard';
import { plural } from '@/lib/plural';
import type { DepartmentLeague } from '@/lib/dashboard-standing-types';

// „Liga działów” (D-240, etap B2): działy od 5 aktywnych osób, ranking po punktach NA OSOBĘ (działy mają różną liczebność) z bieżącego
// kwartału w strefie organizacji. Punkty (decyzja właściciela): 100 za każde ukończone szkolenie, bez premii za wynik i bez osiągnięć - inaczej
// zmiana średniej po czyimś ukończeniu zdradzałaby jego wynik. Pasek względem lidera, liczba punktów zawsze obok (kolor nie jest jedynym
// sygnałem). Bez imion. Ranking wyłączony w Ustawieniach (leaderboardEnabled) => notka z linkiem zamiast listy. Pod listą liczby całej
// organizacji (bez osiągnięć za wynik 100%); serii aktywności nie ma jeszcze w danych - kafelek „wkrótce” bez liczby.

const pointsWord = (count: number) => plural(count, 'punkt', 'punkty', 'punktów');

function Tile({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="min-w-0 rounded-[10px] bg-raised px-3 py-2.5">
      <b className="block text-[19px] font-extrabold leading-tight [font-variant-numeric:tabular-nums]">
        {value ?? (
          <>
            <span aria-hidden="true">–</span>
            <span className="sr-only">wkrótce</span>
          </>
        )}
      </b>
      <span className="block break-words text-xs text-muted">{label}</span>
    </div>
  );
}

// Wygląd wg makiety `dashboard-pelny` (D-299): kwartał po prawej w nagłówku, wiersze „miejsce (fiolet), dział, N osób, punkty”, pod listą trzy
// kafelki organizacji. Zasady punktów - w dymku „i”.
export default function DepartmentLeagueCard({ league }: { league: DepartmentLeague | null }) {
  return (
    <DashCard
      title="Liga działów"
      titleId="league-heading"
      action={
        league && (
          <>
            <InfoTip label="Liga działów: zasady punktów" align="right">
              100 punktów za każde ukończone szkolenie w tym kwartale, na osobę. Punkty nie zależą od wyników. Działy od {league.minDepartmentSize}{' '}
              aktywnych osób. Liczby pod listą - cała organizacja w tym kwartale, bez osiągnięć za wynik lub jakość rozwiązania.
            </InfoTip>
            <span className="text-[13.5px] font-bold text-muted">
              {league.quarter.label} {league.quarter.year}
            </span>
          </>
        )
      }
    >
      {league === null ? (
        <p className="text-sm text-muted">Nie udało się wczytać ligi działów. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          {!league.enabled ? (
            <p className="rounded-btn bg-raised p-5 text-sm text-muted">
              Ranking wyłączony w Ustawieniach.{' '}
              <Link href="/dashboard/settings?sekcja=pracownicy" className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
                Przejdź do Ustawień
              </Link>
            </p>
          ) : league.departments.length === 0 ? (
            <p className="rounded-btn bg-raised p-5 text-sm text-muted">
              Liga pojawi się, gdy co najmniej {league.minDepartments} działy będą miały po {league.minDepartmentSize} lub więcej aktywnych osób. Przypisz
              pracowników do działów w zakładce Zespół.
            </p>
          ) : (
            <ol className="flex flex-col" aria-label={`Ranking działów, ${league.quarter.label} ${league.quarter.year}`}>
              {league.departments.map((department, index) => (
                <li key={department.departmentId} className="flex min-h-12 items-center gap-3.5 border-t border-border text-[14.5px] first:border-0">
                  <span className="w-[26px] shrink-0 font-extrabold text-accent-ink [font-variant-numeric:tabular-nums]">{index + 1}</span>
                  <span className="min-w-0 flex-1 break-words font-semibold">{department.name}</span>
                  <span className="shrink-0 text-[13px] text-muted">
                    {department.people} {plural(department.people, 'osoba', 'osoby', 'osób')}
                  </span>
                  <span className="w-11 shrink-0 text-right font-extrabold [font-variant-numeric:tabular-nums]">
                    {department.pointsPerPerson}
                    <span className="sr-only">{` ${pointsWord(department.pointsPerPerson)} na osobę`}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
          <div className="mt-3.5 grid grid-cols-3 gap-2.5">
            <Tile label="Osiągnięcia" value={league.totals.achievements} />
            <Tile label="Easter eggi" value={league.totals.easterEggs} />
            <Tile label="Serie 7+ dni" value={league.totals.streaks} />
          </div>
        </>
      )}
    </DashCard>
  );
}
