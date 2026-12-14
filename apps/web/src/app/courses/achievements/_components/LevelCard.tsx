import Link from 'next/link';
import { ArrowRight } from '@/components/icons';
import { FOCUS_RING } from '@/components/ui/Button';
import type { GamificationOverview } from '@/lib/gamification-types';
import AvatarDisplay from '../../_components/AvatarDisplay';

const XP = new Intl.NumberFormat('pl-PL');

/** Kafelków jest 1-3 (kategoria i miejsce tylko z danymi) - siatka bez pustej kolumny. */
const TILE_COLUMNS: Record<number, string> = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' };

export type LevelOverview = Pick<GamificationOverview, 'xp' | 'level' | 'nextLevelXp' | 'currentLevelProgressPercent'> & {
  /** Avatar z GET /users/me/gamification; null - ikona domyślna. */
  avatarUrl?: string | null;
};

export interface HeroStats {
  /** Zdobyte i wszystkie odznaki. */
  badges: { unlocked: number; total: number };
  /** Najmocniejsza kategoria z „Doświadczenia” (tylko w trybie kategorii); null - bez kafelka. */
  topCategory: { label: string; percent: number } | null;
  /** Własne miejsce w rankingu firmy; null - ranking wyłączony albo niedostępny, bez kafelka. */
  rank: number | null;
}

/**
 * Ciemny baner „Osiągnięć” wg makiety (D-341): awatar w pierścieniu, „Poziom N”, łączne XP, pasek do następnego poziomu i jedyny pełny
 * fioletowy przycisk strony - do następnego modułu (ten sam wybór co na Starcie); po prawej kafelki: odznaki, najmocniejsza kategoria,
 * miejsce w firmie. Baner jest zawsze ciemny (obie wersje motywu), dlatego kolory wprost, nie z tokenów. Bez nazwy rangi - nazwy
 * poziomów to osobny PR (D-340, krok 4); bez danych poziomu - baner bez części o poziomie.
 */
export default function LevelCard({
  overview,
  next = null,
  stats,
}: {
  overview: LevelOverview | null;
  next?: { courseId: string; title: string; started?: boolean } | null;
  stats: HeroStats;
}) {
  const tiles = [
    { label: 'Zdobyte odznaki', value: `${stats.badges.unlocked} z ${stats.badges.total}` },
    ...(stats.topCategory ? [{ label: stats.topCategory.label, value: `${stats.topCategory.percent}%` }] : []),
    ...(stats.rank !== null ? [{ label: 'W firmie', value: `#${stats.rank}` }] : []),
  ];

  return (
    <section
      aria-labelledby={overview ? 'level-heading' : undefined}
      aria-label={overview ? undefined : 'Twój postęp'}
      data-testid="level-card"
      className="relative mb-6 overflow-hidden rounded-2xl border border-zinc-800 bg-[#0F1219] p-6 shadow-md sm:p-7"
    >
      {/* Głęboka, subtelna poświata - bez neonu. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_0%,rgba(124,58,237,0.22),transparent_55%)]" />
      <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
        <div className="flex flex-1 flex-col items-start gap-5 sm:flex-row sm:items-center">
          <span className="shrink-0 rounded-full ring-2 ring-purple-500/70 ring-offset-4 ring-offset-[#0F1219]">
            <AvatarDisplay avatarUrl={overview?.avatarUrl ?? null} size="lg" label="Twój avatar" />
          </span>
          <div className="w-full max-w-md flex-1">
            {overview && <LevelProgress overview={overview} />}
            {next && (
              <Link
                href={`/courses/${next.courseId}`}
                className={`mt-4 inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-purple-700 ${FOCUS_RING}`}
              >
                {/* Jak na Starcie (D-306): nieotwarty moduł - „Zacznij”, rozpoczęty - „Kontynuuj”. */}
                {next.started === false ? 'Zacznij' : 'Kontynuuj'} „{next.title}”
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
        <dl className={`grid shrink-0 gap-3 ${TILE_COLUMNS[tiles.length]}`}>
          {tiles.map((tile) => (
            <div key={tile.label} className="flex min-w-0 flex-col sm:min-w-[116px] rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3.5 text-center">
              <dt className="order-2 mt-0.5 truncate text-xs text-zinc-400" title={tile.label}>
                {tile.label}
              </dt>
              <dd className="order-1 text-xl font-bold text-white tabular-nums">{tile.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function LevelProgress({ overview }: { overview: LevelOverview }) {
  const percent = Math.min(100, Math.max(0, Math.round(overview.currentLevelProgressPercent)));
  const missingXp = Math.max(0, overview.nextLevelXp - overview.xp);
  const nextLevel = overview.level + 1;
  return (
    <>
      <h2 id="level-heading" className="text-2xl font-bold text-white">
        Poziom {overview.level}
      </h2>
      <p className="mt-0.5 text-sm text-zinc-400 tabular-nums">{XP.format(overview.xp)} XP</p>
      <div
        role="progressbar"
        aria-label={`Postęp do poziomu ${nextLevel}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-800"
      >
        <div className="h-full rounded-full bg-gradient-to-r from-purple-500 to-indigo-400" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-zinc-400 tabular-nums">
        Do poziomu {nextLevel}: {XP.format(missingXp)} XP
      </p>
    </>
  );
}
