import { notFound } from 'next/navigation';
import { Role } from '@cyberszkolo/shared';
import AppShell from '@/components/shell/AppShell';
import Card from '@/components/ui/Card';
import PageContainer from '@/components/ui/PageContainer';
import type { ActivityItem, ActivityPage, Badge, Leaderboard, LeaderboardEntry } from '@/lib/gamification-types';
import type { CourseAssignmentSummary } from '@/lib/courses-types';
import AchievementsProfile from '../../courses/achievements/_components/AchievementsProfile';
import LeaderboardTable from '../../courses/_components/LeaderboardTable';
import { HARNESS_EMPLOYEE } from '../harness-org';

// Podgląd profilu osiągnięć (D-111, D-112) i rankingu organizacji bez backendu i logowania - WYŁĄCZNIE do scripts/layout-check.mjs
// (sekcja `achievements`) i ręcznego podglądu. Jak courses-harness: plik `.dev.tsx` istnieje w routingu tylko z
// NEXT_PUBLIC_DEV_HARNESS=1 (next.config.mjs), notFound() to druga linia obrony. Dane jak z GET /gamification/badges i
// /gamification/leaderboard: dwa zdobyte (jedno przypięte), jedno tajne niezdobyte; ranking - dziesiątka + „Ty” na 14. miejscu.
// Zapis przypięć (PUT /api/gamification/pinned) layout-check przechwytuje w przeglądarce (page.route). Nazwy i grafiki jak dla gracza
// z językiem szkoleń PL (poprawki m3, pkt c: API podaje grafiki z katalogiem języka, „pl/…”).
const BADGES: Badge[] = [
  {
    code: 'first-case-closed',
    title: 'Pierwszy moduł ukończony',
    description: 'Twój pierwszy ukończony moduł.',
    conditionText: 'Ukończ dowolne szkolenie.',
    icon: 'pl/osiagniecie-pierwsza-sprawa',
    lockedIcon: 'pl/osiagniecie-pierwsza-sprawa-zablokowane',
    rank: 'MILESTONE',
    hidden: false,
    scope: 'GLOBAL',
    xpReward: 50,
    isUnlocked: true,
    unlockedAt: '2026-09-28T10:00:00.000Z',
    pinned: 1,
  },
  {
    code: 'flawless-case',
    title: 'Moduł bez skazy',
    description: 'Ukończyłeś moduł bez jednego przeoczonego śladu.',
    conditionText: 'Zdobądź 100% za zadania w jednym podejściu do modułu „Zabawa w phishing”.',
    icon: 'pl/osiagniecie-perfekcyjne-sledztwo',
    lockedIcon: 'pl/osiagniecie-perfekcyjne-sledztwo-zablokowane',
    rank: 'LEGENDARY',
    hidden: false,
    scope: 'MODULE',
    xpReward: 50,
    isUnlocked: true,
    unlockedAt: '2026-09-28T10:05:00.000Z',
    pinned: null,
  },
  {
    code: 'secret-3',
    title: null,
    description: null,
    conditionText: null,
    icon: 'pl/osiagniecie-tajne-zablokowane',
    lockedIcon: 'pl/osiagniecie-tajne-zablokowane',
    rank: 'SECRET',
    hidden: true,
    scope: null,
    xpReward: 0,
    isUnlocked: false,
    unlockedAt: null,
    pinned: null,
  },
  // Moduł 2 (D-124): ranga Rare zdobyta i niezdobyta, Legendary niezdobyte, tajne zdobyte.
  {
    code: 'dead-air',
    title: 'Cisza na linii',
    description: 'Rozłączyłeś się, zanim oszust zdążył cokolwiek wyciągnąć.',
    conditionText: 'W rozmowie na żywo w module „Vishing” zakończ rozmowę dobrze w najwyżej trzech odpowiedziach, nie podając niczego.',
    icon: 'pl/osiagniecie-cisza-na-linii',
    lockedIcon: 'pl/osiagniecie-cisza-na-linii-zablokowane',
    rank: 'RARE',
    hidden: false,
    scope: 'MODULE',
    xpReward: 25,
    isUnlocked: true,
    unlockedAt: '2026-09-29T11:00:00.000Z',
    pinned: null,
  },
  {
    code: 'perfect-pitch',
    title: 'Słuch absolutny',
    description: 'Wyłapałeś każdą manipulację. Bez jednego fałszywego alarmu.',
    conditionText: 'W odsłuchu nagrania w module „Vishing” zaznacz wszystkie czerwone flagi bez żadnego fałszywego alarmu.',
    icon: 'pl/osiagniecie-czysty-odsluch',
    lockedIcon: 'pl/osiagniecie-czysty-odsluch-zablokowane',
    rank: 'RARE',
    hidden: false,
    scope: 'MODULE',
    xpReward: 25,
    isUnlocked: false,
    unlockedAt: null,
    pinned: null,
  },
  {
    code: 'full-transcript',
    title: 'Pełny zapis',
    description: 'Cała rozmowa rozpisana co do słowa. Moduł bez luk.',
    conditionText: 'Zdobądź 100% za zadania w jednym podejściu do modułu „Vishing”.',
    icon: 'pl/osiagniecie-pelny-zapis',
    lockedIcon: 'pl/osiagniecie-pelny-zapis-zablokowane',
    rank: 'LEGENDARY',
    hidden: false,
    scope: 'MODULE',
    xpReward: 50,
    isUnlocked: false,
    unlockedAt: null,
    pinned: null,
  },
  {
    code: 'off-the-record',
    title: 'Poza protokołem',
    description: 'Wysłuchałeś webinaru do końca i usłyszałeś to, czego nie powinno tam być.',
    conditionText: 'Wysłuchaj do końca webinaru na stronie firmy w module „Vishing”.',
    icon: 'pl/osiagniecie-off-the-record-a7e5f8de',
    lockedIcon: 'pl/osiagniecie-tajne-zablokowane',
    rank: 'SECRET',
    hidden: true,
    scope: 'MODULE',
    xpReward: 0,
    isUnlocked: true,
    unlockedAt: '2026-09-29T11:05:00.000Z',
    pinned: null,
  },
];

