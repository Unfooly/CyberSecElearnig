import { Sparkles, Trophy } from '@/components/icons';
import type { CourseAssignmentSummary, CourseCatalogItem } from '@/lib/courses-types';
import type { GamificationOverview, PinnedAchievement } from '@/lib/gamification-types';
import type { MyLearningPath } from '@/lib/assignment-types';
import { plural } from '@/lib/plural';
import AvatarDisplay from './AvatarDisplay';
import CourseCatalog from './CourseCatalog';
import CourseLibrary from './CourseLibrary';
import DidYouKnowCard from './DidYouKnowCard';
import MyLearningPaths from './MyLearningPaths';
import NextCaseHero, { nextCourse } from './NextCaseHero';
import UserGamificationCard, { XP, initialsOf, xpToNextLevel, type BadgeCount } from './UserGamificationCard';

const STAT_PILL =
  'inline-flex items-center gap-2 rounded-btn border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink tabular-nums';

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

// Start pracownika (D-306; układ wg drugiej makiety „Moduły”, D-340): powitanie z awatarem (zamiast lisa - brak assetu), podtytuł
// i pigułki (miejsce w firmie - gdy ranking jest; XP), dwie kolumny od xl: lewa (9/12) - „Aktualny moduł”
// i „Twoje moduły”, prawa (3/12) - „Twój profil” i „Czy wiesz, że...?”. Pod nimi ścieżki z certyfikatem i katalog (makieta ich nie ma,
// a działają). Bez „Misji tygodniowej” z makiety (B-236). Sam widok, bez pobierania danych - używa go strona /courses i podgląd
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
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {gamification && (
            // Ozdobny: ten sam awatar z nazwą jest w „Twoim profilu” - czytnik nie słyszy dwóch obrazów „Twój avatar”.
            <span aria-hidden="true" className="hidden rounded-full shadow-card sm:block">
              <AvatarDisplay avatarUrl={gamification.avatarUrl} size="md" initials={initialsOf(name)} />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-3xl font-bold tracking-[-0.02em]">{firstName ? `Cześć, ${firstName}!` : 'Twoje szkolenia'}</h1>
            {summary && <p className="mt-1 text-sm text-muted [font-variant-numeric:tabular-nums]">{summary}</p>}
          </div>
        </div>
        {gamification && (
          <ul className="flex flex-wrap items-center gap-2" aria-label="Twoje statystyki">
            {rank !== null && (
              <li className={STAT_PILL}>
                <Trophy size={16} aria-hidden="true" className="text-muted" />#{rank} w firmie
              </li>
            )}
            <li className={STAT_PILL}>
              <Sparkles size={16} aria-hidden="true" className="text-muted" />
              {XP.format(gamification.xp)} XP
            </li>
          </ul>
        )}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-9">
          {courses ? (
            <NextCaseHero courses={courses} contentBase={contentBase} />
          ) : (
            <p className="rounded-card border border-border bg-danger-soft p-4 text-sm font-semibold text-danger-ink">
              Nie udało się załadować listy kursów. Spróbuj odświeżyć stronę za chwilę.
            </p>
          )}
          {courses && courses.length > 0 && <CourseLibrary courses={courses} contentBase={contentBase} activeCourseId={active?.courseId ?? null} />}
        </div>
        <div className="min-w-0 space-y-5 xl:col-span-3">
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
