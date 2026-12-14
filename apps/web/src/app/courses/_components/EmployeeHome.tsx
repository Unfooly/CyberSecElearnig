import { Sparkles } from '@/components/icons';
import { PAGE_TITLE } from '@/components/ui/PageHeader';
import type { CourseAssignmentSummary, CourseCatalogItem } from '@/lib/courses-types';
import type { GamificationOverview, PinnedAchievement } from '@/lib/gamification-types';
import type { MyLearningPath } from '@/lib/assignment-types';
import { plural } from '@/lib/plural';
import CourseCatalog from './CourseCatalog';
import CourseLibrary from './CourseLibrary';
import MyLearningPaths from './MyLearningPaths';
import NextCaseHero, { nextCourse } from './NextCaseHero';
import UserGamificationCard, { XP, xpToNextLevel } from './UserGamificationCard';

// Start pracownika (D-306, układ D-339 wg makiety „new desig” Moduły): powitanie z podsumowaniem i pigułką XP, karta „Aktywna misja”
// (8/12) i „Twój postęp” (4/12), pod nimi „Twoje moduły” jako okładki. Dalej to, co makieta pomija, a co już działa: ścieżki z certyfikatem
// i katalog. Ranking ma własną stronę w menu - na Starcie go nie ma; seria dni nie istnieje w API - w pigułce jest tylko XP.
// Sam widok, bez pobierania danych - używa go strona /courses i podgląd /dev/employee-home-harness. `null` = dane nie przyszły (błąd API).
export default function EmployeeHome({
  courses,
  catalog,
  gamification,
  pinned = null,
  firstName,
  contentBase,
  paths = null,
}: {
  courses: CourseAssignmentSummary[] | null;
  /** Ścieżki szkoleń z certyfikatem (D-236); null - brak danych (sekcja się nie pokazuje). */
  paths?: MyLearningPath[] | null;
  catalog: CourseCatalogItem[] | null;
  gamification: GamificationOverview | null;
  /** Odznaki przypięte przez pracownika (D-112) - jedyne pokazywane na karcie poziomu (D-268); null/puste - bez rzędu odznak. */
  pinned?: PinnedAchievement[] | null;
  firstName: string | null;
  contentBase: string;
}) {
  const completed = courses ? courses.filter((course) => course.status === 'COMPLETED').length : 0;
  // Podtytuł z tego, co przyszło: „X z Y modułów ukończonych” (gdy są przypisania) i „N XP do Poziomu L” (gdy jest grywalizacja).
  const summary = [
    courses && courses.length > 0 ? `${completed} z ${courses.length} ${plural(courses.length, 'modułu', 'modułów', 'modułów')} ukończonych` : null,
    gamification ? `${XP.format(xpToNextLevel(gamification))} XP do Poziomu ${gamification.level + 1}` : null,
  ].filter(Boolean);
  const descriptions = Object.fromEntries((catalog ?? []).map((item) => [item.courseId, item.subtitle]));
  const active = courses ? nextCourse(courses) : undefined;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className={PAGE_TITLE}>{firstName ? `Cześć, ${firstName}` : 'Twoje szkolenia'}</h1>
          {summary.length > 0 && <p className="mt-1 text-sm text-muted [font-variant-numeric:tabular-nums]">{summary.join(' · ')}</p>}
        </div>
        {gamification && (
          <p className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-ink shadow-card [font-variant-numeric:tabular-nums]">
            <Sparkles size={16} aria-hidden="true" className="text-muted" />
            {XP.format(gamification.xp)} XP
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          {courses ? (
            <NextCaseHero courses={courses} contentBase={contentBase} descriptions={descriptions} />
          ) : (
            <p className="rounded-card border border-border bg-danger-soft p-4 text-sm font-semibold text-danger-ink">
              Nie udało się załadować listy kursów. Spróbuj odświeżyć stronę za chwilę.
            </p>
          )}
        </div>
        {gamification && (
          <div className="min-w-0 lg:col-span-4 [&>*]:h-full">
            <UserGamificationCard overview={gamification} pinned={pinned ?? []} />
          </div>
        )}
      </div>

      <div className="mt-8 space-y-9">
        {courses && courses.length > 0 && <CourseLibrary courses={courses} contentBase={contentBase} activeCourseId={active?.courseId ?? null} />}

        {paths && <MyLearningPaths paths={paths} />}

        {catalog && <CourseCatalog courses={catalog} contentBase={contentBase} />}
      </div>
    </>
  );
}