const PINNED = [
  { code: 'flawless-case', title: 'Moduł bez skazy', icon: 'pl/osiagniecie-perfekcyjne-sledztwo', rank: 'LEGENDARY' as const },
  { code: 'curious-detective', title: 'Ciekawski detektyw', icon: 'pl/osiagniecie-ciekawski-detektyw-4409e316', rank: 'SECRET' as const },
  { code: 'first-case-closed', title: 'Pierwszy moduł ukończony', icon: 'pl/osiagniecie-pierwsza-sprawa', rank: 'MILESTONE' as const },
];
const NAMES = ['Katarzyna', 'Bartłomiej', 'Anna', 'Jan', 'Małgorzata', 'Piotr', 'Zofia', 'Krzysztof', 'Ewa', 'Tomasz'];
const TOP: LeaderboardEntry[] = NAMES.map((firstName, index) => ({
  rank: index + 1,
  userId: `dev-${index + 1}`,
  firstName,
  lastInitial: 'ABCDEFGHIJ'[index],
  avatarUrl: index % 3 === 0 ? 'fox' : null,
  level: 8 - Math.floor(index / 2),
  xp: 2400 - index * 170,
  pinned: PINNED.slice(0, 3 - (index % 4)),
}));
const ME: LeaderboardEntry = {
  rank: 14,
  userId: 'dev-me',
  firstName: HARNESS_EMPLOYEE.firstName,
  lastInitial: HARNESS_EMPLOYEE.lastInitial,
  avatarUrl: null,
  level: HARNESS_EMPLOYEE.level,
  xp: HARNESS_EMPLOYEE.xp,
  pinned: [PINNED[2]],
};
const LEADERBOARD: Leaderboard = { enabled: true, top: TOP, me: ME };

