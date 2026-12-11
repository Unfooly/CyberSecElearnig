import type { CourseAssignmentOverview } from '@/lib/assignment-types';

// Wyliczenia do listy „Kursy” (D-262, D-303) z danych, które API już podaje (liczniki przy kursie) - bez nowych zapytań.

/** Procent ukończenia kursu w organizacji (0-100) albo null, gdy kurs nie ma przypisań. */
export function completionPercent(course: Pick<CourseAssignmentOverview, 'assigned' | 'completed'>): number | null {
  if (course.assigned <= 0) return null;
  return Math.min(100, Math.round((course.completed / course.assigned) * 100));
}
