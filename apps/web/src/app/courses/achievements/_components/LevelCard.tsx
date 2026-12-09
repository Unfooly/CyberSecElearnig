import Card from '@/components/ui/Card';
import ProgressBar from '@/components/ui/ProgressBar';
import type { GamificationOverview } from '@/lib/gamification-types';

// Karta poziomu nad siatką osiągnięć (makieta 04, D-264): numer poziomu w kole, postęp do następnego poziomu paskiem, XP i ile brakuje.
// Dane z GET /users/me/gamification - te same co karta gracza na stronie głównej. Nazwy poziomów z makiety („Młodszy detektyw”)
// aplikacja nie ma (B-207).
export type LevelOverview = Pick<GamificationOverview, 'xp' | 'level' | 'nextLevelXp' | 'currentLevelProgressPercent'>;

export default function LevelCard({ overview }: { overview: LevelOverview }) {
  const percent = Math.min(100, Math.max(0, Math.round(overview.currentLevelProgressPercent)));
  const missingXp = Math.max(0, overview.nextLevelXp - overview.xp);
  return (
    <Card className="mb-6 flex flex-wrap items-center gap-4 p-5 sm:flex-nowrap sm:gap-6 sm:px-6" data-testid="level-card">
      <div
        aria-hidden="true"
        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-accent-solid text-[28px] font-extrabold text-white sm:h-20 sm:w-20 sm:text-[32px]"
      >
        {overview.level}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[22px] font-extrabold leading-tight tracking-[-0.01em] sm:text-[26px]">Poziom {overview.level}</p>
        <div className="mt-3">
          <ProgressBar value={percent} thick label={`Postęp do poziomu ${overview.level + 1}`} />
        </div>
      </div>
      <div className="w-full text-left sm:w-auto sm:shrink-0 sm:text-right">
        <p className="text-[22px] font-extrabold leading-tight [font-variant-numeric:tabular-nums] sm:text-[26px]">{overview.xp} XP</p>
        <p className="mt-1 text-sm text-muted [font-variant-numeric:tabular-nums]">
          {missingXp > 0 ? `${missingXp} XP do poziomu ${overview.level + 1}` : `Poziom ${overview.level + 1} tuż-tuż`}
        </p>
      </div>
    </Card>
  );
}
