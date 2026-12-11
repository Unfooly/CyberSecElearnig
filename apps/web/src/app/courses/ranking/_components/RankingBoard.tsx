import { Trophy } from 'lucide-react';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import { initialsFrom } from '@/components/ui/InitialsAvatar';
import Pill from '@/components/ui/Pill';
import type { Leaderboard, LeaderboardEntry } from '@/lib/gamification-types';
import AvatarDisplay from '../../_components/AvatarDisplay';
import PinnedBadges from '../../_components/PinnedBadges';

const XP = new Intl.NumberFormat('pl-PL');

const nameOf = (entry: LeaderboardEntry) => `${entry.firstName}${entry.lastInitial ? ` ${entry.lastInitial}.` : ''}`;

// Ranking osób wg makiety „ranking” (D-309, D-310): miejsca 1-3 jako karty, 4-10 jako wiersze (miejsce, imię z inicjałem, dział,
// poziom, do 3 przypiętych odznak, XP), własna pozycja w fioletowej ramce - osobny wiersz, gdy jest poza dziesiątką. Remis XP = to samo
// miejsce (liczy API). `currentUserId` (z JWT, server-side) służy wyłącznie do wyróżnienia - dane już ograniczył backend.
export default function RankingBoard({ leaderboard, currentUserId }: { leaderboard: Leaderboard; currentUserId: string }) {
  const { top, me } = leaderboard;
  if (top.length === 0) {
    return (
      <Card>
        <EmptyState icon={Trophy} title="Ranking jest jeszcze pusty" description="Ukończ pierwszy moduł, żeby zdobyć XP i pojawić się w rankingu." />
      </Card>
    );
  }
  const podium = top.slice(0, 3);
  const rest = top.slice(3);
  const meOutsideTop = me && !top.some((entry) => entry.userId === me.userId) ? me : null;

  return (
    <section aria-labelledby="ranking-people-title" className="min-w-0" data-testid="ranking-board">
      <h2 id="ranking-people-title" className="sr-only">
        Ranking osób
      </h2>
      <ol className="grid gap-4 md:grid-cols-3" aria-label="Podium" data-testid="ranking-podium">
        {podium.map((entry) => (
          <PodiumCard key={entry.userId} entry={entry} isMe={entry.userId === currentUserId} />
        ))}
      </ol>
      {(rest.length > 0 || meOutsideTop) && (
        // Zabezpieczenie na telefonie: tabela w najgorszym razie przewija się w swoim pudełku. Tylko poniżej md - overflow ucina też w
        // pionie, a od lg w wierszach są odznaki z dymkiem nad nimi (szerokość od md pilnuje layout-check, k4).
        <div className="mt-3 max-md:overflow-x-auto">
          <table className="w-full border-separate border-spacing-y-2 text-sm" data-testid="ranking-table">
            <caption className="sr-only">Miejsca od 4. w rankingu</caption>
            <thead>
              <tr className="text-left text-xs font-semibold text-muted">
                <th scope="col" className="w-12 px-4 py-1 sm:w-16 sm:px-5">
                  <span className="sr-only">Miejsce</span>
                </th>
                <th scope="col" className="px-2 py-1">
                  Pracownik
                </th>
                <th scope="col" className="hidden px-2 py-1 md:table-cell">
                  Dział
                </th>
                <th scope="col" className="hidden px-2 py-1 sm:table-cell">
                  Poziom
                </th>
                <th scope="col" className="hidden px-2 py-1 lg:table-cell">
                  Odznaki
                </th>
                <th scope="col" className="px-4 py-1 text-right sm:px-5">
                  XP
                </th>
              </tr>
            </thead>
            <tbody>
              {rest.map((entry) => (
                <RankingRow key={entry.userId} entry={entry} isMe={entry.userId === currentUserId} />
              ))}
              {meOutsideTop && (
                <>
                  <tr aria-hidden="true">
                    <td colSpan={6} className="py-0 text-center text-xs font-bold text-muted">
                      ⋯
                    </td>
                  </tr>
                  <RankingRow entry={meOutsideTop} isMe />
                </>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function PodiumCard({ entry, isMe }: { entry: LeaderboardEntry; isMe: boolean }) {
  return (
    <li
      className={`card-surface flex min-w-0 flex-col justify-between gap-4 rounded-card border bg-surface p-5 shadow-card ${
        isMe ? 'border-2 border-accent' : 'border-border'
      }`}
      data-testid="podium-card"
      data-me={isMe || undefined}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className={`text-4xl font-extrabold leading-none tabular-nums ${isMe ? 'text-accent' : 'text-muted'}`}>
          <span className="sr-only">Miejsce </span>
          {entry.rank}
        </span>
        <AvatarDisplay avatarUrl={entry.avatarUrl} size="sm" initials={initialsFrom(entry.firstName, entry.lastInitial, '')} userId={entry.userId} />
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-bold">
            <span className="truncate" data-testid="leaderboard-name">
              {nameOf(entry)}
            </span>
            {isMe && <Pill tone="acc">Ty</Pill>}
          </p>
          {/* Dział tylko, gdy karty są jedna pod drugą (pełna szerokość, jak wiersze niżej); od md trzy w rzędzie - sam poziom (makieta). */}
          <p className="truncate text-xs text-muted">
            Poziom {entry.level}
            {entry.department && <span className="md:hidden"> · {entry.department}</span>}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="whitespace-nowrap text-2xl font-extrabold tabular-nums tracking-[-0.01em]" data-testid="podium-xp">
          {XP.format(entry.xp)} XP
        </p>
        <PinnedBadges pinned={entry.pinned} />
      </div>
    </li>
  );
}

function RankingRow({ entry, isMe }: { entry: LeaderboardEntry; isMe: boolean }) {
  // Tło i ramka „Ty” na komórkach (w tabeli z odstępami tło i obrys <tr> rysują się różnie w przeglądarkach): górna i dolna krawędź
  // na każdej komórce, lewa na pierwszej, prawa na ostatniej (pierwsza i ostatnia są zawsze widoczne).
  const cell = isMe ? 'bg-accent-soft border-y-2 border-accent' : 'card-surface bg-surface';
  return (
    <tr data-testid="ranking-row" data-me={isMe || undefined}>
      <td className={`${cell} ${isMe ? 'border-l-2' : ''} rounded-l-card px-4 py-3.5 font-bold tabular-nums text-muted sm:px-5`}>{entry.rank}</td>
      {/* Poniżej md: max-w-0 + w-full - komórka bierze resztę szerokości i NIE rośnie do szerokości treści, więc druga linia (poziom ·
          dział) skraca się wielokropkiem zamiast rozpychać tabelę poza ekran. Od md kolumny dzielą szerokość wg treści (makieta). */}
      <td className={`${cell} px-2 py-3.5 max-md:w-full max-md:max-w-0`}>
        <div className="flex min-w-0 items-center gap-2.5">
          <AvatarDisplay avatarUrl={entry.avatarUrl} size="sm" initials={initialsFrom(entry.firstName, entry.lastInitial, '')} userId={entry.userId} />
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-semibold">
              <span className="truncate" data-testid="leaderboard-name">
                {nameOf(entry)}
              </span>
              {isMe && <Pill tone="acc">Ty</Pill>}
            </p>
            {/* Telefon: poziom i dział pod imieniem (kolumny są ukryte). */}
            <p className="truncate text-xs text-muted md:hidden">
              <span className="sm:hidden">Poziom {entry.level}</span>
              {entry.department && (
                <>
                  <span className="sm:hidden"> · </span>
                  {entry.department}
                </>
              )}
            </p>
          </div>
        </div>
      </td>
      <td className={`${cell} hidden whitespace-nowrap px-2 py-3.5 text-muted md:table-cell`}>{entry.department ?? '–'}</td>
      <td className={`${cell} hidden px-2 py-3.5 tabular-nums sm:table-cell`}>{entry.level}</td>
      <td className={`${cell} hidden whitespace-nowrap px-2 py-3.5 lg:table-cell`}>
        <PinnedBadges pinned={entry.pinned} />
      </td>
      <td className={`${cell} ${isMe ? 'border-r-2' : ''} rounded-r-card whitespace-nowrap px-4 py-3.5 text-right font-bold tabular-nums sm:px-5`}>{XP.format(entry.xp)}</td>
    </tr>
  );
}
