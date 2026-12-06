import { ButtonLink } from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { LOCAL_CONTENT_BASE, contentAssetUrl } from '@/lib/content-assets';
import CourseCategoryIcon, { type CourseIconTone } from './CourseCategoryIcon';
import CourseThumbnail from './CourseThumbnail';
import ProgressBar, { blocksCaption } from './ProgressBar';
import StatusBadge from './StatusBadge';

function actionLabel(status: CourseAssignmentSummary['status']): string {
  switch (status) {
    case 'NOT_STARTED':
      return 'Start';
    case 'IN_PROGRESS':
    case 'OVERDUE':
      return 'Kontynuuj';
    case 'COMPLETED':
      // Nie "Powtórz" - apps/api nie pozwala zapisywać postępu po COMPLETED
      // (świadoma poprawka z poprzedniego zadania), więc kliknięcie i tak
      // pokaże tylko podsumowanie, nigdy nowej próby.
      return 'Zobacz podsumowanie';
  }
}

function toneFor(status: CourseAssignmentSummary['status']): CourseIconTone {
  if (status === 'COMPLETED') return 'ok';
  if (status === 'OVERDUE') return 'warn';
  return 'acc';
}

export default function CourseCard({ course, contentBase = LOCAL_CONTENT_BASE }: { course: CourseAssignmentSummary; contentBase?: string }) {
  const showProgress = course.status === 'IN_PROGRESS' || course.status === 'OVERDUE';

  return (
    <Card className="flex h-full flex-col gap-3.5 p-4 sm:p-5">
      {/* Miniatura modułu (D-084) zamiast ikony kategorii; kurs bez miniatury - dotychczasowy wygląd. */}
      {contentAssetUrl(contentBase, course.thumbnail, 'image') ? (
        <CourseThumbnail contentBase={contentBase} thumbnail={course.thumbnail} title={course.title} />
      ) : (
        <CourseCategoryIcon category={course.category} tone={toneFor(course.status)} />
      )}

      <h3 className="mt-1 line-clamp-2 px-1 text-lg font-bold leading-snug tracking-[-0.01em] sm:text-xl">{course.title}</h3>

      {/* Wygląd „fiolet” (D-260, makieta 02): czas, status i „Obowiązkowy” po lewej; wynik albo postęp w blokach przy prawej krawędzi. */}
      <div className="flex flex-wrap items-center gap-2.5 px-1 text-sm text-muted">
        <span>{course.durationMinutes} min</span>
        <StatusBadge status={course.status} />
        {course.mandatory && <Pill tone="warn">Obowiązkowy</Pill>}
        {showProgress && course.totalBlocks > 0 && (
          <span className="ml-auto [font-variant-numeric:tabular-nums]">{blocksCaption(course.currentBlockIndex, course.totalBlocks)}</span>
        )}
        {course.status === 'COMPLETED' && course.score !== null && <span className="ml-auto">Wynik: {course.score}%</span>}
      </div>

      {showProgress && course.totalBlocks > 0 && (
        <div className="px-1">
          <ProgressBar currentBlockIndex={course.currentBlockIndex} totalBlocks={course.totalBlocks} label={`Postęp: ${course.title}`} caption={false} thick />
        </div>
      )}

      <ButtonLink
        href={`/courses/${course.courseId}`}
        variant={course.status === 'COMPLETED' ? 'secondary' : 'primary'}
        size="lg"
        className="mt-auto w-full"
        // Kilka kart ma ten sam napis „Start” / „Kontynuuj” - nazwa z tytułem odróżnia je czytnikowi ekranu (B-190).
        aria-label={`${actionLabel(course.status)}: ${course.title}`}
      >
        {actionLabel(course.status)}
      </ButtonLink>
    </Card>
  );
}
