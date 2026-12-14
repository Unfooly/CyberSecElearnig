import Link from 'next/link';
import { Users } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import type { DepartmentLeaderboard, Leaderboard } from '@/lib/gamification-types';
import DepartmentLeague from './DepartmentLeague';
import RankingBoard from './RankingBoard';

// Treść strony „Ranking” (makieta „ranking”, D-310) - wspólna dla strony i podglądu /dev/ranking-harness: ranking osób po lewej, liga
// działów po prawej (od 1400 px okna; niżej pod spodem). Ranking wyłączony przez admina - sam komunikat; organizacja poniżej 5 aktywnych osób
// (`available: false`, D-309) - komunikat zamiast rankingu osób.
export default function RankingView({
  leaderboard,
  currentUserId,
  quarter,
  all,
  isAdmin = false,
}: {
  leaderboard: Leaderboard | null;
  currentUserId: string | null;
  quarter: DepartmentLeaderboard | null;
  all: DepartmentLeaderboard | null;
  /** Administrator organizacji - przy wyłączonym rankingu dostaje odnośnik do ustawień. */
  isAdmin?: boolean;
}) {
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
  return (
    // Siatka 12 kolumn (D-319): ranking osób 8/12, „Działy” 4/12. Dwie kolumny dopiero od 1400 px okna: obok menu ranking osób potrzebuje
    // ~680 px na podium i pełną tabelę (przy lg-xl rozjeżdżał się - przegląd PR 11b). Niżej „Działy” pod rankingiem, na pełnej szerokości.
    <div className="grid grid-cols-1 items-start gap-6 min-[1400px]:grid-cols-12">
      {leaderboard.available ? (
        <div className="min-w-0 min-[1400px]:col-span-8">
          <RankingBoard leaderboard={leaderboard} currentUserId={currentUserId} />
        </div>
      ) : (
        <Card data-testid="ranking-unavailable" className="min-[1400px]:col-span-8">
          {/* Nagłówek sekcji dla czytników (tytuł EmptyState to h3) - kolejność nagłówków h1 → h2 → h3. */}
          <h2 className="sr-only">Ranking osób</h2>
          <EmptyState
            icon={Users}
            title="Ranking pojawi się wkrótce"
            description="Ranking pokazujemy, gdy w organizacji jest co najmniej 5 aktywnych osób."
          />
        </Card>
      )}
      <div className="min-w-0 min-[1400px]:col-span-4">
        <DepartmentLeague quarter={quarter} all={all} />
      </div>
    </div>
  );
}
