import { notFound } from 'next/navigation';
import { Role } from '@cyberszkolo/shared';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import type { DepartmentLeaderboard, Leaderboard, LeaderboardEntry } from '@/lib/gamification-types';
import RankingView from '../../courses/ranking/_components/RankingView';
import { HARNESS_EMPLOYEE } from '../harness-org';

// Podgląd strony „Ranking” (D-310) bez backendu i logowania - WYŁĄCZNIE do scripts/layout-check.mjs (sekcja `ranking`), zrzutów i
// ręcznego podglądu; plik `.dev.tsx` istnieje w routingu tylko z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony. Dane jak z
// GET /gamification/leaderboard i /gamification/departments. `?state=`: domyślnie „Ty” na 14. miejscu (poza dziesiątką), `podium` -
// „Ty” na 3. miejscu, `tie` - remis na 2. miejscu, `unavailable` - organizacja poniżej 5 osób (ranking osób i liga działów niedostępne).
const PINNED = [
  { code: 'flawless-case', title: 'Moduł bez skazy', icon: 'pl/osiagniecie-perfekcyjne-sledztwo', rank: 'LEGENDARY' as const },
  { code: 'curious-detective', title: 'Ciekawski detektyw', icon: 'pl/osiagniecie-ciekawski-detektyw-4409e316', rank: 'SECRET' as const },
  { code: 'first-case-closed', title: 'Pierwszy moduł ukończony', icon: 'pl/osiagniecie-pierwsza-sprawa', rank: 'MILESTONE' as const },
];
const PEOPLE: [string, string, string | null][] = [
  ['Katarzyna', 'W', 'Księgowość'],
  ['Bartłomiej', 'K', 'Obsługa klienta'],
  ['Anna', 'N', 'Sprzedaż'],
  ['Jan', 'R', 'Obsługa klienta'],
  ['Małgorzata', 'K', 'Obsługa klienta'],
  ['Piotr', 'S', 'Sprzedaż'],
  ['Zofia', 'D', 'IT'],
  ['Krzysztof', 'K', null],
  ['Ewa', 'G', 'Obsługa klienta'],
  ['Tomasz', 'B', 'Sprzedaż'],
];
const person = (index: number, [firstName, lastInitial, department]: [string, string, string | null], xp: number, rank = index + 1): LeaderboardEntry => ({
  rank,
  userId: `dev-${index + 1}`,
  firstName,
  lastInitial,
  avatarUrl: index % 4 === 0 ? 'fox' : null,
  level: 14 - Math.floor(index / 2),
  xp,
  pinned: PINNED.slice(0, 3 - (index % 4)),
  department,
});
const ME_BASE = {
  userId: 'dev-me',
  firstName: HARNESS_EMPLOYEE.firstName,
  lastInitial: HARNESS_EMPLOYEE.lastInitial,
  avatarUrl: null,
  pinned: [PINNED[2], PINNED[0]],
  department: 'IT',
};

function leaderboardFor(state: string | undefined): Leaderboard {
  if (state === 'unavailable') return { enabled: true, available: false, top: [], me: null };
  const top = PEOPLE.map((entry, index) => person(index, entry, 17250 - index * 820));
  if (state === 'podium') {
    const me: LeaderboardEntry = { ...ME_BASE, rank: 3, level: 13, xp: 15700 };
    const withMe = [...top.slice(0, 2), me, ...top.slice(2, 9).map((entry, index) => ({ ...entry, rank: index + 4 }))];
    return { enabled: true, available: true, top: withMe, me };
  }
  if (state === 'tie') {
    const tied = top.map((entry, index) => (index === 2 ? { ...entry, xp: top[1].xp, rank: 2 } : entry));
    const me: LeaderboardEntry = { ...ME_BASE, rank: 14, level: HARNESS_EMPLOYEE.level, xp: HARNESS_EMPLOYEE.xp };
    return { enabled: true, available: true, top: tied, me };
  }
  const me: LeaderboardEntry = { ...ME_BASE, rank: 14, level: HARNESS_EMPLOYEE.level, xp: HARNESS_EMPLOYEE.xp };
  return { enabled: true, available: true, top, me };
}

const league = (period: 'quarter' | 'all', rows: [string, number, number][]): DepartmentLeaderboard => ({
  enabled: true,
  period,
  quarter: { label: 'Q4', year: 2026 },
  departments: rows.map(([name, people, pointsPerPerson]) => ({ name, people, pointsPerPerson, mine: name === 'IT' })),
});
const QUARTER = league('quarter', [
  ['Księgowość', 5, 300],
  ['Obsługa klienta', 12, 250],
  ['IT', 7, 243],
  ['Sprzedaż', 9, 189],
]);
const ALL = league('all', [
  ['Obsługa klienta', 12, 1175],
  ['IT', 7, 1043],
  ['Księgowość', 5, 980],
  ['Sprzedaż', 9, 711],
]);
const EMPTY_LEAGUE = (period: 'quarter' | 'all'): DepartmentLeaderboard => ({ ...league(period, []), departments: [] });

export default function RankingHarnessPage({ searchParams = {} }: { searchParams?: { state?: string } }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  const unavailable = searchParams.state === 'unavailable';
  return (
    <AppShell userEmail={HARNESS_EMPLOYEE.email} role={Role.EMPLOYEE} navPreview={HARNESS_EMPLOYEE.nav} currentPath="/courses/ranking">
      <PageContainer size="wide">
        <PageHeader title="Ranking" subtitle="Najaktywniejsi pracownicy i średnie wyniki działów." info="Pierwsza dziesiątka organizacji i Twoje miejsce." />
        <RankingView
          leaderboard={leaderboardFor(searchParams.state)}
          currentUserId="dev-me"
          quarter={unavailable ? EMPTY_LEAGUE('quarter') : QUARTER}
          all={unavailable ? EMPTY_LEAGUE('all') : ALL}
        />
      </PageContainer>
    </AppShell>
  );
}