// Stała chwila „teraz” podglądu - zrzuty i layout-check nie zależą od zegara („Dziś”, „Wczoraj”, daty).
const NOW = '2026-12-11T12:00:00.000Z';
const course = (index: number, title: string, category: string, status: CourseAssignmentSummary['status'], currentBlockIndex = 0): CourseAssignmentSummary => ({
  assignmentId: `dev-a${index}`,
  courseId: `dev-c${index}`,
  title,
  category,
  durationMinutes: 8,
  mandatory: true,
  status,
  score: status === 'COMPLETED' ? 100 : null,
  dueDate: null,
  completedAt: null,
  currentBlockIndex,
  totalBlocks: 10,
});
const COURSES: CourseAssignmentSummary[] = [
  course(1, 'Zabawa w phishing', 'PHISHING_SOCIAL_ENGINEERING', 'COMPLETED'),
  course(2, 'Komunikatory i SMS-y', 'PHISHING_SOCIAL_ENGINEERING', 'COMPLETED'),
  course(3, 'Bezpieczeństwo sieci', 'IT_HYGIENE', 'COMPLETED'),
  course(4, 'Shadow IT', 'GENERAL_AWARENESS', 'IN_PROGRESS', 4),
  course(5, 'Vishing', 'EMAIL_SECURITY', 'NOT_STARTED'),
];
const item = (key: string, type: ActivityItem['type'], at: string, title: string | null, extra: Partial<ActivityItem> = {}): ActivityItem => ({
  key,
  type,
  at,
  title,
  icon: null,
  thumbnail: null,
  courseId: null,
  xp: null,
  ...extra,
});
const ACTIVITY: ActivityPage = {
  items: [
    item('BADGE:1', 'BADGE', '2026-12-11T09:30:00.000Z', 'Pełny zapis', { icon: 'pl/osiagniecie-pelny-zapis', xp: 100 }),
    item('MODULE_COMPLETED:1', 'MODULE_COMPLETED', '2026-12-11T09:29:00.000Z', 'Bezpieczeństwo sieci', { courseId: 'dev-c3', xp: 150 }),
    item('SIMULATION_REPORTED:1', 'SIMULATION_REPORTED', '2026-12-10T15:00:00.000Z', null),
    item('BADGE:2', 'BADGE', '2026-12-03T10:00:00.000Z', 'Moduł bez skazy', { icon: 'pl/osiagniecie-perfekcyjne-sledztwo', xp: 50 }),
    item('MODULE_COMPLETED:2', 'MODULE_COMPLETED', '2026-11-29T10:00:00.000Z', 'Komunikatory i SMS-y', { courseId: 'dev-c2', xp: 150 }),
    item('BADGE:3', 'BADGE', '2026-09-28T10:00:00.000Z', 'Pierwszy moduł ukończony', { icon: 'pl/osiagniecie-pierwsza-sprawa', xp: 50 }),
    item('MODULE_COMPLETED:3', 'MODULE_COMPLETED', '2026-09-28T09:59:00.000Z', 'Zabawa w phishing', { courseId: 'dev-c1', xp: 150 }),
  ],
  // „Pokaż starsze” w podglądzie - layout-check przechwytuje GET /api/gamification/activity (page.route).
  nextCursor: '2026-09-28T09:59:00.000Z|MODULE_COMPLETED:3',
};

export default function AchievementsHarnessPage({ searchParams = {} }: { searchParams?: { state?: string } }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  // ?state=empty: nowa osoba - bez modułów, działań i zdobytych odznak (stan pusty do zrzutów).
  const empty = searchParams.state === 'empty';
  return (
    // Ten sam szkielet co /courses/achievements - ta sama osoba demo w menu i na stronie.
    <AppShell userEmail={HARNESS_EMPLOYEE.email} role={Role.EMPLOYEE} navPreview={HARNESS_EMPLOYEE.nav} currentPath="/courses/achievements">
      <PageContainer size="full">
        <AchievementsProfile
          badges={empty ? BADGES.map((badge) => ({ ...badge, isUnlocked: false, unlockedAt: null, pinned: null, ...(badge.hidden ? { title: null, description: null, conditionText: null, icon: 'pl/osiagniecie-tajne-zablokowane' } : {}) })) : BADGES}
          overview={empty ? { xp: 0, level: 1, nextLevelXp: 100, currentLevelProgressPercent: 0 } : { xp: HARNESS_EMPLOYEE.xp, level: HARNESS_EMPLOYEE.level, nextLevelXp: 450, currentLevelProgressPercent: 62 }}
          courses={empty ? [] : COURSES}
          activity={empty ? { items: [], nextCursor: null } : ACTIVITY}
          contentBase="/content"
          now={NOW}
        />
        <Card className="mt-8" data-testid="harness-leaderboard">
          <div className="flex items-center justify-between border-b border-border px-5 py-[18px]">
            <h2 className="text-lg font-bold tracking-[-0.01em]">Ranking organizacji</h2>
          </div>
          <LeaderboardTable leaderboard={LEADERBOARD} currentUserId="dev-me" />
        </Card>
      </PageContainer>
    </AppShell>
  );
}
