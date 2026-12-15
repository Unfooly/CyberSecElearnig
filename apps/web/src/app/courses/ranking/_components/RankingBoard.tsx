import { BookOpen, Bolt, Flame, Trophy } from '@/components/icons';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import { initialsFrom } from '@/components/ui/InitialsAvatar';
import Pill from '@/components/ui/Pill';
import type { Leaderboard, LeaderboardEntry, LeaderboardPeriod } from '@/lib/gamification-types';
import { levelName } from '@/lib/level-names';
import { plural } from '@/lib/plural';
import AvatarDisplay from '../../_components/AvatarDisplay';
import PinnedBadges from '../../_components/PinnedBadges';
import Medal from './Medal';

// „always”: odstęp także w liczbach czterocyfrowych („9 850 XP” pod „15 850 XP”, makieta) - domyślnie pl-PL pisze „9850”.
const XP = new Intl.NumberFormat('pl-PL', { useGrouping: 'always' });

/** Imię i pełne nazwisko (D-346); konto bez nazwiska - imię z inicjałem. */
const nameOf = (entry: LeaderboardEntry) => {
  if (entry.lastName) return `${entry.firstName} ${entry.lastName}`;
  return entry.lastInitial ? `${entry.firstName} ${entry.lastInitial}.` : entry.firstName;
};
const levelOf = (entry: LeaderboardEntry) => `Poziom ${entry.level} · ${levelName(entry.level)}`;

const EMPTY: Record<LeaderboardPeriod, { title: string; description: string }> = {
  all: { title: 'Ranking jest jeszcze pusty', description: 'Ukończ pierwszy moduł, żeby zdobyć XP i pojawić się w rankingu.' },
  month: { title: 'W tym miesiącu nikt jeszcze nie zdobył XP', description: 'Ukończ moduł, żeby zająć pierwsze miejsce.' },
  week: { title: 'W tym tygodniu nikt jeszcze nie zdobył XP', description: 'Ukończ moduł, żeby zająć pierwsze miejsce.' },
};

/**
 * Ranking osób wg makiety „Ranking firmowy” (D-346, zastępuje podium z D-319): pierwsza osoba w szerokiej karcie ze złotym medalem, trzy
 * następne w kartach, od piątej tabela. Medal i numer wynikają z miejsca z API (remis = ten sam medal), układ - z kolejności na liście.
 * Własny wpis ma pigułkę „Ty”; poza dwudziestką - osobny wiersz na końcu tabeli. `streak` - dni nauki z rzędu, tylko na własnej karcie
 * pierwszego miejsca (decyzja właściciela: cudzej serii nie pokazujemy).
 */
