import Card from '@/components/ui/Card';
import { PAGE_TITLE } from '@/components/ui/PageHeader';
import type { CourseAssignmentSummary, CourseCatalogItem } from '@/lib/courses-types';
import type { GamificationOverview, Leaderboard, PinnedAchievement } from '@/lib/gamification-types';
import CourseCatalog from './CourseCatalog';
import CourseLibrary from './CourseLibrary';
import DidYouKnowWidget from './DidYouKnowWidget';
import type { MyLearningPath } from '@/lib/assignment-types';
import LeaderboardTable from './LeaderboardTable';
import MyLearningPaths from './MyLearningPaths';
import NextCaseHero from './NextCaseHero';
import UserGamificationCard from './UserGamificationCard';

// Strona główna pracownika jak gra (B-190 pkt b, D-222): na górze „Następna sprawa” i karta gracza (na telefonie w tej kolejności -
// najpierw sprawa, nie trzy karty dodatków), niżej jedna lista spraw, katalog, ranking i ciekawostka na końcu. Sam widok, bez pobierania
// danych - używa go strona /courses i podgląd /dev/employee-home-harness (zrzuty bez backendu). `null` = dane nie przyszły (błąd API).
export default function EmployeeHome({
  courses,
  catalog,
  gamification,
  pinned = null,
  leaderboard,
  currentUserId,
  firstName,
  contentBase,
  paths = null,
}: {
  courses: CourseAssignmentSummary[] | null;
  /** Ścieżki szkoleń z certyfikatem (D-236); null - brak danych (sekcja się nie pokazuje). */
  paths?: MyLearningPath[] | null;
  catalog: CourseCatalogItem[] | null;
  gamification: GamificationOverview | null;
  /** Odznaki przypięte przez pracownika (D-112) - jedyne pokazywane na karcie gracza (D-268); null/puste - bez sekcji. */
  pinned?: PinnedAchievement[] | null;
  leaderboard: Leaderboard | null;
  currentUserId: string | null;
  firstName: string | null;
  contentBase: string;
}) {
  const showLeaderboard = leaderboard !== null && leaderboard.enabled && currentUserId !== null;

  return (
    <>
      <h1 className={`mb-5 ${PAGE_TITLE}`}>{firstName ? `Cześć, ${firstName}!` : 'Twoje szkolenia'}</h1>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        {courses ? (
          <NextCaseHero courses={courses} contentBase={contentBase} />
        ) : (
          <p className="rounded-card border border-border bg-danger-soft p-4 text-sm font-semibold text-danger">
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
        {paths && <MyLearningPaths paths={paths} />}

        {courses && courses.length > 0 && <CourseLibrary courses={courses} contentBase={contentBase} />}

        {catalog && <CourseCatalog courses={catalog} contentBase={contentBase} />}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* Ranking wyłączony przez admina organizacji (D-112) - bez sekcji; ciekawostka zostaje w prawej kolumnie. */}
          {showLeaderboard ? (
            <Card>
              <div className="flex items-center justify-between border-b border-border px-5 py-[18px]">
                <h2 className="text-lg font-bold tracking-[-0.01em]">Ranking organizacji</h2>
              </div>
              <LeaderboardTable leaderboard={leaderboard} currentUserId={currentUserId} />
            </Card>
          ) : (
            <div className="hidden lg:block" />
          )}
          <DidYouKnowWidget />
        </div>
      </div>
    </>
  );
}
