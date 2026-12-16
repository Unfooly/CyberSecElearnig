import { BookOpen, CalendarClock, CircleCheck, Mail, Users } from '@/components/icons';
import Button from '@/components/ui/Button';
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
 * Cztery karty nad listą Szkolenia (D-332, makieta D-352): kursy i ścieżki, aktywne przypisania, średnie ukończenie z paskiem, po terminie
 * (czerwona pigułka „Wymagają uwagi” i przypomnienie tylko przy wartości > 0). `courses` null = jeszcze nie wczytano.
 */
export default function TrainingStats({
  courses,
  pathCount,
  onRemind,
}: {
  courses: readonly CourseAssignmentOverview[] | null;
  pathCount: number | null;
  /** „Wyślij przypomnienie” do wszystkich osób po terminie. */
  onRemind: () => void;
}) {
  const totals = courses ? trainingTotals(courses) : null;
  // Twarda spacja: na wąskim kafelku „8 kursów · 3 ścieżki” łamie się między członami, nie w środku („3 / ścieżki”).
  const nbsp = String.fromCharCode(160);
  const resources = courses && [
    `${courses.length}${nbsp}${plural(courses.length, 'kurs', 'kursy', 'kursów')}`,
    ...(pathCount !== null ? [`${pathCount}${nbsp}${plural(pathCount, 'ścieżka', 'ścieżki', 'ścieżek')}`] : []),
  ];
  return (
    <StatGrid label="Podsumowanie szkoleń">
      <StatCard label="Kursy i ścieżki" icon={BookOpen} value={resources ? resources.join(`${nbsp}· `) : null} detail={courses ? 'Wszystkie zasoby edukacyjne' : undefined} />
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
        badge={
          totals &&
          totals.overdue > 0 && (
            <>
              <Pill tone="danger">Wymagają uwagi</Pill>
              <Button variant="secondary" size="sm" className="!h-auto min-h-8 max-w-full !whitespace-normal py-1 text-left 2xl:ml-auto" onClick={onRemind}>
                Wyślij przypomnienie
                <Mail size={14} aria-hidden="true" />
              </Button>
            </>
          )
        }
        detail={totals ? (totals.overdue > 0 ? 'Przekroczone terminy' : 'Wszystko w terminie') : undefined}
      />
    </StatGrid>
  );
}
