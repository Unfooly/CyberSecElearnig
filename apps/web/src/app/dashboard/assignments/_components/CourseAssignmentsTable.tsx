'use client';

import { Fragment, type ReactNode } from 'react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Pill from '@/components/ui/Pill';
import ProgressBar from '@/components/ui/ProgressBar';
import { Table, Td, Th, Tr } from '@/components/ui/Table';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';
import { completionPercent, courseStatus, summarize } from './course-assignment-stats';

// Wygląd makiety 06 (D-262): kafelki z liczbami nad tabelą kursów (przypisania, ukończenie z paskiem, status, akcje). Dane - liczniki,
// które API już podaje przy kursie. „Najbliższy termin” z makiety pominięty: przegląd kursów nie podaje terminów (B-207).

/** Liczba kolumn tabeli (nagłówki niżej) - wiersz panelu osób ma `colSpan` na całą szerokość. */
export const COLUMN_COUNT = 5;

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-3 py-3 sm:px-5 sm:py-4">
      <p className="text-[13px] leading-tight text-muted sm:text-sm">{label}</p>
      <p className="mt-1 text-[22px] font-extrabold leading-tight tracking-[-0.02em] [font-variant-numeric:tabular-nums] sm:text-[28px]">{value}</p>
    </Card>
  );
}

export function AssignmentsSummaryTiles({ courses }: { courses: readonly CourseAssignmentOverview[] }) {
  const summary = summarize(courses);
  return (
    <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-4" data-testid="assignments-summary">
      <Tile label="Przypisania" value={String(summary.assigned)} />
      <Tile label="Po terminie" value={String(summary.overdue)} />
      <Tile label="Średnie ukończenie" value={summary.completionPercent === null ? '–' : `${summary.completionPercent}%`} />
    </div>
  );
}

export default function CourseAssignmentsTable({
  courses,
  expanded,
  onToggle,
  onAssign,
  renderPanel,
}: {
  courses: readonly CourseAssignmentOverview[];
  expanded: string | null;
  onToggle: (courseId: string) => void;
  onAssign: (course: CourseAssignmentOverview) => void;
  /** Osoby przy kursie - wiersz pod kursem na całą szerokość tabeli. */
  renderPanel: (course: CourseAssignmentOverview) => ReactNode;
}) {
  return (
    <Card className="overflow-hidden p-0">
      <Table>
        <thead>
          <tr>
            <Th>Kurs</Th>
            <Th className="hidden md:table-cell">Przypisania</Th>
            <Th className="hidden w-[220px] lg:table-cell">Ukończenie</Th>
            <Th className="hidden sm:table-cell">Status</Th>
            <Th className="text-right">Akcje</Th>
          </tr>
        </thead>
        <tbody>
          {courses.map((course) => {
            const open = expanded === course.courseId;
            const panelId = `osoby-${course.courseId}`;
            const percent = completionPercent(course);
            const status = courseStatus(course);
            return (
              <Fragment key={course.courseId}>
                <Tr data-testid="course-row">
                  <Td>
                    <div className="font-bold">{course.title}</div>
                    <div className="text-[13px] text-muted">
                      {course.durationMinutes} min
                      {/* Ukryte kolumny wracają pod tytułem na szerokościach, na których ich nie ma - żadna liczba nie znika. */}
                      <span className="md:hidden" data-testid="sub-assigned"> · przypisania: {course.assigned}</span>
                      {percent !== null && (
                        <span className="lg:hidden" data-testid="sub-completion"> · ukończenie: {percent}%</span>
                      )}
                      <span className="sm:hidden" data-testid="sub-status"> · {status.label}</span>
                    </div>
                  </Td>
                  <Td className="hidden md:table-cell [font-variant-numeric:tabular-nums]">{course.assigned}</Td>
                  <Td className="hidden lg:table-cell">
                    {percent === null ? (
                      <span className="text-muted">–</span>
                    ) : (
                      <div className="flex items-center gap-3">
                        <ProgressBar value={percent} label={`Ukończenie: ${course.title}`} />
                        <span className="w-11 shrink-0 text-right font-bold [font-variant-numeric:tabular-nums]">{percent}%</span>
                      </div>
                    )}
                  </Td>
                  <Td className="hidden sm:table-cell">
                    <Pill tone={status.tone}>{status.label}</Pill>
                  </Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="secondary" size="sm" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => onToggle(course.courseId)}>
                        {open ? 'Ukryj osoby' : 'Osoby'}
                      </Button>
                      <Button size="sm" onClick={() => onAssign(course)}>
                        Przypisz
                      </Button>
                    </div>
                  </Td>
                </Tr>
                {open && (
                  <tr>
                    <td id={panelId} colSpan={COLUMN_COUNT} className="border-b border-border p-0">
                      {renderPanel(course)}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </Table>
    </Card>
  );
}
