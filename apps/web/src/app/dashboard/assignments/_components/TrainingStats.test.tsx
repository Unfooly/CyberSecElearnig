import { describe, expect, it } from 'vitest';
import type { CourseAssignmentOverview, LearningPath } from '@/lib/assignment-types';
import { filterCourses, NO_FILTERS, type CourseFilters } from './AssignmentsPageClient';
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

  const path: LearningPath = {
    id: 'p1',
    name: 'Onboarding',
    description: null,
    isBoardPath: false,
    courses: [{ courseId: 'c2', title: 'Hasła', durationMinutes: 10, dueInDays: 7 }],
    updatedAt: '2026-12-01T10:00:00Z',
  };
  const ids = (filters: Partial<CourseFilters>) => filterCourses(courses, [path], { ...NO_FILTERS, ...filters }).map((course) => course.courseId);

  it('fraza z samych spacji = bez filtra; wielkość liter bez znaczenia, także polskie znaki', () => {
    expect(ids({ query: '   ' })).toEqual(['c1', 'c2']);
    expect(ids({ query: 'HASŁA' })).toEqual(['c2']);
  });

  it('fraza obejmuje nazwę ścieżki, ale nie kod kategorii', () => {
    expect(ids({ query: 'onboard' })).toEqual(['c2']);
    expect(ids({ query: 'email' })).toEqual([]);
  });

  it('ścieżka, „Bez ścieżki”, kategoria i status (D-352)', () => {
    expect(ids({ path: 'p1' })).toEqual(['c2']);
    expect(ids({ path: '-bez' })).toEqual(['c1']);
    expect(ids({ category: 'MALWARE' })).toEqual([]);
    expect(ids({ status: 'po-terminie' })).toEqual(['c1']);
    expect(ids({ status: 'bez-przypisan' })).toEqual([]);
  });
});
