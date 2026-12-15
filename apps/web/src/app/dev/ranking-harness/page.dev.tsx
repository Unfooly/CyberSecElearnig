import { notFound } from 'next/navigation';
import { Role } from '@cyberszkolo/shared';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import type { DepartmentLeaderboard, Leaderboard, LeaderboardEntry } from '@/lib/gamification-types';
import RankingView from '../../courses/ranking/_components/RankingView';
import { HARNESS_EMPLOYEE } from '../harness-org';

// Podgląd strony „Ranking” (D-310, D-346) bez backendu i logowania - WYŁĄCZNIE do scripts/layout-check.mjs (sekcja `ranking`), zrzutów i
// ręcznego podglądu; plik `.dev.tsx` istnieje w routingu tylko z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony. Dane jak z
// GET /gamification/leaderboard i /gamification/departments. `?state=`: domyślnie „Ty” na 34. miejscu (poza dwudziestką), `leader` -
// „Ty” na 1. miejscu z serią (jak na makiecie), `tie` - remis na 2. miejscu, `empty` - tydzień bez XP, `unavailable` - organizacja
// poniżej 5 osób (ranking osób i liga działów niedostępne).
const PINNED = [
  { code: 'flawless-case', title: 'Moduł bez skazy', icon: 'pl/osiagniecie-perfekcyjne-sledztwo', rank: 'LEGENDARY' as const },
  { code: 'curious-detective', title: 'Ciekawski detektyw', icon: 'pl/osiagniecie-ciekawski-detektyw-4409e316', rank: 'SECRET' as const },
  { code: 'first-case-closed', title: 'Pierwszy moduł ukończony', icon: 'pl/osiagniecie-pierwsza-sprawa', rank: 'MILESTONE' as const },
];
// Zmyślone osoby; długie nazwiska i dział sprawdzają łamanie tekstu w kartach i tabeli.
const PEOPLE: [string, string, string | null][] = [
  ['Katarzyna', 'Wiśniewska', 'Księgowość'],
  ['Bartłomiej', 'Konstantynowicz', 'Obsługa klienta'],
  ['Anna', 'Nowak', 'Sprzedaż'],
  ['Jan', 'Rutkowski', 'Obsługa klienta'],
  ['Małgorzata', 'Kwiatkowska-Zawadzka', 'Obsługa klienta'],
  ['Piotr', 'Sikora', 'Sprzedaż'],
  ['Zofia', 'Dudek', 'IT'],
  ['Krzysztof', 'Kaczmarek', null],
  ['Ewa', 'Górska', 'Obsługa klienta'],
  ['Tomasz', 'Baran', 'Sprzedaż'],
  ['Maria', 'Lis', 'IT'],
  ['Paweł', 'Mazur', 'Księgowość'],
  ['Agnieszka', 'Krawczyk', 'IT'],
  ['Michał', 'Zając', 'Sprzedaż'],
  ['Joanna', 'Pawlak', null],
  ['Łukasz', 'Walczak', 'Obsługa klienta'],
  ['Monika', 'Stępień', 'Sprzedaż'],
  ['Marcin', 'Jabłoński', 'IT'],
  ['Beata', 'Wróbel', 'Księgowość'],
  ['Grzegorz', 'Adamski', 'Sprzedaż'],
];
const person = (index: number, [firstName, lastName, department]: [string, string, string | null]): LeaderboardEntry => ({
  rank: index + 1,
  userId: `dev-${index + 1}`,
  firstName,
  lastName,
  lastInitial: lastName[0],
  avatarUrl: index % 4 === 0 ? 'fox' : null,
  level: Math.max(1, 14 - Math.floor(index / 2)),
  xp: 17250 - index * 820,
  modules: { completed: Math.max(0, 8 - Math.floor(index / 3)), total: 8 },
  pinned: PINNED.slice(0, 3 - (index % 4)),
  department,
});
const ME: LeaderboardEntry = {
  rank: 34,
  userId: 'dev-me',
  firstName: HARNESS_EMPLOYEE.firstName,
  lastName: 'Wilczek',
  lastInitial: HARNESS_EMPLOYEE.lastInitial,
  avatarUrl: null,
  level: HARNESS_EMPLOYEE.level,
  xp: HARNESS_EMPLOYEE.xp,
  modules: { completed: 1, total: 8 },
  pinned: [PINNED[2], PINNED[0]],
  department: 'IT',
};
const DEPARTMENTS = ['IT', 'Księgowość', 'Obsługa klienta', 'Sprzedaż'].map((name, index) => ({ id: `dev-dept-${index}`, name }));

function leaderboardFor(state: string | undefined): Leaderboard {
  if (state === 'unavailable') return { enabled: true, available: false, total: 0, departments: [], top: [], me: null };
  const base = { enabled: true, available: true, total: 42, departments: DEPARTMENTS };
  if (state === 'empty') return { ...base, top: [], me: null };
  const top = PEOPLE.map((entry, index) => person(index, entry));
  if (state === 'leader') {
    const me: LeaderboardEntry = { ...ME, rank: 1, level: 13, xp: 18900, avatarUrl: 'fox', modules: { completed: 3, total: 8 } };
    return { ...base, top: [me, ...top.slice(0, 19).map((entry, index) => ({ ...entry, rank: index + 2 }))], me };
  }
  if (state === 'tie') return { ...base, top: top.map((entry, index) => (index === 2 ? { ...entry, xp: top[1].xp, rank: 2 } : entry)), me: ME };
  return { ...base, top, me: ME };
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
  const { state } = searchParams;
  const unavailable = state === 'unavailable';
  return (
    <AppShell userEmail={HARNESS_EMPLOYEE.email} role={Role.EMPLOYEE} navPreview={HARNESS_EMPLOYEE.nav} currentPath="/courses/ranking">
      <PageContainer size="wide">
        <RankingView
          leaderboard={leaderboardFor(state)}
          currentUserId="dev-me"
          quarter={unavailable ? EMPTY_LEAGUE('quarter') : QUARTER}
          all={unavailable ? EMPTY_LEAGUE('all') : ALL}
          filter={{ period: state === 'empty' ? 'week' : 'all', departmentId: null }}
          streak={4}
        />
      </PageContainer>
    </AppShell>
  );
}
