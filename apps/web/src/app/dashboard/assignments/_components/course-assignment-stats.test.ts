import { describe, expect, it } from 'vitest';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';
import { completionPercent, courseStatus, summarize } from './course-assignment-stats';

const course = (assigned: number, completed: number, overdue = 0): CourseAssignmentOverview => ({
  courseId: `c-${assigned}-${completed}-${overdue}`,
  title: 'Kurs',
  category: 'EMAIL_SECURITY',
  durationMinutes: 10,
  thumbnail: null,
  assigned,
  mandatory: assigned,
  completed,
  inProgress: Math.max(0, assigned - completed),
  overdue,
});

describe('statystyki przypisań (makieta 06, D-262)', () => {
  it('procent ukończenia zaokrąglony; bez przypisań - null (nie 0%, żeby nie udawać wyniku)', () => {
    expect(completionPercent(course(48, 40))).toBe(83);
    expect(completionPercent(course(3, 3))).toBe(100);
    expect(completionPercent(course(0, 0))).toBeNull();
  });

  it('status: nieprzypisany, po terminie z liczbą osób (ważniejsze niż postęp), ukończony, w toku', () => {
    expect(courseStatus(course(0, 0))).toEqual({ label: 'Nieprzypisany', tone: 'off' });
    expect(courseStatus(course(48, 40, 3))).toEqual({ label: 'Po terminie: 3', tone: 'danger' });
    expect(courseStatus(course(12, 12))).toEqual({ label: 'Ukończony', tone: 'ok' });
    expect(courseStatus(course(19, 7))).toEqual({ label: 'W toku', tone: 'warn' });
  });

  it('podsumowanie: sumy przypisań i po terminie, ukończenie ze wszystkich kursów (ważone liczbą przypisań)', () => {
    expect(summarize([course(48, 40, 3), course(12, 12), course(0, 0)])).toEqual({ assigned: 60, overdue: 3, completionPercent: 87 });
    expect(summarize([])).toEqual({ assigned: 0, overdue: 0, completionPercent: null });
  });

  it('ukończonych więcej niż przypisanych (np. wyścig liczników) - najwyżej 100% i status „Ukończony”', () => {
    expect(completionPercent(course(3, 5))).toBe(100);
    expect(courseStatus(course(3, 5))).toEqual({ label: 'Ukończony', tone: 'ok' });
    expect(summarize([course(3, 5)]).completionPercent).toBe(100);
  });
});
