import Link from 'next/link';
import { Trophy } from 'lucide-react';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import { FOCUS_RING } from '@/components/ui/Button';
import type { DepartmentLeague } from '@/lib/dashboard-standing-types';
import InfoTip from './InfoTip';

// „Osiągnięcia zespołu” w zakładce Działy i ludzie (D-281): liczniki całej organizacji z ligi działów (D-240) - osobna karta ligi
// zniknęła, punkty na osobę są w tabeli działów. Bez osiągnięć za wynik lub jakość rozwiązania; serii aktywności nie ma jeszcze w danych -
// kafelek „wkrótce” bez liczby. Ranking wyłączony w Ustawieniach (leaderboardEnabled) - jedno zdanie z linkiem (tabela działów nie ma wtedy punktów).

function Tile({ label, value }: { label: string; value: number | null }) {
  const muted = value === null;
  return (
    <div className={`flex min-w-0 flex-col justify-between gap-2 rounded-btn border px-3 py-3 sm:px-3.5 ${muted ? 'border-dashed border-border' : 'border-border bg-raised'}`}>
      <span className="break-words text-xs font-semibold text-muted">{label}</span>
      {muted ? (
        <span className="text-sm font-semibold text-muted">wkrótce</span>
      ) : (
        <span className="text-2xl font-extrabold leading-none [font-variant-numeric:tabular-nums]">{value}</span>
      )}
    </div>
  );
}

export default function AchievementsCard({ league }: { league: DepartmentLeague | null }) {
  return (
    <Card role="region" aria-labelledby="achievements-heading" className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Trophy size={20} className="mt-0.5 text-accent" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-1.5">
              <h2 id="achievements-heading" className="text-lg font-bold tracking-[-0.01em]">
                Osiągnięcia zespołu
              </h2>
              <InfoTip label="Jak liczymy osiągnięcia" icon>
                Liczby całej organizacji w bieżącym kwartale, bez osiągnięć za wynik lub jakość rozwiązania. Punkty działów (100 za każde ukończone
                szkolenie, na osobę) są w tabeli działów.
              </InfoTip>
            </div>
            <p className="text-xs text-muted">Cała organizacja w tym kwartale</p>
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
        <p className="text-sm text-muted">Nie udało się wczytać osiągnięć. Odśwież stronę za chwilę.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Tile label="Osiągnięcia" value={league.totals.achievements} />
            <Tile label="Easter eggi" value={league.totals.easterEggs} />
            <Tile label="Serie 7+ dni" value={league.totals.streaks} />
          </div>
          {!league.enabled && (
            <p className="text-xs text-muted">
              Ranking działów jest wyłączony, więc tabela działów nie pokazuje punktów.{' '}
              <Link href="/dashboard/settings" className={`rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}>
                Przejdź do Ustawień
              </Link>
            </p>
          )}
        </>
      )}
    </Card>
  );
}