export default function RankingBoard({
  leaderboard,
  currentUserId,
  period = 'all',
  streak = null,
}: {
  leaderboard: Leaderboard;
  /** Z JWT, odczytane na serwerze - wyłącznie do wyróżnienia. */
  currentUserId: string;
  period?: LeaderboardPeriod;
  streak?: number | null;
}) {
  const { top, me } = leaderboard;
  if (top.length === 0) {
    return (
      <Card data-testid="ranking-empty">
        <h2 className="sr-only">Ranking osób</h2>
        <EmptyState icon={Trophy} {...EMPTY[period]} />
      </Card>
    );
  }
  const [first, ...others] = top;
  const cards = others.slice(0, 3);
  const rows = others.slice(3);
  const meOutsideTop = me && !top.some((entry) => entry.userId === me.userId) ? me : null;
  const isMe = (entry: LeaderboardEntry) => entry.userId === currentUserId;

  return (
    <section aria-labelledby="ranking-people-title" className="min-w-0 space-y-6" data-testid="ranking-board">
      <h2 id="ranking-people-title" className="sr-only">
        Ranking osób
      </h2>
      {/* Trzy karty w rzędzie dopiero od xl: przy 1024 px obok menu karta ma ~220 px i XP z modułami się nie mieszczą. */}
      <ol className="grid grid-cols-1 gap-x-5 gap-y-6 xl:grid-cols-3" aria-label="Pierwsze miejsca">
        <LeaderCard entry={first} isMe={isMe(first)} streak={isMe(first) ? streak : null} />
        {cards.map((entry) => (
          <PlaceCard key={entry.userId} entry={entry} isMe={isMe(entry)} />
        ))}
      </ol>
      {(rows.length > 0 || meOutsideTop) && (
        // Bez overflow-hidden - dymki przypiętych odznak wychodzą nad wiersz.
        <Card>
          <table className="w-full text-sm" data-testid="ranking-table">
            <caption className="sr-only">Dalsze miejsca w rankingu</caption>
            <thead>
              <tr className="border-b border-border text-left text-[13px] text-muted">
                <th scope="col" className="w-12 px-3 py-3.5 font-medium sm:w-28 sm:px-6">
                  <span className="max-sm:sr-only">Pozycja</span>
                  <span aria-hidden="true" className="sm:hidden">
                    #
                  </span>
                </th>
                <th scope="col" className="px-2 py-3.5 font-medium">
                  Pracownik
                </th>
                <th scope="col" className="hidden px-2 py-3.5 font-medium md:table-cell md:w-[19%]">
                  Dział
                </th>
                <th scope="col" className="hidden px-2 py-3.5 font-medium sm:table-cell sm:w-[15%]">
                  Moduły
                </th>
                <th scope="col" className="px-3 py-3.5 font-medium max-sm:text-right sm:w-[15%] sm:pr-6">
                  Punkty XP
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((entry) => (
                <RankingRow key={entry.userId} entry={entry} isMe={isMe(entry)} />
              ))}
              {meOutsideTop && (
                <>
                  <tr aria-hidden="true">
                    <td colSpan={5} className="py-1 text-center text-xs font-bold leading-none text-muted">
                      ⋯
                    </td>
                  </tr>
                  <RankingRow entry={meOutsideTop} isMe />
                </>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </section>
  );
}

function Name({ entry, isMe, className = '' }: { entry: LeaderboardEntry; isMe: boolean; className?: string }) {
  return (
    <p className={`flex min-w-0 items-center gap-2 font-semibold text-ink ${className}`}>
      <span className="min-w-0 break-words" data-testid="leaderboard-name">
        {nameOf(entry)}
      </span>
      {isMe && <Pill tone="acc">Ty</Pill>}
    </p>
  );
}

const initialsOf = (entry: LeaderboardEntry) => initialsFrom(entry.firstName, entry.lastName ?? entry.lastInitial, '');

function modulesLabel({ modules }: LeaderboardEntry) {
  return `${modules.completed}/${modules.total} ${plural(modules.total, 'modułu', 'modułów', 'modułów')}`;
}

function LeaderCard({ entry, isMe, streak }: { entry: LeaderboardEntry; isMe: boolean; streak: number | null }) {
  return (
    <li
      className="card-surface relative flex min-w-0 flex-col gap-5 rounded-card border border-border bg-surface p-5 sm:p-6 xl:col-span-3 xl:flex-row xl:items-center xl:justify-between xl:pr-24"
      data-testid="leader-card"
      data-me={isMe || undefined}
    >
      <div className="flex min-w-0 items-center gap-4 sm:gap-6">
        <Medal rank={entry.rank} size="lg" />
        <span className="relative hidden shrink-0 rounded-full p-1 ring-2 ring-accent sm:block">
          <AvatarDisplay avatarUrl={entry.avatarUrl} size="lg" initials={initialsOf(entry)} userId={entry.userId} />
          <span aria-hidden="true" className="absolute bottom-0.5 right-0.5 h-5 w-5 rounded-full border-2 border-surface bg-accent" />
        </span>
        <div className="min-w-0">
          <Name entry={entry} isMe={isMe} className="text-xl" />
          {entry.department && <p className="mt-0.5 break-words text-sm text-muted">{entry.department}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-accent-soft px-2.5 py-1 text-sm font-semibold text-accent-ink">{levelOf(entry)}</span>
            {/* Telefon: zawsze we własnej linii - obok poziomu dymek z nazwą wychodził poza ekran. */}
            <PinnedBadges pinned={entry.pinned} className="max-sm:w-full" />
          </div>
        </div>
      </div>
      <ul className="flex flex-wrap items-center gap-x-7 gap-y-2 pr-16 text-base tabular-nums text-ink-2 sm:text-lg xl:shrink-0 xl:pr-0" aria-label="Wynik">
        <li className="flex items-center gap-2 whitespace-nowrap font-semibold text-ink" data-testid="place-xp">
          <Bolt size={20} aria-hidden="true" />
          {XP.format(entry.xp)} XP
        </li>
        <li className="flex items-center gap-2 whitespace-nowrap">
          <BookOpen size={20} aria-hidden="true" />
          {modulesLabel(entry)}
        </li>
        {streak !== null && streak > 0 && (
          <li className="flex items-center gap-2 whitespace-nowrap" data-testid="leader-streak">
            <Flame size={20} aria-hidden="true" />
            {streak} {plural(streak, 'dzień', 'dni', 'dni')} serii
          </li>
        )}
      </ul>
      {/* Wstęga z koroną w rogu; własne pudełko z obcięciem, żeby karta nie ucinała dymków odznak. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-card">
        <svg viewBox="0 0 100 100" className="absolute bottom-0 right-0 h-20 w-20 text-accent-solid xl:h-24 xl:w-24">
          <path d="M0 100L100 0v66l-34 34z" fill="currentColor" />
          <g transform="translate(66 66) rotate(-45)" fill="#fff">
            <path d="M-11 4L-14-8l8 5 6-9 6 9 8-5-3 12z" strokeLinejoin="round" stroke="#fff" strokeWidth="1.5" />
            <rect x="-11.5" y="7.5" width="23" height="3.5" rx="1.5" />
          </g>
        </svg>
      </span>
    </li>
  );
}

function PlaceCard({ entry, isMe }: { entry: LeaderboardEntry; isMe: boolean }) {
  return (
    <li className="card-surface flex min-w-0 flex-col justify-between rounded-card border border-border bg-surface p-5 sm:p-6" data-testid="place-card" data-me={isMe || undefined}>
      <div className="flex min-w-0 items-center gap-4">
        <AvatarDisplay avatarUrl={entry.avatarUrl} size="card" initials={initialsOf(entry)} userId={entry.userId} neutral />
        <div className="min-w-0 flex-1">
          <Name entry={entry} isMe={isMe} />
          <p className="mt-0.5 text-sm font-medium text-accent-ink">{levelOf(entry)}</p>
          {entry.department && <p className="mt-0.5 break-words text-sm text-muted">{entry.department}</p>}
        </div>
        <Medal rank={entry.rank} />
      </div>
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4 font-semibold tabular-nums">
        <span className="whitespace-nowrap" data-testid="place-xp">
          {XP.format(entry.xp)} XP
        </span>
        <PinnedBadges pinned={entry.pinned} />
        <span className="whitespace-nowrap">{modulesLabel(entry)}</span>
      </div>
    </li>
  );
}

function RankingRow({ entry, isMe }: { entry: LeaderboardEntry; isMe: boolean }) {
  // D-343: własny wiersz na neutralnym szarym tle, nie na fioletowym.
  const cell = isMe ? 'bg-hover' : '';
  return (
    <tr data-testid="ranking-row" data-me={isMe || undefined}>
      <td className={`${cell} px-3 py-3.5 font-semibold tabular-nums text-muted sm:px-6`}>{entry.rank}</td>
      <td className={`${cell} px-2 py-3.5`}>
        <div className="flex min-w-0 items-center gap-3">
          <AvatarDisplay avatarUrl={entry.avatarUrl} size="sm" initials={initialsOf(entry)} userId={entry.userId} neutral />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Name entry={entry} isMe={isMe} />
              <PinnedBadges pinned={entry.pinned} className="max-sm:hidden" />
            </div>
            <p className="mt-0.5 text-[13px] text-muted">{levelOf(entry)}</p>
            {/* Telefon: dział i moduły pod nazwiskiem (kolumny są ukryte). */}
            <p className={`mt-0.5 break-words text-[13px] text-muted ${entry.department ? 'md:hidden' : 'sm:hidden'}`}>
              {entry.department}
              <span className="sm:hidden">
                {entry.department ? ' · ' : ''}
                {modulesLabel(entry)}
              </span>
            </p>
          </div>
        </div>
      </td>
      <td className={`${cell} hidden break-words px-2 py-3.5 text-ink-2 md:table-cell`}>{entry.department ?? '–'}</td>
      <td className={`${cell} hidden whitespace-nowrap px-2 py-3.5 tabular-nums text-ink-2 sm:table-cell`}>
        {entry.modules.completed} / {entry.modules.total}
      </td>
      <td className={`${cell} whitespace-nowrap px-3 py-3.5 font-semibold tabular-nums max-sm:text-right sm:pr-6`} data-testid="place-xp">
        {XP.format(entry.xp)} XP
      </td>
    </tr>
  );
}
