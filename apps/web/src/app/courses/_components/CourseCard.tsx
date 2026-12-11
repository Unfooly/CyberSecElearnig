import { ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { LOCAL_CONTENT_BASE, contentAssetUrl } from '@/lib/content-assets';
import CourseCategoryIcon, { type CourseIconTone } from './CourseCategoryIcon';
import CourseThumbnail from './CourseThumbnail';
import StatusBadge from './StatusBadge';

function actionLabel(status: CourseAssignmentSummary['status']): string {
  switch (status) {
    case 'NOT_STARTED':
      return 'Zacznij moduł';
    case 'IN_PROGRESS':
    case 'OVERDUE':
      return 'Kontynuuj moduł';
    case 'COMPLETED':
      // Nie "Powtórz" - API nie zapisuje postępu po COMPLETED, więc kliknięcie pokazuje tylko podsumowanie, nigdy nowej próby.
      return 'Zobacz podsumowanie';
  }
}

function toneFor(status: CourseAssignmentSummary['status']): CourseIconTone {
  if (status === 'COMPLETED') return 'ok';
  if (status === 'OVERDUE') return 'warn';
  return 'acc';
}

/** Liczba przy prawej krawędzi: ukończony - wynik (%), rozpoczęty - postęp w procentach bloków; nowy - nic. */
function sideValue(course: CourseAssignmentSummary): { text: string; spoken: string } | null {
  if (course.status === 'COMPLETED') return course.score === null ? null : { text: `${course.score}%`, spoken: 'wynik' };
  if ((course.status === 'IN_PROGRESS' || course.status === 'OVERDUE') && course.totalBlocks > 0) {
    const percent = Math.round((Math.min(course.currentBlockIndex, course.totalBlocks) / course.totalBlocks) * 100);
    return { text: `${percent}%`, spoken: 'ukończone' };
  }
  return null;
}

// Karta modułu wg makiety `start` (redesign saas, D-306): okładka na całą szerokość karty, tytuł, czas, status, wynik (albo postęp) i jeden
// przycisk. Bez pigułki „Obowiązkowy” - obowiązkowe pokazuje filtr nad listą. Kurs bez okładki - ikona kategorii (D-084).
export default function CourseCard({ course, contentBase = LOCAL_CONTENT_BASE }: { course: CourseAssignmentSummary; contentBase?: string }) {
  const value = sideValue(course);

  return (
    <Card className="flex h-full flex-col overflow-hidden">
      {contentAssetUrl(contentBase, course.thumbnail, 'image') ? (
        <div className="h-[150px] overflow-hidden bg-raised [&_img]:aspect-auto [&_img]:h-full [&_img]:rounded-none [&_img]:border-0">
          <CourseThumbnail contentBase={contentBase} thumbnail={course.thumbnail} title={course.title} />
        </div>
      ) : (
        <div className="[&>div]:h-[150px] [&>div]:rounded-none">
          <CourseCategoryIcon category={course.category} tone={toneFor(course.status)} />
        </div>
      )}

      <div className="flex flex-1 flex-col gap-3 p-5">
        <h3 className="line-clamp-2 text-lg font-bold leading-snug tracking-[-0.01em]">{course.title}</h3>
        <div className="flex flex-wrap items-center gap-2.5 text-sm text-muted">
          <span>{course.durationMinutes} min</span>
          <StatusBadge status={course.status} />
          {value && (
            <span className="ml-auto font-extrabold text-ink [font-variant-numeric:tabular-nums]">
              {value.text}
              <span className="sr-only"> {value.spoken}</span>
            </span>
          )}
        </div>
        <ButtonLink
          href={`/courses/${course.courseId}`}
          variant={course.status === 'COMPLETED' ? 'soft' : 'primary'}
          className="mt-auto w-full"
          // Kilka kart ma ten sam napis - nazwa z tytułem odróżnia je czytnikowi ekranu (B-190).
          aria-label={`${actionLabel(course.status)}: ${course.title}`}
        >
          {actionLabel(course.status)}
        </ButtonLink>
      </div>
    </Card>
  );
}
