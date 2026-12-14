import { describe, expect, it } from 'vitest';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';
import { filterCourses } from './AssignmentsPageClient';
import { trainingTotals } from './TrainingStats';

const base: CourseAssignmentOverview = {
  courseId: 'c1',
  title: 'Zabawa w phishing',
  category: 'EMAIL_SECURITY',
  durationMinutes: 10,
  thumbnail: null,
  assigned: 4,
  mandatory: 4,
  completed: 1,
  inProgress: 1,
  overdue: 2,
};

describe('trainingTotals (D-332)', () => {
  it('pusta lista: zera i brak procentu', () => {
    expect(trainingTotals([])).toEqual({ assigned: 0, completed: 0, overdue: 0, completionPercent: null });
  });

  it('ukończenie ważone liczbą przypisań, zaokrąglone, najwyżej 100', () => {
    expect(trainingTotals([base, { ...base, courseId: 'c2', assigned: 2, completed: 2, overdue: 0 }]).completionPercent).toBe(50);
    expect(trainingTotals([{ ...base, assigned: 3, completed: 1 }]).completionPercent).toBe(33);
    expect(trainingTotals([{ ...base, assigned: 1, completed: 2 }]).completionPercent).toBe(100);
  });
});

describe('filterCourses (D-332)', () => {
  const courses = [base, { ...base, courseId: 'c2', title: 'Hasła', overdue: 0 }];

  it('fraza z samych spacji = bez filtra; wielkość liter bez znaczenia, także polskie znaki', () => {
    expect(filterCourses(courses, '   ', '')).toHaveLength(2);
    expect(filterCourses(courses, 'HASŁA', '').map((course) => course.courseId)).toEqual(['c2']);
  });

  it('tylko tytuł (nie kod kategorii) i filtr „po terminie”', () => {
    expect(filterCourses(courses, 'email', '')).toEqual([]);
    expect(filterCourses(courses, '', 'po-terminie').map((course) => course.courseId)).toEqual(['c1']);
  });
});
