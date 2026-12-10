import fs from 'node:fs';
import path from 'node:path';
import { notFound } from 'next/navigation';
import { DEFAULT_CONTENT_LOCALE, localizeContent, moduleSchema } from '@cyberszkolo/content';
import type { CourseAssignmentSummary, CourseCatalogItem } from '@/lib/courses-types';
import type { GamificationOverview, Leaderboard } from '@/lib/gamification-types';
import { Role } from '@cyberszkolo/shared';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import EmployeeHome from '../../courses/_components/EmployeeHome';
import { modulesRoot } from '../harness-module';
import { HARNESS_EMPLOYEE } from '../harness-org';

// Podgląd strony głównej pracownika (D-222) na prawdziwych metadanych modułów z packages/content/modules, bez backendu i logowania -
// WYŁĄCZNIE do zrzutów i ręcznego przeglądu (jak courses-harness: plik `.dev.tsx` istnieje tylko z NEXT_PUBLIC_DEV_HARNESS=1,
// notFound() to druga linia obrony). Miniatury z trasy /dev/module-assets/<slug>/<klucz> - baza „/dev/module-assets” i ścieżka
// „<slug>/<klucz>” (contentAssetUrl dokleja je wprost). `?state=new|progress|done|empty` - stan ścieżki do porównania wyglądu.
const ORDER = ['wyludzone-haslo', 'glos-z-helpdesku', 'lancuszek', 'na-skroty', 'najlatwiejsze-drzwi'];

export default function EmployeeHomeHarnessPage({ searchParams = {} }: { searchParams?: { state?: string } }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const state = searchParams.state ?? 'progress';

  const modules = ORDER.filter((slug) => fs.existsSync(path.join(modulesRoot(), slug, 'module.json'))).map((slug) => ({
    slug,
    module: localizeContent(moduleSchema.parse(JSON.parse(fs.readFileSync(path.join(modulesRoot(), slug, 'module.json'), 'utf8'))), DEFAULT_CONTENT_LOCALE),
  }));

  const statusFor = (index: number): CourseAssignmentSummary['status'] => {
    if (state === 'done') return 'COMPLETED';
    if (state === 'new') return 'NOT_STARTED';
    return index < 2 ? 'COMPLETED' : index === 2 ? 'IN_PROGRESS' : 'NOT_STARTED';
  };

  const courses: CourseAssignmentSummary[] =
    state === 'empty'
      ? []
      : modules.map(({ slug, module }, index) => ({
          assignmentId: `dev-a${index}`,
          courseId: `dev-${slug}`,
          title: module.title,
          thumbnail: module.thumbnail ? `${slug}/${module.thumbnail}` : null,
          category: module.category,
          durationMinutes: module.durationMinutes,
          mandatory: index < 3,
          status: statusFor(index),
          score: statusFor(index) === 'COMPLETED' ? 90 : null,
          dueDate: null,
          completedAt: null,
          currentBlockIndex: statusFor(index) === 'IN_PROGRESS' ? 4 : 0,
          totalBlocks: module.blocks.length,
        }));

  const catalog: CourseCatalogItem[] = [];
  const gamification: GamificationOverview = {
    avatarUrl: 'fox',
    xp: HARNESS_EMPLOYEE.xp,
    level: HARNESS_EMPLOYEE.level,
    nextLevelXp: 450,
    currentLevelProgressPercent: 62,
    badges: [
      { code: 'pierwsza-sprawa', title: 'Pierwszy moduł ukończony', description: '', icon: 'pl/osiagniecie-pierwsza-sprawa', xpReward: 50, unlockedAt: '2026-11-20T10:00:00.000Z' },
      { code: 'najpierw-pytam-it', title: 'Najpierw pytam IT', description: '', icon: 'pl/osiagniecie-najpierw-pytam-it', xpReward: 50, unlockedAt: '2026-11-25T10:00:00.000Z' },
      { code: 'cisza-na-linii', title: 'Cisza na linii', description: '', icon: 'pl/osiagniecie-cisza-na-linii', xpReward: 50, unlockedAt: '2026-11-22T10:00:00.000Z' },
    ],
  };
  const me = {
    rank: 4,
    userId: 'dev-user',
    firstName: HARNESS_EMPLOYEE.firstName,
    lastInitial: HARNESS_EMPLOYEE.lastInitial,
    avatarUrl: 'fox',
    level: HARNESS_EMPLOYEE.level,
    xp: HARNESS_EMPLOYEE.xp,
    pinned: [],
  };
  const leaderboard: Leaderboard = {
    enabled: true,
    top: [
      { rank: 1, userId: 'u1', firstName: 'Tomasz', lastInitial: 'W', avatarUrl: 'wolf', level: 5, xp: 720, pinned: [] },
      { rank: 2, userId: 'u2', firstName: 'Kasia', lastInitial: 'L', avatarUrl: 'eagle', level: 4, xp: 610, pinned: [] },
      { rank: 3, userId: 'u3', firstName: 'Bartek', lastInitial: 'L', avatarUrl: 'fox', level: 4, xp: 515, pinned: [] },
      me,
    ],
    me,
  } as Leaderboard;

  return (
    // Ten sam szkielet co /courses (AppShell z rolą pracownika) - ta sama osoba demo w menu i na stronie.
    <AppShell userEmail={HARNESS_EMPLOYEE.email} role={Role.EMPLOYEE} navPreview={HARNESS_EMPLOYEE.nav} currentPath="/courses">
      <PageContainer size={1280}>
        <EmployeeHome
          courses={courses}
          catalog={catalog}
          gamification={gamification}
          pinned={[
            { code: 'najpierw-pytam-it', title: 'Najpierw pytam IT', icon: 'pl/osiagniecie-najpierw-pytam-it', rank: null },
            { code: 'pierwsza-sprawa', title: 'Pierwszy moduł ukończony', icon: 'pl/osiagniecie-pierwsza-sprawa', rank: null },
          ]}
          leaderboard={leaderboard}
          currentUserId="dev-user"
          firstName={HARNESS_EMPLOYEE.firstName}
          contentBase="/dev/module-assets"
        />
      </PageContainer>
    </AppShell>
  );
}
