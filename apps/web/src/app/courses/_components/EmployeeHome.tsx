import type { CourseAssignmentSummary, CourseCatalogItem } from '@/lib/courses-types';
import type { GamificationOverview, PinnedAchievement } from '@/lib/gamification-types';
import type { MyLearningPath } from '@/lib/assignment-types';
import { plural } from '@/lib/plural';
import CourseCatalog from './CourseCatalog';
import CourseLibrary from './CourseLibrary';
import DidYouKnowCard from './DidYouKnowCard';
import MyLearningPaths from './MyLearningPaths';
import NextCaseHero, { nextCourse } from './NextCaseHero';
import UserGamificationCard, { XP, xpToNextLevel, type BadgeCount } from './UserGamificationCard';

/** Podtytuł z tego, co przyszło: „Masz X modułów do ukończenia” · „Zostało N XP do Poziomu L”. */
function summaryOf(courses: CourseAssignmentSummary[] | null, gamification: GamificationOverview | null): string {
  const pending = courses ? courses.filter((course) => course.status !== 'COMPLETED').length : 0;
  return [
    // Wszystko ukończone - bez tej części (gratulację pokazuje karta „Aktualny moduł”, bez powtórzenia).
    pending > 0 ? `Masz ${pending} ${plural(pending, 'moduł', 'moduły', 'modułów')} do ukończenia` : null,
    gamification ? `Zostało ${XP.format(xpToNextLevel(gamification))} XP do Poziomu ${gamification.level + 1}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

// Start pracownika wg makiety właściciela (D-348), na całą szerokość: powitanie z podtytułem, dwie kolumny od xl: lewa - „Aktualny moduł”
// i „Twoje moduły”, prawa (312 px) - „Twój profil” (awatar, miejsce w firmie, XP) i „Czy wiesz, że...?”. Pod nimi ścieżki z certyfikatem
// i katalog (makieta ich nie ma, a działają). Sam widok, bez pobierania danych - używa go strona /courses i podgląd
// /dev/employee-home-harness. `null` = dane nie przyszły (błąd API).
export default function EmployeeHome({
  courses,
  catalog,
  gamification,
  pinned = null,
  firstName,
  lastInitial = null,
  rank = null,
  streak = null,
  badges = null,
  contentBase,
  paths = null,
}: {
  courses: CourseAssignmentSummary[] | null;
  /** Ścieżki szkoleń z certyfikatem (D-236); null - brak danych (sekcja się nie pokazuje). */
  paths?: MyLearningPath[] | null;
  catalog: CourseCatalogItem[] | null;
  gamification: GamificationOverview | null;
  /** Odznaki przypięte przez pracownika (D-112) - jedyne pokazywane na karcie profilu (D-268); null/puste - bez rzędu odznak. */
  pinned?: PinnedAchievement[] | null;
  firstName: string | null;
  /** Inicjał nazwiska z GET /users/me/display-name („Jakub P.” na karcie profilu). */
  lastInitial?: string | null;
  /** Miejsce w rankingu organizacji (GET /gamification/leaderboard); null - ranking wyłączony, niedostępny albo nie przyszedł. */
  rank?: number | null;
  /** Dni nauki z rzędu (GET /gamification/streak, D-345) do karty profilu; null - bez licznika. */
  streak?: number | null;
  badges?: BadgeCount | null;
  contentBase: string;
}) {
  const summary = summaryOf(courses, gamification);
  const active = courses ? nextCourse(courses) : undefined;
  const name = firstName ? `${firstName}${lastInitial ? ` ${lastInitial}.` : ''}` : null;

  return (
    <>
      <div className="mb-5">
        <h1 className="text-3xl font-bold tracking-[-0.02em]">{firstName ? `Cześć, ${firstName}!` : 'Twoje szkolenia'}</h1>
        {summary && <p className="mt-1 text-sm text-muted [font-variant-numeric:tabular-nums]">{summary}</p>}
      </div>

      {/* Promień kart z makiety (12 px) tylko na tej stronie - reszta panelu zostaje przy 8 px z D-343. */}
      <div className="grid grid-cols-1 items-start gap-6 [--r-card:12px] xl:grid-cols-[minmax(0,1fr)_312px]">
        <div className="min-w-0 space-y-6">
          {courses ? (
            <NextCaseHero courses={courses} contentBase={contentBase} />
          ) : (
            <p className="rounded-card border border-border bg-danger-soft p-4 text-sm font-semibold text-danger-ink">
              Nie udało się załadować listy kursów. Spróbuj odświeżyć stronę za chwilę.
            </p>
          )}
          {courses && courses.length > 0 && <CourseLibrary courses={courses} contentBase={contentBase} activeCourseId={active?.courseId ?? null} />}
        </div>
        <div className="min-w-0 space-y-5">
          {gamification && <UserGamificationCard overview={gamification} pinned={pinned ?? []} name={name} rank={rank} streak={streak} badges={badges} />}
          <DidYouKnowCard />
        </div>
      </div>

      <div className="mt-9 space-y-9">
        {paths && <MyLearningPaths paths={paths} />}

        {catalog && <CourseCatalog courses={catalog} contentBase={contentBase} />}
      </div>
    </>
  );
}
