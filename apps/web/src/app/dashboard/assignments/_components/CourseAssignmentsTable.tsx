'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Bell, Plus, Users } from '@/components/icons';
import Button, { FOCUS_RING } from '@/components/ui/Button';
import Pill from '@/components/ui/Pill';
import ProgressBar from '@/components/ui/ProgressBar';
import { RowList, RowMenu, type RowColumn, type RowSelection } from '@/components/ui/RowList';
import { TableFooter } from '@/components/ui/Table';
import { categoryLabel } from '@/lib/course-categories';
import { plural } from '@/lib/plural';
import type { CourseAssignmentOverview, LearningPath } from '@/lib/assignment-types';
import { completionPercent } from './course-assignment-stats';

// Lista „Kursy” wg makiety „new desig” Szkolenia (D-352): zaznaczanie, Kurs (+ czas), Ścieżka / Kategoria, Przypisania (link do osób),
// Ukończenie (pasek + %), Po terminie (pigułka i „Przypomnij”), Postęp osób / Przypisz / „•••”. Dane - liczniki, które API już podaje.

/** „Ścieżka: Podstawowa · Phishing”, przy kilku „Ścieżki: A, B · …”, bez ścieżki „Bez ścieżki · …”. `paths` null = jeszcze nie wczytano. */
export function pathAndCategory(course: CourseAssignmentOverview, paths: readonly LearningPath[] | null): string {
  const category = categoryLabel(course.category);
  if (paths === null) return category;
  const names = paths.filter((path) => path.courses.some((item) => item.courseId === course.courseId)).map((path) => path.name);
  if (names.length === 0) return `Bez ścieżki · ${category}`;
  return `${names.length === 1 ? 'Ścieżka' : 'Ścieżki'}: ${names.join(', ')} · ${category}`;
}

