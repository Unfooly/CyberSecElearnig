import { ArrowRight, Sparkles, Trophy } from '@/components/icons';
import { ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import { contentAssetUrl } from '@/lib/content-assets';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { plural } from '@/lib/plural';
import { categoryIcon } from './CourseCategoryIcon';
import CourseThumbnail from './CourseThumbnail';

/** Moduł, od którego warto zacząć: najpierw zaległy, potem rozpoczęty, potem pierwszy nowy (kolejność z API). */
export function nextCourse(courses: CourseAssignmentSummary[]): CourseAssignmentSummary | undefined {
  const pending = courses.filter((course) => course.status !== 'COMPLETED');
  return pending.find((course) => course.status === 'OVERDUE') ?? pending.find((course) => course.status === 'IN_PROGRESS') ?? pending[0];
}

const blocksText = (done: number, total: number) => `${done} z ${total} ${plural(total, 'bloku', 'bloków', 'bloków')}`;

/** Ukończone bloki (obcięte do liczby bloków) i procent; wspólne dla karty następnego modułu i karty na liście. */
export function blocksProgress(course: Pick<CourseAssignmentSummary, 'currentBlockIndex' | 'totalBlocks'>): { done: number; percent: number } {
  const done = Math.min(course.currentBlockIndex, course.totalBlocks);
  return { done, percent: course.totalBlocks > 0 ? Math.round((done / course.totalBlocks) * 100) : 0 };
}

/** Zaległy, ale nigdy nieotwarty moduł to wciąż „Rozpocznij”, nie „Kontynuuj” (karta w siatce pokazuje wtedy pasek 0%, D-317). */
export function isStarted(course: Pick<CourseAssignmentSummary, 'status' | 'currentBlockIndex'>): boolean {
  return course.status === 'IN_PROGRESS' || (course.status === 'OVERDUE' && course.currentBlockIndex > 0);
}

// Karta „Aktualna misja” (D-306; wygląd wg drugiej makiety „Moduły”, D-340): matowo-ciemna (stałe kolory - jasny tekst ma ten sam kontrast
// w obu motywach), pigułka „Aktualna misja · +X XP” (XP z API, bez danych - bez XP), tytuł, opis modułu z API (brak - bez linii), pasek
// z gradientem, „N min · Y z Z bloków” i procent po prawej, jedyny pełny fioletowy przycisk na stronie; okładka po prawej wtopiona
// gradientem (na telefonie nad tekstem). Wszystko ukończone - gratulacja bez przycisku.
export default function NextCaseHero({ courses, contentBase }: { courses: CourseAssignmentSummary[]; contentBase: string }) {
  if (courses.length === 0) {
    return (
      <Card className="flex h-full items-center p-6 sm:p-8">
        <section aria-labelledby="next-case-heading">
          <h2 id="next-case-heading" className="text-2xl font-bold tracking-[-0.01em]">
            Nie masz jeszcze przypisanych modułów
          </h2>
          <p className="mt-2 text-sm text-muted">Gdy administrator przypisze Ci szkolenie, pojawi się tutaj jako pierwszy moduł do ukończenia.</p>
        </section>
      </Card>
    );
  }

  const next = nextCourse(courses);
  if (!next) {
    return (
      <Card className="flex h-full items-center p-6 sm:p-8">
        <section aria-labelledby="next-case-heading" className="flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-success-soft text-success-ink" aria-hidden="true">
            <Trophy size={28} strokeWidth={2} />
          </span>
          <div>
            <h2 id="next-case-heading" className="text-2xl font-bold tracking-[-0.01em]">
              Wszystkie moduły ukończone
            </h2>
            <p className="mt-1 text-sm text-muted">Gratulacje! Nic więcej nie jest teraz wymagane.</p>
          </div>
        </section>
      </Card>
    );
  }

  const started = isStarted(next);
  const hasThumbnail = contentAssetUrl(contentBase, next.thumbnail, 'image') !== null;
  const { done, percent } = blocksProgress(next);
  const Icon = categoryIcon(next.category);
  const description = next.subtitle?.trim() || null;
  const xp = typeof next.completionXp === 'number' && next.completionXp > 0 ? next.completionXp : null;

  return (
    <section
      aria-labelledby="next-case-heading"
      className="grid min-h-[250px] grid-cols-1 overflow-hidden rounded-2xl border border-zinc-800 bg-[#0F1219] shadow-md md:grid-cols-12"
    >
      <div className="flex min-w-0 flex-col justify-between p-6 sm:p-7 md:col-span-7">
        <div>
          <p className="flex flex-wrap items-center gap-2">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-purple-400/30 bg-purple-500/15 px-2.5 py-1 text-xs font-medium uppercase tracking-wider text-purple-200 [font-variant-numeric:tabular-nums]">
              <Sparkles size={12} aria-hidden="true" />
              Aktualna misja{xp !== null ? ` · +${xp} XP` : ''}
            </span>
            {next.status === 'OVERDUE' && (
              <span className="w-fit rounded-full border border-amber-400/30 bg-amber-500/20 px-2.5 py-1 text-xs font-medium uppercase tracking-wider text-amber-200">
                Zaległy
              </span>
            )}
          </p>
          <h2 id="next-case-heading" className="mt-3 text-2xl font-bold leading-tight text-white [text-wrap:balance]">
            {next.title}
          </h2>
          {description && <p className="mt-2 max-w-md text-sm text-zinc-300">{description}</p>}
        </div>
        <div className="mt-6">
          {next.totalBlocks > 0 ? (
            <>
              <p className="text-sm text-zinc-400 [font-variant-numeric:tabular-nums]">
                {next.durationMinutes} min · {blocksText(done, next.totalBlocks)}
              </p>
              <div className="mt-2 flex items-center gap-3">
                <div
                  role="progressbar"
                  aria-label={`Postęp: ${next.title}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800"
                >
                  <div className="h-full rounded-full bg-gradient-to-r from-purple-500 to-indigo-400" style={{ width: `${percent}%` }} />
                </div>
                <span className="text-sm font-semibold text-white [font-variant-numeric:tabular-nums]">{percent}%</span>
              </div>
            </>
          ) : (
            <p className="text-sm text-zinc-400 [font-variant-numeric:tabular-nums]">{next.durationMinutes} min</p>
          )}
          <ButtonLink href={`/courses/${next.courseId}`} className="mt-5 w-full sm:w-fit">
            {started ? 'Kontynuuj naukę' : 'Rozpocznij naukę'}
            <ArrowRight size={16} aria-hidden="true" />
          </ButtonLink>
        </div>
      </div>
      <div className="relative order-first min-h-[180px] md:order-none md:col-span-5" aria-hidden="true">
        {hasThumbnail ? (
          <CourseThumbnail
            contentBase={contentBase}
            thumbnail={next.thumbnail}
            title={next.title}
            loading="eager"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-[#1E1B3A] to-[#0F1219]">
            <Icon size={96} strokeWidth={1.2} className="text-white/15" />
          </span>
        )}
        {/* Wtopienie okładki w tło karty: od lewej od md, od dołu na telefonie (okładka nad tekstem). */}
        <span className="absolute inset-0 bg-gradient-to-t from-[#0F1219] via-[#0F1219]/30 to-transparent md:bg-gradient-to-r" />
      </div>
    </section>
  );
}
