import { ButtonLink, type ButtonVariant } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ProgressBar from '@/components/ui/ProgressBar';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { categoryIcon } from './CourseCategoryIcon';
import { blocksProgress, isStarted } from './NextCaseHero';
import StatusBadge from './StatusBadge';

function actionLabel(course: CourseAssignmentSummary): string {
  // Nie "Powtórz" - API nie zapisuje postępu po COMPLETED, więc kliknięcie pokazuje tylko podsumowanie, nigdy nowej próby.
  if (course.status === 'COMPLETED') return 'Zobacz podsumowanie';
  return isStarted(course) ? 'Kontynuuj moduł' : 'Zacznij moduł';
}

/** Postęp modułu w procentach: ukończony 100, rozpoczęty - udział przerobionych bloków, nowy (także zaległy nieotwarty) 0. */
function progressPercent(course: CourseAssignmentSummary): number {
  if (course.status === 'COMPLETED') return 100;
  return isStarted(course) ? blocksProgress(course).percent : 0;
}

// Pełny fiolet zostaje wyłącznie na karcie „Aktualnie realizujesz” nad siatką (jedno główne CTA na ekran, D-314/D-317): karty w siatce
// mają przycisk neutralny, ukończone - stonowany.
function actionVariant(course: CourseAssignmentSummary): ButtonVariant {
  return course.status === 'COMPLETED' ? 'subtle' : 'outline';
}

// Kompaktowa karta modułu (D-317): bez okładki (ilustracja tylko na karcie „Aktualnie realizujesz”) - mała ikona tematu, tytuł, czas
// i status, cienki pasek postępu z procentem i jeden przycisk na dole. Ikona rozpoczętego modułu w delikatnym akcencie, pozostałe neutralne.
// Wynik ukończonego modułu w wierszu z czasem i statusem. Bez pigułki „Obowiązkowy” - obowiązkowe pokazuje filtr nad listą.
export default function CourseCard({ course }: { course: CourseAssignmentSummary }) {
  const Icon = categoryIcon(course.category);
  const started = isStarted(course);
  const completed = course.status === 'COMPLETED';
  const percent = progressPercent(course);

  return (
    <Card className="flex h-full flex-col gap-4 p-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          data-course-icon={started ? 'active' : 'neutral'}
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg border ${
            started ? 'border-accent/25 bg-accent-soft text-accent-ink' : 'border-border bg-raised text-ink-2'
          }`}
        >
          <Icon size={20} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-base font-semibold leading-snug text-ink">{course.title}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
            <span>{course.durationMinutes} min</span>
            <span aria-hidden="true">·</span>
            <StatusBadge status={course.status} />
            {completed && course.score !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="[font-variant-numeric:tabular-nums]">wynik {course.score}%</span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* Pasek i przycisk przyklejone do dołu karty (`mt-auto`) - w rzędzie siatki paski stoją w jednej linii, także gdy sąsiednia karta
          ma tytuł w dwóch liniach. Procent widoczny tylko dla oka: pasek ma nazwę i wartość dla czytnika (bez podwójnego odczytu). */}
      <div className="mt-auto flex items-center gap-3 pt-1">
        <div className="flex-1">
          <ProgressBar value={percent} tone={completed ? 'success' : 'accent'} label={`Postęp modułu ${course.title}`} />
        </div>
        <span aria-hidden="true" data-course-percent className="w-10 shrink-0 text-right text-[13px] font-semibold text-ink [font-variant-numeric:tabular-nums]">
          {percent}%
        </span>
      </div>

      <ButtonLink
        href={`/courses/${course.courseId}`}
        variant={actionVariant(course)}
        className="w-full"
        // Kilka kart ma ten sam napis - nazwa z tytułem odróżnia je czytnikowi ekranu (B-190).
        aria-label={`${actionLabel(course)}: ${course.title}`}
      >
        {actionLabel(course)}
      </ButtonLink>
    </Card>
  );
}
