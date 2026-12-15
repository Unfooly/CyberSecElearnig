'use client';

import { useId, useState } from 'react';
import { Trophy } from '@/components/icons';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import { SearchInput } from '@/components/ui/Fields';
import { initialsFrom } from '@/components/ui/InitialsAvatar';
import Pill from '@/components/ui/Pill';
import type { Leaderboard, LeaderboardEntry } from '@/lib/gamification-types';
import AvatarDisplay from '../../_components/AvatarDisplay';
import PinnedBadges from '../../_components/PinnedBadges';

const XP = new Intl.NumberFormat('pl-PL');

const nameOf = (entry: LeaderboardEntry) => `${entry.firstName}${entry.lastInitial ? ` ${entry.lastInitial}.` : ''}`;

/** Dopasowanie wyszukiwarki: imię z inicjałem albo dział, bez wielkości liter i polskich znaków. */
const fold = (text: string) =>
  text
    .toLocaleLowerCase('pl-PL')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l');
const matches = (entry: LeaderboardEntry, query: string) => fold(`${nameOf(entry)} ${entry.department ?? ''}`).includes(fold(query));

// Puchar podium (D-319): złoty, srebrny, brązowy wg miejsca (remis = ten sam kolor). Ikona w miękkim kółku - kolor ikony >= 3:1 do tła
// kółka w obu motywach (element graficzny, WCAG 1.4.11; jasny: złoty amber-700 na amber-50 ~4,8:1, srebrny zinc-500 na zinc-100 ~4,4:1,
// brązowy amber-800 na orange-50 ~6,7:1); miejsce słownie dla czytnika obok.
const TROPHY: Record<1 | 2 | 3, string> = {
  1: 'bg-amber-50 text-amber-700 dark:bg-amber-400/15 dark:text-amber-400',
  2: 'bg-zinc-100 text-zinc-500 dark:bg-zinc-400/15 dark:text-zinc-300',
  3: 'bg-orange-50 text-amber-800 dark:bg-orange-400/15 dark:text-orange-300',
};

// Ranking osób (D-309, D-310; układ D-319): miejsca 1-3 jako trzy równe karty z pucharem, od 4. miejsca jedna tabela w karcie (nagłówek,
// cienkie linie między wierszami, stopka z licznikiem) z wyszukiwarką nad nią. Własna pozycja wyróżniona tłem akcentu - osobny wiersz, gdy
// jest poza dziesiątką. Remis XP = to samo miejsce (liczy API). API zwraca wyłącznie dziesiątkę i własny wpis - wyszukiwarka filtruje te
// wiersze (bez żądań), a stopka nie ma paginacji, bo nie ma kolejnych stron. `currentUserId` (z JWT, server-side) służy wyłącznie do wyróżnienia.
export default function RankingBoard({ leaderboard, currentUserId }: { leaderboard: Leaderboard; currentUserId: string }) {
  const [query, setQuery] = useState('');
  const searchId = useId();
  const tableId = useId();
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
  const total = rest.length + (meOutsideTop ? 1 : 0);
  const trimmed = query.trim();
  const shownRest = trimmed ? rest.filter((entry) => matches(entry, trimmed)) : rest;
  const shownMe = meOutsideTop && (!trimmed || matches(meOutsideTop, trimmed)) ? meOutsideTop : null;
  const shown = shownRest.length + (shownMe ? 1 : 0);

  return (
    <section aria-labelledby="ranking-people-title" className="min-w-0" data-testid="ranking-board">
      <h2 id="ranking-people-title" className="sr-only">
        Ranking osób
      </h2>
      <ol className="grid grid-cols-1 gap-4 md:grid-cols-3" aria-label="Podium" data-testid="ranking-podium">
        {podium.map((entry) => (
          <PodiumCard key={entry.userId} entry={entry} isMe={entry.userId === currentUserId} />
        ))}
      </ol>
      {total > 0 && (
        <>
          {/* Wspólne pole wyszukiwania (Fields.tsx) - ta sama ramka, placeholder i fokus co na listach admina. */}
          <label htmlFor={searchId} className="sr-only">
            Szukaj pracownika
          </label>
          <SearchInput
            id={searchId}
            name="szukaj"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Szukaj pracownika…"
            aria-controls={tableId}
            className="mt-6 max-w-xs"
          />
          {/* Jedna karta: tabela + stopka. Bez overflow-hidden - dymki przypiętych odznak wychodzą nad wiersz (od lg). Na telefonie tabela
              w najgorszym razie przewija się w swoim pudełku (overflow tylko poniżej md - ucina też w pionie). */}
          <Card className="mt-3">
            <div className="max-md:overflow-x-auto max-md:rounded-t-card">
              <table id={tableId} className="w-full text-sm" data-testid="ranking-table">
                <caption className="sr-only">Miejsca od 4. w rankingu</caption>
                <thead>
                  <tr className="border-b border-border text-left text-[13px] font-medium text-muted">
                    <th scope="col" className="w-12 px-4 py-2.5 sm:w-16 sm:px-5">
                      #<span className="sr-only"> Miejsce</span>
                    </th>
                    <th scope="col" className="px-2 py-2.5">
                      Pracownik
                    </th>
                    <th scope="col" className="hidden px-2 py-2.5 md:table-cell">
                      Dział
                    </th>
                    <th scope="col" className="hidden px-2 py-2.5 sm:table-cell">
                      Poziom
                    </th>
                    <th scope="col" className="hidden px-2 py-2.5 lg:table-cell">
                      Odznaki
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right sm:px-5">
                      XP
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shownRest.map((entry) => (
                    <RankingRow key={entry.userId} entry={entry} isMe={entry.userId === currentUserId} />
                  ))}
                  {shownMe && (
                    <>
                      {shownRest.length > 0 && (
                        <tr aria-hidden="true">
                          <td colSpan={6} className="py-1 text-center text-xs font-bold leading-none text-muted">
                            ⋯
                          </td>
                        </tr>
                      )}
                      <RankingRow entry={shownMe} isMe />
                    </>
                  )}
                  {shown === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-6 text-center text-muted">
                        Nikt w tabeli nie pasuje do „{trimmed}”.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border px-5 py-3 text-[13px] text-muted">
              <p role="status" aria-live="polite" className="tabular-nums" data-testid="ranking-count">
                {trimmed ? `Wyświetlono ${shown} z ${total} w tabeli` : meOutsideTop ? 'Pierwsza dziesiątka organizacji i Twoje miejsce' : 'Pierwsza dziesiątka organizacji'}
              </p>
              <p>Ta sama liczba XP to to samo miejsce.</p>
            </div>
          </Card>
        </>
      )}
    </section>
  );
}

