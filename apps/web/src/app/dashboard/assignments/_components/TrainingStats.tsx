import { BookOpen, CalendarClock, CircleCheck, Users } from '@/components/icons';
import Pill from '@/components/ui/Pill';
import ProgressBar from '@/components/ui/ProgressBar';
import StatCard, { StatGrid } from '@/components/ui/StatCard';
import { plural } from '@/lib/plural';
import type { CourseAssignmentOverview } from '@/lib/assignment-types';

export interface TrainingTotals {
  assigned: number;
  completed: number;
  overdue: number;
  /** Ukończone ze wszystkich przypisań (0-100, zaokrąglone); null bez przypisań. */
  completionPercent: number | null;
}

/**
 * Sumy z liczników kursów, które API już podaje (D-332) - bez nowych zapytań. Ukończenie liczone z sumy przypisań (ważone liczbą osób),
 * nie jako średnia procentów kursów: kurs z jedną osobą nie waży tyle co kurs przypisany całej firmie.
 */
export function trainingTotals(courses: readonly CourseAssignmentOverview[]): TrainingTotals {
  const sum = (pick: (course: CourseAssignmentOverview) => number) => courses.reduce((total, course) => total + pick(course), 0);
  const assigned = sum((course) => course.assigned);
  const completed = sum((course) => course.completed);
  return {
    assigned,
    completed,
    overdue: sum((course) => course.overdue),
    completionPercent: assigned > 0 ? Math.min(100, Math.round((completed / assigned) * 100)) : null,
  };
}

/**
 * Cztery liczby w pasku nad listą Szkolenia (D-332; pasek zamiast kart D-343): kursy (z liczbą ścieżek), aktywne przypisania, średnie ukończenie
 * z paskiem, po terminie (czerwona pigułka „Wymagają uwagi” tylko przy wartości > 0). `courses` null = jeszcze nie wczytano.
 */
export default function TrainingStats({ courses, pathCount }: { courses: readonly CourseAssignmentOverview[] | null; pathCount: number | null }) {
  const totals = courses ? trainingTotals(courses) : null;
  return (
    <StatGrid label="Podsumowanie szkoleń">
      <StatCard
        label="Kursy i ścieżki"
        icon={BookOpen}
        value={courses?.length ?? null}
        detail={pathCount !== null ? `${pathCount} ${plural(pathCount, 'ścieżka', 'ścieżki', 'ścieżek')}` : undefined}
      />
      <StatCard label="Aktywne przypisania" icon={Users} value={totals?.assigned ?? null} detail={totals ? 'Przypisane kursy w zespole' : undefined} />
      <StatCard
        label="Średnie ukończenie"
        icon={CircleCheck}
        value={totals?.completionPercent != null ? `${totals.completionPercent}%` : null}
        extra={totals?.completionPercent != null && <ProgressBar value={totals.completionPercent} label="Średnie ukończenie przypisań" />}
        detail={totals ? (totals.completionPercent === null ? 'Brak przypisań' : 'Ukończone ze wszystkich przypisań') : undefined}
      />
      <StatCard
        label="Po terminie"
        icon={CalendarClock}
        value={totals?.overdue ?? null}
        badge={totals && totals.overdue > 0 && <Pill tone="danger">Wymagają uwagi</Pill>}
        detail={totals ? (totals.overdue > 0 ? 'Przekroczone terminy' : 'Wszystko w terminie') : undefined}
      />
    </StatGrid>
  );
}
