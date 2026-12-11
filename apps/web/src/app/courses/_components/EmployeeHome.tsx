import { PAGE_TITLE } from '@/components/ui/PageHeader';
import type { CourseAssignmentSummary, CourseCatalogItem } from '@/lib/courses-types';
import type { GamificationOverview, PinnedAchievement } from '@/lib/gamification-types';
import type { MyLearningPath } from '@/lib/assignment-types';
import CourseCatalog from './CourseCatalog';
import CourseLibrary from './CourseLibrary';
import DidYouKnowWidget from './DidYouKnowWidget';
import MyLearningPaths from './MyLearningPaths';
import NextCaseHero from './NextCaseHero';
import UserGamificationCard from './UserGamificationCard';

// Start pracownika wg makiety `start` (redesign saas, D-306): powitanie, karta następnego modułu i karta poziomu (na telefonie w tej
// kolejności), pod nimi „Twoje moduły”. Dalej to, co makieta pomija, a co już działa: ścieżki z certyfikatem, katalog i ciekawostka.
// Ranking ma własną stronę w menu - na Starcie go nie ma. Sam widok, bez pobierania danych - używa go strona /courses i podgląd
// /dev/employee-home-harness (zrzuty bez backendu). `null` = dane nie przyszły (błąd API).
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
  return (
    <>
      <h1 className={`mb-[26px] ${PAGE_TITLE}`}>{firstName ? `Cześć, ${firstName}!` : 'Twoje szkolenia'}</h1>
      <div className="grid grid-cols-1 items-stretch gap-[26px] lg:grid-cols-[minmax(0,1fr)_372px]">
        {courses ? (
          <NextCaseHero courses={courses} contentBase={contentBase} />
        ) : (
          <p className="rounded-card border border-border bg-danger-soft p-4 text-sm font-semibold text-danger-ink">
            Nie udało się załadować listy kursów. Spróbuj odświeżyć stronę za chwilę.
          </p>
        )}
        {gamification && (
          <UserGamificationCard
            overview={gamification}
            pinned={pinned ?? []}
            completedCourses={courses ? courses.filter((course) => course.status === 'COMPLETED').length : undefined}
            totalCourses={courses ? courses.length : undefined}
          />
        )}
      </div>

      <div className="mt-9 space-y-9">
        {courses && courses.length > 0 && <CourseLibrary courses={courses} contentBase={contentBase} />}

        {paths && <MyLearningPaths paths={paths} />}

        {catalog && <CourseCatalog courses={catalog} contentBase={contentBase} />}

        <DidYouKnowWidget />
      </div>
    </>
  );
}