function PodiumCard({ entry, isMe }: { entry: LeaderboardEntry; isMe: boolean }) {
  const place = Math.min(Math.max(entry.rank, 1), 3) as 1 | 2 | 3;
  // Mocniejsza neutralna ramka dla 1. miejsca i dla własnej karty („Ty” rozróżnia pigułka); pozostałe - zwykła ramka karty (D-343).
  const highlighted = isMe || entry.rank === 1;
  return (
    <li
      className={`card-surface flex min-w-0 flex-col justify-between gap-4 rounded-card border bg-surface p-5 ${
        highlighted ? 'border-border-strong' : 'border-border'
      }`}
      data-testid="podium-card"
      data-me={isMe || undefined}
      data-highlighted={highlighted || undefined}
    >
      <div className="flex min-w-0 items-center gap-3">
        {/* Bez cyfry (decyzja właściciela, D-319): miejsce w dymku po najechaniu (`title`) i słownie dla czytnika. */}
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${TROPHY[place]}`}
          title={`Miejsce ${entry.rank}`}
          data-testid="podium-trophy"
          data-place={place}
        >
          <Trophy className="h-5 w-5" aria-hidden="true" />
          <span className="sr-only">Miejsce {entry.rank}</span>
        </span>
        <AvatarDisplay avatarUrl={entry.avatarUrl} size="sm" initials={initialsFrom(entry.firstName, entry.lastInitial, '')} userId={entry.userId} />
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold">
            <span className="truncate" data-testid="leaderboard-name">
              {nameOf(entry)}
            </span>
            {isMe && <Pill tone="acc">Ty</Pill>}
          </p>
          {/* Dział tylko, gdy karty są jedna pod drugą (pełna szerokość, jak wiersze niżej); od md trzy w rzędzie - sam poziom (makieta). */}
          <p className="truncate text-xs tabular-nums text-muted">
            Poziom {entry.level}
            {entry.department && <span className="md:hidden"> · {entry.department}</span>}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="whitespace-nowrap text-2xl font-bold tabular-nums tracking-[-0.01em]" data-testid="podium-xp">
          {XP.format(entry.xp)} XP
        </p>
        <PinnedBadges pinned={entry.pinned} />
      </div>
    </li>
  );
}

function RankingRow({ entry, isMe }: { entry: LeaderboardEntry; isMe: boolean }) {
  // D-343: własny wiersz na neutralnym szarym tle (jak lider działów), nie na fioletowym.
  const cell = isMe ? 'bg-hover' : '';
  return (
    <tr data-testid="ranking-row" data-me={isMe || undefined}>
      <td className={`${cell} px-4 py-3 font-semibold tabular-nums text-muted sm:px-5`}>{entry.rank}</td>
      {/* Poniżej md: max-w-0 + w-full - komórka bierze resztę szerokości i NIE rośnie do szerokości treści, więc druga linia (poziom ·
          dział) skraca się wielokropkiem zamiast rozpychać tabelę poza ekran. Od md kolumny dzielą szerokość wg treści (makieta). */}
      <td className={`${cell} px-2 py-3 max-md:w-full max-md:max-w-0`}>
        <div className="flex min-w-0 items-center gap-2.5">
          <AvatarDisplay avatarUrl={entry.avatarUrl} size="sm" initials={initialsFrom(entry.firstName, entry.lastInitial, '')} userId={entry.userId} />
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-medium">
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
      <td className={`${cell} hidden whitespace-nowrap px-2 py-3 text-ink-2 md:table-cell`}>{entry.department ?? '–'}</td>
      <td className={`${cell} hidden px-2 py-3 tabular-nums sm:table-cell`}>{entry.level}</td>
      <td className={`${cell} hidden whitespace-nowrap px-2 py-3 lg:table-cell`}>
        <PinnedBadges pinned={entry.pinned} />
      </td>
      <td className={`${cell} whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums sm:px-5`}>{XP.format(entry.xp)}</td>
    </tr>
  );
}
