import type { PillTone } from '@/components/ui/Pill';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';

// Wyliczenia do wyglądu makiety 06 (D-262) z danych, które API już podaje (liczniki przy kursie) - bez nowych zapytań.

/** Procent ukończenia kursu w organizacji (0-100) albo null, gdy kurs nie ma przypisań. */
export function completionPercent(course: Pick<CourseAssignmentOverview, 'assigned' | 'completed'>): number | null {
  if (course.assigned <= 0) return null;
  return Math.min(100, Math.round((course.completed / course.assigned) * 100));
}

export interface CourseStatus {
  label: string;
  tone: PillTone;
}

/** Status kursu w organizacji: nieprzypisany, po terminie (z liczbą osób), ukończony przez wszystkich albo w toku. */
export function courseStatus(course: Pick<CourseAssignmentOverview, 'assigned' | 'completed' | 'overdue'>): CourseStatus {
  if (course.assigned <= 0) return { label: 'Nieprzypisany', tone: 'off' };
  if (course.overdue > 0) return { label: `Po terminie: ${course.overdue}`, tone: 'danger' };
  if (course.completed >= course.assigned) return { label: 'Ukończony', tone: 'ok' };
  return { label: 'W toku', tone: 'warn' };
}

export interface AssignmentsSummary {
  assigned: number;
  overdue: number;
  /** Ukończone / przypisane we wszystkich kursach (0-100) albo null bez przypisań. */
  completionPercent: number | null;
}

export function summarize(courses: readonly CourseAssignmentOverview[]): AssignmentsSummary {
  const assigned = courses.reduce((sum, course) => sum + course.assigned, 0);
  const completed = courses.reduce((sum, course) => sum + course.completed, 0);
  const overdue = courses.reduce((sum, course) => sum + course.overdue, 0);
  return { assigned, overdue, completionPercent: completionPercent({ assigned, completed }) };
}
