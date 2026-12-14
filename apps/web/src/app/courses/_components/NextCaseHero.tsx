import { Trophy } from '@/components/icons';
import { ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import UiProgressBar from '@/components/ui/ProgressBar';
import { contentAssetUrl } from '@/lib/content-assets';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { plural } from '@/lib/plural';
import CourseCategoryIcon from './CourseCategoryIcon';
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

/** Zaległy, ale nigdy nieotwarty moduł to wciąż „Zacznij”, nie „Kontynuuj” (karta w siatce pokazuje wtedy pasek 0%, D-317). */
export function isStarted(course: Pick<CourseAssignmentSummary, 'status' | 'currentBlockIndex'>): boolean {
  return course.status === 'IN_PROGRESS' || (course.status === 'OVERDUE' && course.currentBlockIndex > 0);
}

// Karta następnego modułu wg makiety `start` (redesign saas, D-306): okładka po lewej, tytuł, czas, pasek z „X z Y bloków” i jeden
// przycisk. Bez „Następny moduł, 4 z 5”, „Ukończone: 4 z 5 modułów” i „około” - liczba ukończonych jest w karcie poziomu obok.
// Wszystko ukończone - gratulacja bez przycisku (osiągnięcia są w menu i w karcie poziomu).
export default function NextCaseHero({ courses, contentBase }: { courses: CourseAssignmentSummary[]; contentBase: string }) {
  if (courses.length === 0) {
    return (
      <Card className="flex items-center p-6 sm:p-8">
        <section aria-labelledby="next-case-heading">
          <h2 id="next-case-heading" className="text-[22px] font-extrabold tracking-[-0.01em]">
            Nie masz jeszcze przypisanych modułów
          </h2>
          <p className="mt-2 text-muted">Gdy administrator przypisze Ci szkolenie, pojawi się tutaj jako pierwszy moduł do ukończenia.</p>
        </section>
      </Card>
    );
  }

  const next = nextCourse(courses);
  if (!next) {
    return (
      <Card className="flex items-center p-6 sm:p-8">
        <section aria-labelledby="next-case-heading" className="flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-success-soft text-success-ink" aria-hidden="true">
            <Trophy size={28} strokeWidth={2} />
          </span>
          <div>
            <h2 id="next-case-heading" className="text-[22px] font-extrabold tracking-[-0.01em]">
              Wszystkie moduły ukończone
            </h2>
            <p className="mt-1 text-muted">Gratulacje! Nic więcej nie jest teraz wymagane.</p>
          </div>
        </section>
      </Card>
    );
  }

  const started = isStarted(next);
  const hasThumbnail = contentAssetUrl(contentBase, next.thumbnail, 'image') !== null;
  const { done, percent } = blocksProgress(next);

  return (
    <Card className="overflow-hidden">
      <section aria-labelledby="next-case-heading" className="grid sm:grid-cols-[minmax(0,330px)_minmax(0,1fr)]">
        <div className="relative bg-raised">
          {hasThumbnail ? (
            <div className="h-full [&_img]:h-full [&_img]:rounded-none [&_img]:border-0 [&_img]:object-cover">
              <CourseThumbnail contentBase={contentBase} thumbnail={next.thumbnail} title={next.title} loading="eager" />
            </div>
          ) : (
            <div className="flex aspect-video h-full items-center justify-center p-6 [&>div]:w-full" aria-hidden="true">
              <CourseCategoryIcon category={next.category} />
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-col p-6 sm:px-[34px] sm:py-8">
          <h2 id="next-case-heading" className="text-[28px] font-extrabold leading-tight tracking-[-0.02em] [text-wrap:balance] sm:text-[34px]">
            {next.title}
          </h2>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[15px] text-muted">
            {next.durationMinutes} min
            {next.status === 'OVERDUE' && <Pill tone="warn">Zaległy</Pill>}
          </p>
          {next.totalBlocks > 0 && (
            <div className="mt-6">
              <UiProgressBar value={percent} label={`Postęp: ${next.title}`} thick />
              <p className="mt-2 text-[13px] text-muted [font-variant-numeric:tabular-nums]">{blocksText(done, next.totalBlocks)}</p>
            </div>
          )}
          <ButtonLink href={`/courses/${next.courseId}`} size="lg" className="mt-6 w-full sm:w-auto sm:self-start">
            {started ? 'Kontynuuj moduł' : 'Zacznij moduł'}
          </ButtonLink>
        </div>
      </section>
    </Card>
  );
}
