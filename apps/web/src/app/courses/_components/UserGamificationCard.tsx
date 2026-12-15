import Link from 'next/link';
import { ArrowRight, Award, Flame } from '@/components/icons';
import Card from '@/components/ui/Card';
import { FOCUS_RING } from '@/components/ui/Button';
import UiProgressBar from '@/components/ui/ProgressBar';
import { achievementImage, type GamificationOverview, type PinnedAchievement } from '@/lib/gamification-types';
import { levelName } from '@/lib/level-names';
import { plural } from '@/lib/plural';
import AvatarDisplay from './AvatarDisplay';

export const XP = new Intl.NumberFormat('pl-PL');

/** XP brakujące do następnego poziomu (`nextLevelXp` z API to próg łączny, nie reszta); nigdy ujemne. */
export function xpToNextLevel(overview: Pick<GamificationOverview, 'xp' | 'nextLevelXp'>): number {
  return Math.max(0, overview.nextLevelXp - overview.xp);
}

/** „Jakub P.” → „JP” (awatar bez obrazka); brak imienia - ikona domyślna. */
export function initialsOf(name: string | null): string | undefined {
  const letters = (name ?? '')
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase();
  return letters.length > 0 ? letters.slice(0, 2) : undefined;
}

/** Liczba zdobytych i wszystkich osiągnięć (z GET /gamification/badges); null - lista nie przyszła. */
export interface BadgeCount {
  unlocked: number;
  total: number;
}

// Karta „Twój profil” (D-306; wygląd wg drugiej makiety „Moduły”, D-340): awatar użytkownika (zamiast lisa z makiety - brak assetu,
// decyzja właściciela), imię z inicjałem nazwiska, pigułka „Poziom N · nazwa” (`lib/level-names`), pasek statystyk tylko z danymi, które
// są (miejsce w firmie - gdy ranking włączony i dostępny; XP), pod nim „N dni nauki z rzędu” (D-345, gdy seria trwa), pasek do
// następnego poziomu, „Osiągnięcia (X z Y)” z przypiętymi odznakami (D-268) i linkiem.
export default function UserGamificationCard({
  overview,
  pinned = [],
  name = null,
  rank = null,
  streak = null,
  badges = null,
}: {
  overview: GamificationOverview;
  pinned?: PinnedAchievement[];
  /** „Jakub P.” z GET /users/me/display-name; null - bez linii. */
  name?: string | null;
  /** Miejsce w rankingu organizacji; null - ranking wyłączony, niedostępny albo nie przyszedł (bez statystyki). */
  rank?: number | null;
  /** Dni nauki z rzędu (D-345); null albo 0 - bez licznika. */
  streak?: number | null;
  badges?: BadgeCount | null;
}) {
  const percent = Math.round(Math.min(100, Math.max(0, overview.currentLevelProgressPercent)));
  const missing = xpToNextLevel(overview);
  const stats = [
    rank !== null ? { value: `#${rank}`, label: 'w firmie' } : null,
    { value: XP.format(overview.xp), label: 'XP' },
  ].filter((stat): stat is { value: string; label: string } => stat !== null);

  return (
    <Card className="p-5">
      <section aria-labelledby="profile-heading">
        <h2 id="profile-heading" className="text-base font-semibold">
          Twój profil
        </h2>

        <div className="mt-3 flex flex-col items-center text-center">
          <span className="rounded-full shadow-card">
            <AvatarDisplay avatarUrl={overview.avatarUrl} size="lg" label="Twój avatar" initials={initialsOf(name)} />
          </span>
          {name && <p className="mt-3 text-base font-bold">{name}</p>}
          <p className="mt-1.5 rounded border border-border px-2 py-0.5 text-sm font-semibold text-ink tabular-nums">
            Poziom {overview.level} · {levelName(overview.level)}
          </p>
        </div>

        <dl className={`mt-4 grid gap-2 rounded-btn bg-raised p-3 text-center ${stats.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {stats.map((stat) => (
            <div key={stat.label} className="flex flex-col-reverse">
              <dt className="text-xs text-muted">{stat.label}</dt>
              <dd className="text-sm font-semibold [font-variant-numeric:tabular-nums]">{stat.value}</dd>
            </div>
          ))}
        </dl>

        {streak !== null && streak > 0 && (
          <p className="mt-3 flex items-center justify-center gap-2 text-sm font-semibold tabular-nums" data-testid="profile-streak">
            <Flame size={16} aria-hidden="true" className="shrink-0 text-muted" />
            {`${streak} ${plural(streak, 'dzień', 'dni', 'dni')} nauki z rzędu`}
          </p>
        )}

        <div className="mt-4">
          <p className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 text-sm [font-variant-numeric:tabular-nums]">
            <span className="font-semibold">
              Do Poziomu {overview.level + 1}: {XP.format(missing)} XP
            </span>
            <span className="text-xs text-muted">
              {XP.format(overview.xp)} / {XP.format(overview.nextLevelXp)} XP
            </span>
          </p>
          <UiProgressBar value={percent} label={`Postęp do poziomu ${overview.level + 1}`} thick />
        </div>

        <div className="mt-5 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3 className="text-sm font-semibold [font-variant-numeric:tabular-nums]">
              Osiągnięcia{badges ? ` (${badges.unlocked} z ${badges.total})` : ''}
            </h3>
            <Link
              href="/courses/achievements"
              className={`inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}
            >
              Zobacz osiągnięcia
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          {pinned.length > 0 ? (
            <ul className="mt-1 flex flex-wrap gap-2.5" aria-label="Przypięte odznaki">
              {pinned.map((badge) => {
                const image = achievementImage(badge.icon);
                return (
                  <li key={badge.code} title={badge.title} className={`grid h-11 w-11 place-items-center ${image ? '' : 'rounded-full bg-warning-soft text-warning-ink'}`}>
                    {image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- statyczna grafika z public/achievements; heksagon bez tła (D-261)
                      <img src={image} alt={badge.title} className="h-11 w-11 object-contain" />
                    ) : (
                      <Award size={20} strokeWidth={2} role="img" aria-label={badge.title} />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted">Przypnij odznaki na stronie osiągnięć.</p>
          )}
        </div>
      </section>
    </Card>
  );
}
