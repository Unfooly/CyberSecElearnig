'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Button from '@/components/ui/Button';
import Pill from '@/components/ui/Pill';
import ProgressBar from '@/components/ui/ProgressBar';
import { RowList, RowMenu, type RowColumn } from '@/components/ui/RowList';
import { TableFooter } from '@/components/ui/Table';
import { plural } from '@/lib/plural';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';
import { completionPercent } from './course-assignment-stats';

// Lista „Kursy” wg makiety „przypisania” (D-303): wspólny wzór listy (`RowList`) - Kurs (+ czas), Przypisania, Ukończenie (pasek + %),
// Po terminie (pigułka z liczbą), Osoby / Przypisz. Sumy w kartach nad ramką (`TrainingStats`, D-332). Dane - liczniki, które API już podaje przy kursie.

export default function CourseAssignmentsTable({
  courses,
  expanded,
  onToggle,
  onAssign,
  renderPanel,
  footer,
  empty,
  framed = true,
}: {
  courses: readonly CourseAssignmentOverview[];
  expanded: string | null;
  onToggle: (courseId: string) => void;
  onAssign: (course: CourseAssignmentOverview) => void;
  /** Osoby przy kursie - karta pod wierszem kursu na całą szerokość listy. */
  renderPanel: (course: CourseAssignmentOverview) => ReactNode;
  /** Stopka w ramce (licznik i stronicowanie strony); brak = sam licznik kursów. */
  footer?: ReactNode;
  /** Pusty wynik wyszukiwania/filtra zamiast tabeli. */
  empty?: ReactNode;
  /** `false` - lista w ramce strony, pod jej paskiem zakładek (D-332). */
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
              {/* Telefon: schowane kolumny pod tytułem - żadna liczba nie znika. */}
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
      key: 'assigned',
      header: 'Przypisania',
      hideOnPhone: true,
      className: 'md:w-[120px]',
      cellClassName: 'font-bold tabular-nums',
      cell: (course) => course.assigned,
    },
    {
      key: 'completion',
      header: 'Ukończenie',
      hideOnPhone: true,
      className: 'md:w-[25%]',
      cell: (course) => {
        const percent = completionPercent(course);
        if (percent === null) return <span className="text-muted">–</span>;
        return (
          <div className="flex items-center gap-3">
            <div className="w-full max-w-[120px]">
              <ProgressBar value={percent} label={`Ukończenie: ${course.title}`} />
            </div>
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
      cell: (course) => (course.overdue > 0 ? <Pill tone="danger">{course.overdue}</Pill> : <span className="tabular-nums text-muted">0</span>),
    },
  ];

  return (
    <RowList
      label="Kursy i ich przypisania"
      columns={columns}
      rows={courses}
      rowKey={(course) => course.courseId}
      rowTestId="course-row"
      footer={footer ?? <TableFooter summary={`${courses.length} ${plural(courses.length, 'kurs', 'kursy', 'kursów')}`} />}
      empty={empty}
      framed={framed}
      actionsClassName="w-[52px] md:w-[196px]"
      actions={(course) => {
        const open = expanded === course.courseId;
        const panelId = `osoby-kursu-${course.courseId}`;
        return (
          <>
            <div className="hidden justify-end gap-2 md:flex">
              {/* Makieta Szkolenia (D-332): obie akcje wiersza w tym samym neutralnym obrysie. */}
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                aria-label={`${open ? 'Ukryj osoby' : 'Osoby'}: ${course.title}`}
                onClick={() => onToggle(course.courseId)}
              >
                {open ? 'Ukryj osoby' : 'Osoby'}
              </Button>
              {/* D-314: akcje wiersza neutralne - pełny fiolet tylko w głównym CTA strony. */}
              <Button variant="secondary" size="sm" aria-label={`Przypisz: ${course.title}`} onClick={() => onAssign(course)}>
                Przypisz
              </Button>
            </div>
            {/* Telefon: dwa przyciski nie mieszczą się obok tytułu - te same akcje pod „•••”. */}
            <div className="md:hidden">
              <RowMenu
                label={course.title}
                items={[
                  {
                    label: open ? 'Ukryj osoby' : 'Osoby',
                    onSelect: () => {
                      // Pozycja menu nie ma aria-expanded - po otwarciu fokus na panel, żeby czytnik ekranu go ogłosił.
                      if (!open) focusOnOpen.current = course.courseId;
                      onToggle(course.courseId);
                    },
                  },
                  { label: 'Przypisz', onSelect: () => onAssign(course) },
                ]}
              />
            </div>
          </>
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