export default function CourseAssignmentsTable({
  courses,
  paths,
  expanded,
  onToggle,
  onAssign,
  onRemind,
  onNewPath,
  renderPanel,
  selection,
  footer,
  empty,
  framed = true,
}: {
  courses: readonly CourseAssignmentOverview[];
  paths: readonly LearningPath[] | null;
  expanded: string | null;
  onToggle: (courseId: string) => void;
  onAssign: (course: CourseAssignmentOverview) => void;
  /** Przypomnienie osobom po terminie z tym kursem. */
  onRemind: (course: CourseAssignmentOverview) => void;
  /** Nowa ścieżka zaczynająca się od tego kursu. */
  onNewPath: (course: CourseAssignmentOverview) => void;
  /** Osoby przy kursie - karta pod wierszem kursu na całą szerokość listy. */
  renderPanel: (course: CourseAssignmentOverview) => ReactNode;
  selection?: RowSelection<CourseAssignmentOverview>;
  /** Stopka w ramce (licznik i stronicowanie strony); brak = sam licznik kursów. */
  footer?: ReactNode;
  /** Pusty wynik wyszukiwania/filtra zamiast tabeli. */
  empty?: ReactNode;
  /** `false` - lista w ramce strony, pod jej paskiem z szukaniem. */
  framed?: boolean;
}) {
  const focusOnOpen = useRef<string | null>(null);
  useEffect(() => {
    if (!expanded || focusOnOpen.current !== expanded) return;
    focusOnOpen.current = null;
    document.getElementById(`osoby-kursu-${expanded}`)?.focus();
  }, [expanded]);

  const columns: RowColumn<CourseAssignmentOverview>[] = [
    {
      key: 'course',
      header: 'Kurs',
      cell: (course) => {
        const percent = completionPercent(course);
        return (
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink" title={course.title}>
              {course.title}
            </p>
            {/* Bez truncate: na telefonie podpis niesie liczby ze schowanych kolumn - zawija się, żadna nie znika. */}
            <p className="mt-0.5 text-[13px] text-muted md:truncate">
              {course.durationMinutes} min
              <span className="[@media(min-width:1680px)]:hidden" data-testid="sub-path">
                {' '}
                · {pathAndCategory(course, paths)}
              </span>
              <span className="md:hidden" data-testid="sub-assigned">
                {' '}
                · przypisania: {course.assigned}
              </span>
              {percent !== null && (
                <span className="md:hidden" data-testid="sub-completion">
                  {' '}
                  · ukończenie: {percent}%
                </span>
              )}
              {course.overdue > 0 && (
                <span className="font-semibold text-danger-ink md:hidden" data-testid="sub-overdue">
                  {' '}
                  · po terminie: {course.overdue}
                </span>
              )}
            </p>
          </div>
        );
      },
    },
    {
      key: 'path',
      header: 'Ścieżka / Kategoria',
      extraWideOnly: true,
      className: 'w-[26%]',
      cell: (course) => {
        const text = pathAndCategory(course, paths);
        return (
          <p className="truncate" title={text}>
            {text}
          </p>
        );
      },
    },
    {
      key: 'assigned',
      header: 'Przypisania',
      hideOnPhone: true,
      className: 'md:w-[120px]',
      cellClassName: 'tabular-nums',
      cell: (course) => {
        const people = `${course.assigned} ${plural(course.assigned, 'osoba', 'osoby', 'osób')}`;
        if (course.assigned === 0) return <span className="text-muted">{people}</span>;
        const open = expanded === course.courseId;
        return (
          <button
            type="button"
            aria-label={`${people}: ${course.title}`}
            aria-expanded={open}
            aria-controls={open ? `osoby-kursu-${course.courseId}` : undefined}
            onClick={() => onToggle(course.courseId)}
            className={`min-h-6 rounded text-accent-ink underline underline-offset-4 hover:no-underline ${FOCUS_RING}`}
          >
            {people}
          </button>
        );
      },
    },
    {
      key: 'completion',
      header: 'Ukończenie',
      hideOnPhone: true,
      className: 'md:w-[170px] 2xl:w-[230px]',
      cell: (course) => {
        const percent = completionPercent(course);
        if (percent === null) return <span className="text-muted">–</span>;
        return (
          <div className="flex items-center gap-3">
            <ProgressBar value={percent} tone="success" thick label={`Ukończenie: ${course.title}`} />
            <span className="w-11 shrink-0 tabular-nums">{percent}%</span>
          </div>
        );
      },
    },
    {
      key: 'overdue',
      header: 'Po terminie',
      hideOnPhone: true,
      className: 'md:w-[130px]',
      // Kolor stanu (D-299): po terminie - czerwień z liczbą; zero - cyfra wyszarzona (bez alarmu).
      cell: (course) =>
        course.overdue > 0 ? (
          <div className="flex flex-col items-start gap-1 py-2">
            <Pill tone="danger">{course.overdue}</Pill>
            <button
              type="button"
              aria-label={`Przypomnij: ${course.title}`}
              onClick={() => onRemind(course)}
              className={`inline-flex min-h-6 items-center gap-1.5 rounded text-[13px] [@media(pointer:coarse)]:min-h-11 font-medium text-warning-ink hover:underline ${FOCUS_RING}`}
            >
              <Bell size={14} aria-hidden="true" />
              Przypomnij
            </button>
          </div>
        ) : (
          <span className="tabular-nums text-muted">0</span>
        ),
    },
  ];

  return (
    <RowList
      label="Kursy i ich przypisania"
      columns={columns}
      rows={courses}
      rowKey={(course) => course.courseId}
      rowTestId="course-row"
      selection={selection}
      footer={footer ?? <TableFooter summary={`${courses.length} ${plural(courses.length, 'kurs', 'kursy', 'kursów')}`} />}
      empty={empty}
      framed={framed}
      // Poniżej xl przyciski nie mieszczą się obok tytułu - te same akcje są pod „•••”.
      actionsClassName="w-[52px] sm:w-[60px] xl:w-[270px] [@media(min-width:1360px)]:w-[320px]"
      actionsHeaderClassName="sr-only xl:not-sr-only xl:block xl:pr-3 xl:text-right xl:text-[13px] xl:font-medium xl:text-muted"
      actions={(course) => {
        const open = expanded === course.courseId;
        return (
          <div className="flex items-center justify-end gap-2">
            <div className="hidden gap-2 xl:flex">
              <Button
                variant="secondary"
                size="sm"
                icon={<Users size={14} aria-hidden="true" className="hidden [@media(min-width:1360px)]:block" />}
                aria-expanded={open}
                aria-controls={open ? `osoby-kursu-${course.courseId}` : undefined}
                aria-label={`${open ? 'Ukryj osoby' : 'Postęp osób'}: ${course.title}`}
                onClick={() => onToggle(course.courseId)}
              >
                {open ? 'Ukryj osoby' : 'Postęp osób'}
              </Button>
              {/* D-314: akcje wiersza neutralne - pełny fiolet tylko w głównym CTA strony. */}
              <Button
                variant="secondary"
                size="sm"
                icon={<Plus size={14} aria-hidden="true" className="hidden [@media(min-width:1360px)]:block" />}
                aria-label={`Przypisz: ${course.title}`}
                onClick={() => onAssign(course)}
              >
                Przypisz
              </Button>
            </div>
            <RowMenu
              label={course.title}
              items={[
                {
                  label: open ? 'Ukryj osoby' : 'Postęp osób',
                  onSelect: () => {
                    // Pozycja menu nie ma aria-expanded - po otwarciu fokus na panel, żeby czytnik ekranu go ogłosił.
                    if (!open) focusOnOpen.current = course.courseId;
                    onToggle(course.courseId);
                  },
                },
                { label: 'Przypisz', onSelect: () => onAssign(course) },
                ...(course.overdue > 0 ? [{ label: 'Przypomnij osobom po terminie', onSelect: () => onRemind(course) }] : []),
                { label: 'Utwórz ścieżkę z tym kursem', onSelect: () => onNewPath(course) },
              ]}
            />
          </div>
        );
      }}
      below={(course) =>
        expanded === course.courseId ? (
          <div
            id={`osoby-kursu-${course.courseId}`}
            role="region"
            aria-label={`Osoby: ${course.title}`}
            tabIndex={-1}
            className="-mx-4 -my-3 focus:outline-none sm:-mx-[22px]"
          >
            {renderPanel(course)}
          </div>
        ) : null
      }
    />
  );
}
