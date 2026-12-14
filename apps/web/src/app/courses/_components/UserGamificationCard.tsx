import Link from 'next/link';
import { ArrowRight, Award } from '@/components/icons';
import Card from '@/components/ui/Card';
import { FOCUS_RING } from '@/components/ui/Button';
import UiProgressBar from '@/components/ui/ProgressBar';
import { achievementImage, type GamificationOverview, type PinnedAchievement } from '@/lib/gamification-types';

export const XP = new Intl.NumberFormat('pl-PL');

/** XP brakujące do następnego poziomu (`nextLevelXp` z API to próg łączny, nie reszta); nigdy ujemne. */
export function xpToNextLevel(overview: Pick<GamificationOverview, 'xp' | 'nextLevelXp'>): number {
  return Math.max(0, overview.nextLevelXp - overview.xp);
}

// Karta „Twój postęp” (D-306, wygląd D-339 wg makiety „new desig” Moduły): numer poziomu w fioletowym pierścieniu, „Poziom N” i
// „XP / próg”, pasek do następnego poziomu z podpisem „X XP do Poziomu N+1”; pod kreską przypięte odznaki (D-112, tylko przypięte -
// D-268) wprost na białym tle i link „Wszystkie osiągnięcia”. Liczba ukończonych modułów jest w podtytule strony (D-339).
export default function UserGamificationCard({ overview, pinned = [] }: { overview: GamificationOverview; pinned?: PinnedAchievement[] }) {
  const percent = Math.round(Math.min(100, Math.max(0, overview.currentLevelProgressPercent)));
  const missing = xpToNextLevel(overview);

  return (
    <Card className="flex flex-col p-6">
      <section aria-labelledby="level-heading" className="flex flex-1 flex-col">
        <p className="text-[13px] font-medium text-accent-ink">Twój postęp</p>
        <div className="mt-3 flex items-center gap-4">
          <span
            aria-hidden="true"
            className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-[3px] border-accent text-[24px] font-bold text-accent-ink [font-variant-numeric:tabular-nums]"
          >
            {overview.level}
          </span>
          <div className="min-w-0">
            <h2 id="level-heading" className="text-xl font-semibold leading-tight">
              Poziom {overview.level}
            </h2>
            <p className="text-[13px] text-muted [font-variant-numeric:tabular-nums]">
              {XP.format(overview.xp)} / {XP.format(overview.nextLevelXp)} XP
            </p>
          </div>
        </div>

        <div className="mt-4">
          <UiProgressBar value={percent} label={`Postęp do poziomu ${overview.level + 1}`} />
          <p className="mt-2 text-xs font-medium text-accent-ink [font-variant-numeric:tabular-nums]">
            {XP.format(missing)} XP do Poziomu {overview.level + 1}
          </p>
        </div>

        <div className="mt-5 border-t border-border pt-4">
          <h3 className="text-[13px] font-medium text-muted">Osiągnięcia</h3>
          {pinned.length > 0 ? (
            <ul className="mt-2.5 flex flex-wrap gap-2.5" aria-label="Przypięte odznaki">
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
            <p className="mt-1.5 text-[13px] text-muted">Przypnij odznaki na stronie osiągnięć.</p>
          )}
        </div>

        <Link
          href="/courses/achievements"
          className={`mt-auto inline-flex min-h-11 w-fit items-center gap-1.5 rounded-lg pt-3 text-sm font-semibold text-accent-ink hover:underline ${FOCUS_RING}`}
        >
          Wszystkie osiągnięcia
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </section>
    </Card>
  );
}
