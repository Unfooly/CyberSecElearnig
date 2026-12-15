import { ArrowRight } from '@/components/icons';
import { ButtonLink } from '@/components/ui/Button';
import type { GamificationOverview } from '@/lib/gamification-types';
import { levelName } from '@/lib/level-names';
import AvatarDisplay from '../../_components/AvatarDisplay';

const XP = new Intl.NumberFormat('pl-PL');

/**
 * Kafelków jest 1-3 (kategoria i miejsce tylko z danymi) - siatka bez pustej kolumny; od 2xl stała szerokość (~8,5rem na kafelek),
 * żeby długa nazwa kategorii się skracała, a nie rozpychała baner.
 */
const TILE_COLUMNS: Record<number, string> = {
  1: 'grid-cols-1 2xl:w-[9rem]',
  2: 'grid-cols-1 sm:grid-cols-2 2xl:w-[17.5rem]',
  3: 'grid-cols-1 sm:grid-cols-3 2xl:w-[26rem]',
};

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
 * Ciemny baner „Osiągnięć” wg makiety (D-341): awatar w pierścieniu, „Poziom N · nazwa”, łączne XP, pasek do następnego poziomu
 * i jedyny pełny fioletowy przycisk strony - do następnego modułu (ten sam wybór co na Starcie); kafelki: odznaki,
 * najmocniejsza kategoria, miejsce w firmie (pod spodem, od 2xl po prawej). Baner jest zawsze ciemny (obie wersje motywu),
 * dlatego kolory wprost, nie z tokenów - to samo tło co „Aktualny moduł” na Modułach. Obok numeru nazwa poziomu
 * (D-340, krok 4); bez danych poziomu - baner bez części o poziomie.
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
    { label: 'Zdobyte odznaki', value: `${stats.badges.unlocked} z ${stats.badges.total}`, kicker: null as string | null },
    // „Najmocniejsza:” - bez tego „Higiena IT 67%” wyglądałoby jak postęp jedynej kategorii.
    // Dwie linie: od 2xl kafelek ma ~97 px, a w jednej linii prefiks zjadał całą nazwę kategorii (review D-341, runda 2).
    ...(stats.topCategory ? [{ label: stats.topCategory.label, value: `${stats.topCategory.percent}%`, kicker: 'Najmocniejsza' }] : []),
    ...(stats.rank !== null ? [{ label: 'W firmie', value: `#${stats.rank}`, kicker: null }] : []),
  ];

  return (
    <section
      aria-labelledby={overview ? 'level-heading' : undefined}
      aria-label={overview ? undefined : 'Twój postęp'}
      data-testid="level-card"
      className="relative mb-6 overflow-hidden rounded-card border border-zinc-800 bg-[#0F1219] p-6 sm:p-7"
    >
      {/* Głęboka, subtelna poświata - bez neonu. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_0%,rgba(124,58,237,0.22),transparent_55%)]" />
      {/* Obok siebie dopiero od 2xl: przy lg/xl (z menu bocznym) kafelki z długą kategorią zgniatały poziom i przycisk (review D-341). */}
      <div className="relative flex flex-col justify-between gap-6 2xl:flex-row 2xl:items-center">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-5 sm:flex-row sm:items-center">
          <span className="shrink-0 rounded-full ring-2 ring-purple-500/70 ring-offset-4 ring-offset-[#0F1219]">
            <AvatarDisplay avatarUrl={overview?.avatarUrl ?? null} size="lg" label="Twój avatar" />
          </span>
          <div className="w-full min-w-0 max-w-md flex-1">
            {overview && <LevelProgress overview={overview} />}
            {next && (
              // Ten sam przycisk co „Kontynuuj naukę” w „Aktualnym module” na Modułach (D-340).
              // Przycisk nie łamie linii (whitespace-nowrap) - długi tytuł skraca się wielokropkiem, czytnik ma pełną nazwę.
              <ButtonLink href={`/courses/${next.courseId}`} className="mt-4 w-full max-w-full sm:w-fit">
                {/* Jak na Starcie (D-306): nieotwarty moduł - „Zacznij”, rozpoczęty - „Kontynuuj”. */}
                {next.started === false ? 'Zacznij' : 'Kontynuuj'} <span className="min-w-0 truncate">„{next.title}”</span>
                <ArrowRight size={16} aria-hidden="true" />
              </ButtonLink>
            )}
          </div>
        </div>
        {/* Telefon: kafelek w wierszu (podpis po lewej, wartość po prawej), od sm kafelki obok siebie, od 2xl stała szerokość. */}
        <dl className={`grid gap-3 ${TILE_COLUMNS[tiles.length]}`}>
          {tiles.map((tile) => (
            <div
              key={tile.label}
              className="flex min-w-0 items-baseline justify-between gap-3 rounded-btn border border-white/10 bg-white/[0.04] px-4 py-3 sm:flex-col sm:items-stretch sm:justify-start sm:gap-0 sm:py-3.5 sm:text-center"
            >
              <dt className="min-w-0 text-xs text-zinc-400 sm:order-2 sm:mt-0.5">
                {tile.kicker && (
                  <span className="block">
                    {tile.kicker}
                    <span className="sr-only">:</span>{' '}
                  </span>
                )}
                <span className="block truncate">{tile.label}</span>
              </dt>
              <dd className="shrink-0 whitespace-nowrap text-xl font-bold text-white tabular-nums sm:order-1">{tile.value}</dd>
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
        Poziom {overview.level} · {levelName(overview.level)}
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
        <div data-progress-fill className="h-full rounded-full bg-[#8B5CF6]" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-zinc-400 tabular-nums">
        Do poziomu {nextLevel}: {XP.format(missingXp)} XP
      </p>
    </>
  );
}
