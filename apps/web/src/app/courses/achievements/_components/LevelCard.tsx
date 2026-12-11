import Card from '@/components/ui/Card';
import { ButtonLink } from '@/components/ui/Button';
import ProgressBar from '@/components/ui/ProgressBar';
import type { GamificationOverview } from '@/lib/gamification-types';

const XP = new Intl.NumberFormat('pl-PL');

export type LevelOverview = Pick<GamificationOverview, 'xp' | 'level' | 'nextLevelXp' | 'currentLevelProgressPercent'>;

// Karta poziomu wg makiety „osiągnięcia” (redesign saas, D-308): numer w kole, „Poziom N” i XP, „Do poziomu N+1: X XP” z paskiem i
// przycisk do następnego modułu (ten sam wybór co na Starcie - zaległy, rozpoczęty, nowy). Bez modułu do zrobienia - bez przycisku.
export default function LevelCard({ overview, next = null }: { overview: LevelOverview; next?: { courseId: string; title: string; started?: boolean } | null }) {
  const percent = Math.min(100, Math.max(0, Math.round(overview.currentLevelProgressPercent)));
  const missingXp = Math.max(0, overview.nextLevelXp - overview.xp);
  return (
    <Card className="p-6">
      <section aria-labelledby="level-heading" className="flex flex-col gap-5" data-testid="level-card">
        <div className="flex items-center gap-[18px]">
          <span
            aria-hidden="true"
            className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-accent-solid text-[26px] font-extrabold text-white [font-variant-numeric:tabular-nums]"
          >
            {overview.level}
          </span>
          <div className="min-w-0">
            <h2 id="level-heading" className="text-[23px] font-extrabold leading-tight tracking-[-0.01em]">
              Poziom {overview.level}
            </h2>
            <p className="text-[13px] text-muted [font-variant-numeric:tabular-nums]">{XP.format(overview.xp)} XP</p>
          </div>
        </div>
        <div>
          <p className="mb-2 flex items-baseline justify-between gap-3 text-sm">
            <span className="text-muted">Do poziomu {overview.level + 1}</span>
            <span className="font-extrabold [font-variant-numeric:tabular-nums]">{XP.format(missingXp)} XP</span>
          </p>
          <ProgressBar value={percent} thick label={`Postęp do poziomu ${overview.level + 1}`} />
        </div>
        {next && (
          <ButtonLink href={`/courses/${next.courseId}`} size="lg" className="w-full">
            {/* Jak na Starcie (D-306): nieotwarty moduł - „Zacznij”, rozpoczęty - „Kontynuuj”. */}
            {next.started === false ? 'Zacznij' : 'Kontynuuj'} „{next.title}”
          </ButtonLink>
        )}
      </section>
    </Card>
  );
}
