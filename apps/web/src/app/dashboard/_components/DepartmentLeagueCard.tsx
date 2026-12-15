import Link from 'next/link';
import { FOCUS_RING } from '@/components/ui/Button';
import { Trophy } from '@/components/icons';
import InfoTip from '@/components/ui/InfoTip';
import DashCard from './DashCard';
import { plural } from '@/lib/plural';
import type { DepartmentLeague } from '@/lib/dashboard-standing-types';

// „Liga działów” (D-240, etap B2): działy od 5 aktywnych osób, ranking po punktach NA OSOBĘ (działy mają różną liczebność) z bieżącego
// kwartału w strefie organizacji. Punkty (decyzja właściciela): 100 za każde ukończone szkolenie, bez premii za wynik i bez osiągnięć - inaczej
// zmiana średniej po czyimś ukończeniu zdradzałaby jego wynik. Pasek względem lidera, liczba punktów zawsze obok (kolor nie jest jedynym
// sygnałem). Bez imion. Ranking wyłączony w Ustawieniach (leaderboardEnabled) => notka z linkiem zamiast listy.

const pointsWord = (count: number) => plural(count, 'punkt', 'punkty', 'punktów');

// Wygląd wg makiety `dashboard-pelny` (D-299): kwartał po prawej w nagłówku, wiersze „miejsce (fiolet), dział, N osób, punkty”. Kafelki
// organizacji pod listą (osiągnięcia, easter eggi, serie) usunięte (D-313) - nie dotyczą ligi. Zasady punktów - w dymku „i”.
export default function DepartmentLeagueCard({ league }: { league: DepartmentLeague | null }) {
  return (
    <DashCard
      title="Liga działów"
      titleId="league-heading"
      subtitle={league ? `Najwyżej punktowane zespoły (${league.quarter.label} ${league.quarter.year})` : undefined}
      action={
        league && (
          <InfoTip label="Liga działów: zasady punktów" align="right">
            100 punktów za każde ukończone szkolenie w tym kwartale, na osobę. Punkty nie zależą od wyników. Działy od {league.minDepartmentSize}{' '}
            aktywnych osób.
          </InfoTip>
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
                // Makieta „new desig” 1:1 (D-314): „1. Księgowość ... 5 os. • 300 pkt/os” - miejsce i liczby szare, nazwa jasna.
                // D-343: lider ligi na neutralnym tle (nazwa półgruba).
                <li
                  key={department.departmentId}
                  data-leader={index === 0 || undefined}
                  className={`flex min-h-12 items-center gap-3 text-sm ${
                    // Bez kreski nad liderem i nad drugim miejscem - tło lidera samo oddziela wiersze.
                    index === 0 ? '-mx-2 rounded-btn bg-hover px-2 font-semibold text-ink' : index === 1 ? '' : 'border-t border-border'
                  }`}
                >
                  <span className="w-6 shrink-0 tabular-nums text-muted">
                    {/* D-349: lider ma puchar zamiast numeru; czytnik dalej słyszy „1.”. */}
                    {index === 0 && <Trophy aria-hidden="true" size={18} strokeWidth={2} className="text-caution-ink" />}
                    <span className={index === 0 ? 'sr-only' : undefined}>{index + 1}.</span>
                  </span>
                  <span className="min-w-0 flex-1 break-words">{department.name}</span>
                  <span className={`shrink-0 text-[13px] font-normal tabular-nums ${index === 0 ? '' : 'text-muted'}`}>
                    <span aria-hidden="true">
                      {department.people} os. • {department.pointsPerPerson} pkt/os
                    </span>
                    <span className="sr-only">
                      {`${department.people} ${plural(department.people, 'osoba', 'osoby', 'osób')}, ${department.pointsPerPerson} ${pointsWord(department.pointsPerPerson)} na osobę`}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </DashCard>
  );
}
