import Link from 'next/link';
import { Users } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import type { DepartmentLeaderboard, Leaderboard } from '@/lib/gamification-types';
import type { RankingFilter } from '@/lib/ranking-filter';
import DepartmentLeague from './DepartmentLeague';
import RankingBanner from './RankingBanner';
import RankingBoard from './RankingBoard';
import RankingToolbar from './RankingToolbar';

const NO_FILTER: RankingFilter = { period: 'all', departmentId: null };

// Treść strony „Ranking” (makieta „Ranking firmowy”, D-346) - wspólna dla strony i podglądu /dev/ranking-harness: baner z tytułem strony,
// pasek filtrów, ranking osób, pod nim liga działów na pełną szerokość (decyzja właściciela). Ranking wyłączony przez admina - sam
// komunikat; organizacja poniżej 5 aktywnych osób (`available: false`, D-309) - komunikat zamiast rankingu osób.
export default function RankingView({
  leaderboard,
  currentUserId,
  quarter,
  all,
  isAdmin = false,
  filter = NO_FILTER,
  streak = null,
}: {
  leaderboard: Leaderboard | null;
  currentUserId: string | null;
  quarter: DepartmentLeaderboard | null;
  all: DepartmentLeaderboard | null;
  /** Administrator organizacji - przy wyłączonym rankingu dostaje odnośnik do ustawień. */
  isAdmin?: boolean;
  filter?: RankingFilter;
  /** Dni nauki z rzędu pytającego; null - nie wiadomo (wtedy nic nie pokazujemy). */
  streak?: number | null;
}) {
  return (
    <div className="space-y-6">
      <RankingBanner me={leaderboard?.available ? leaderboard.me : null} />
      <Content {...{ leaderboard, currentUserId, quarter, all, isAdmin, filter, streak }} />
    </div>
  );
}

function Content({
  leaderboard,
  currentUserId,
  quarter,
  all,
  isAdmin,
  filter,
  streak,
}: Required<Parameters<typeof RankingView>[0]>) {
  if (!leaderboard || currentUserId === null) {
    return (
      <p role="alert" className="rounded-card bg-danger-soft p-4 text-sm font-semibold text-danger">
        Nie udało się załadować rankingu. Spróbuj odświeżyć stronę za chwilę.
      </p>
    );
  }
  if (!leaderboard.enabled) {
    return (
      <Card className="p-5 text-sm text-muted">
        Ranking jest wyłączony w Twojej organizacji.
        {/* Administrator widzi „Ranking” w menu zawsze (D-312) - wskazówka, gdzie go włączyć. */}
        {isAdmin && (
          <>
            {' '}
            Włączysz go w{' '}
            <Link href="/dashboard/settings" className={`rounded font-semibold text-accent-ink underline underline-offset-2 ${FOCUS_RING}`}>
              Ustawieniach
            </Link>
            .
          </>
        )}
      </Card>
    );
  }
  const filtered = filter.departmentId !== null;
  return (
    <>
      {(leaderboard.available || filtered) && <RankingToolbar filter={filter} leaderboard={leaderboard} />}
      {leaderboard.available ? (
        <RankingBoard leaderboard={leaderboard} currentUserId={currentUserId} period={filter.period} streak={streak} />
      ) : (
        <Card data-testid="ranking-unavailable">
          {/* Nagłówek sekcji dla czytników (tytuł EmptyState to h3) - kolejność nagłówków h1 → h2 → h3. */}
          <h2 className="sr-only">Ranking osób</h2>
          {filtered ? (
            <EmptyState icon={Users} title="Ten dział nie ma rankingu" description="Ranking działu pokazujemy, gdy ma co najmniej 5 aktywnych osób. Wybierz inny dział." />
          ) : (
            <EmptyState
              icon={Users}
              title="Ranking pojawi się wkrótce"
              description="Ranking pokazujemy, gdy w organizacji jest co najmniej 5 aktywnych osób."
            />
          )}
        </Card>
      )}
      {/* Przy każdym pokazanym rankingu (D-313, D-346): jedyne miejsce, które mówi pracownikowi, jakie jego dane widzą inni. */}
      {leaderboard.available && (
        <p className="text-[13px] text-muted" data-testid="ranking-privacy">
          Ranking widzą wszyscy w Twojej organizacji: imię i nazwisko, dział (od 5 osób), poziom, XP, liczbę modułów i przypięte odznaki. Ta
          sama liczba XP to to samo miejsce.
        </p>
      )}
      <DepartmentLeague quarter={quarter} all={all} />
    </>
  );
}
