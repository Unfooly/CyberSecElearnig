import { ArrowRight, Clock, Trophy } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import Pill from '@/components/ui/Pill';
import { contentAssetUrl } from '@/lib/content-assets';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import { plural } from '@/lib/plural';
import CourseCategoryIcon from './CourseCategoryIcon';
import CourseThumbnail from './CourseThumbnail';
import ProgressBar from './ProgressBar';

/** Sprawa, od której warto zacząć: najpierw zaległa, potem rozpoczęta, potem pierwsza nowa (kolejność z API). */
export function nextCourse(courses: CourseAssignmentSummary[]): CourseAssignmentSummary | undefined {
  const pending = courses.filter((course) => course.status !== 'COMPLETED');
  return pending.find((course) => course.status === 'OVERDUE') ?? pending.find((course) => course.status === 'IN_PROGRESS') ?? pending[0];
}

// Wygląd „fiolet” (D-260, makieta 02): karta z tokenów ciemnego motywu, wyróżniona liliowym obrysem i poświatą - jedyna świecąca karta
// strony pracownika (zasada poświaty D-257).
const CARD = 'overflow-hidden rounded-card border border-lilac/35 bg-surface text-ink shadow-glow-card';

// Strona główna pracownika jak gra (B-190 pkt b, D-222): jedna duża karta „Następna sprawa” z grafiką modułu i jednym przyciskiem - to
// pierwsza rzecz na ekranie, także na telefonie.
export default function NextCaseHero({ courses, contentBase }: { courses: CourseAssignmentSummary[]; contentBase: string }) {
  const done = courses.filter((course) => course.status === 'COMPLETED').length;

  if (courses.length === 0) {
    return (
      <section aria-labelledby="next-case-heading" className={`${CARD} p-6 sm:p-8`}>
        <h2 id="next-case-heading" className="text-[22px] font-extrabold tracking-[-0.01em]">
          Nie masz jeszcze przypisanych modułów
        </h2>
        <p className="mt-2 text-muted">Gdy administrator przypisze Ci szkolenie, pojawi się tutaj jako pierwszy moduł do ukończenia.</p>
      </section>
    );
  }

  const next = nextCourse(courses);
  if (!next) {
    return (
      <section aria-labelledby="next-case-heading" className={`${CARD} flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:p-8`}>
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-ink" aria-hidden="true">
          <Trophy size={28} strokeWidth={2} />
        </span>
        <div className="flex-1">
          <h2 id="next-case-heading" className="text-[22px] font-extrabold tracking-[-0.01em]">
            Wszystkie moduły ukończone
          </h2>
          <p className="mt-1 text-muted">Świetna robota! Nic więcej nie jest teraz wymagane.</p>
        </div>
        <ButtonLink href="/courses/achievements" size="lg">
          Zobacz osiągnięcia
        </ButtonLink>
      </section>
    );
  }

  const position = courses.indexOf(next) + 1;
  const started = next.status === 'IN_PROGRESS' || next.status === 'OVERDUE';
  const label = started ? 'Kontynuuj moduł' : 'Zacznij moduł';
  const hasThumbnail = contentAssetUrl(contentBase, next.thumbnail, 'image') !== null;

  return (
    <section aria-labelledby="next-case-heading" className={`${CARD} grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]`}>
      <div className="relative bg-raised">
        {hasThumbnail ? (
          <div className="h-full [&_img]:h-full [&_img]:rounded-none [&_img]:border-0">
            <CourseThumbnail contentBase={contentBase} thumbnail={next.thumbnail} title={next.title} loading="eager" />
          </div>
        ) : (
          <div className="flex aspect-video h-full items-center justify-center p-6 [&>div]:w-full" aria-hidden="true">
            <CourseCategoryIcon category={next.category} />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-4 p-6 sm:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-lilac">
            Następny moduł, {position} z {courses.length}
          </span>
          {next.status === 'OVERDUE' && <Pill tone="danger">Zaległa</Pill>}
          {next.status !== 'OVERDUE' && next.mandatory && <Pill tone="warn">Obowiązkowa</Pill>}
        </div>
        <h2 id="next-case-heading" className="text-[28px] font-extrabold leading-tight tracking-[-0.025em] [text-wrap:balance] sm:text-[40px]">
          {next.title}
        </h2>
        <p className="flex items-center gap-1.5 text-base text-muted">
          <Clock size={17} strokeWidth={2.2} aria-hidden="true" /> około {next.durationMinutes} min
        </p>
        {started && <ProgressBar currentBlockIndex={next.currentBlockIndex} totalBlocks={next.totalBlocks} label={`Postęp: ${next.title}`} thick />}
        <ButtonLink href={`/courses/${next.courseId}`} size="xl" className="mt-auto w-full sm:w-auto sm:self-start">
          {label} <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
        </ButtonLink>
        <p className="text-sm text-muted">
          Ukończone: {done} z {courses.length} {plural(courses.length, 'modułu', 'modułów', 'modułów')}
        </p>
      </div>
    </section>
  );
}
