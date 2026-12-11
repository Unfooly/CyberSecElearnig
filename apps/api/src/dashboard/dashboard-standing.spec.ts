import { ACHIEVEMENT_CODES } from '../gamification/gamification.constants';
import {
  buildCompliance,
  buildLeague,
  campaignEvidence,
  complianceCoverage,
  managementCoverage,
  managementEvidenceRows,
  personName,
  quarterRange,
  SCORE_BASED_ACHIEVEMENTS,
} from './dashboard-standing';

const TZ = 'Europe/Warsaw';
const NOW = new Date('2026-12-10T12:00:00Z');

describe('kwartał w strefie organizacji (D-240)', () => {
  it('Q4: od 1 października do 1 stycznia (północ w Warszawie, CEST -> CET)', () => {
    const q = quarterRange(NOW, TZ);
    expect(q).toEqual({ from: new Date('2026-09-30T22:00:00Z'), to: new Date('2026-12-31T23:00:00Z'), label: 'Q4', year: 2026 });
  });

  it('granica Q4 -> Q1: 31.12 23:30 UTC to już 1 stycznia w Warszawie (Q1 nowego roku)', () => {
    expect(quarterRange(new Date('2026-12-31T22:59:59Z'), TZ)).toMatchObject({ label: 'Q4', year: 2026 });
    const q1 = quarterRange(new Date('2026-12-31T23:30:00Z'), TZ);
    expect(q1).toEqual({ from: new Date('2026-12-31T23:00:00Z'), to: new Date('2027-03-31T22:00:00Z'), label: 'Q1', year: 2027 });
  });

  it('pozostałe kwartały: 1 kwietnia (Q2) i 30 września (Q3)', () => {
    expect(quarterRange(new Date('2026-04-01T08:00:00Z'), TZ)).toMatchObject({ label: 'Q2', from: new Date('2026-03-31T22:00:00Z'), to: new Date('2026-06-30T22:00:00Z') });
    expect(quarterRange(new Date('2026-09-30T21:00:00Z'), TZ)).toMatchObject({ label: 'Q3', to: new Date('2026-09-30T22:00:00Z') });
  });
});

describe('liga działów (D-240)', () => {
  const members = (department: string, count: number) => Array.from({ length: count }, (_, index) => ({ id: `${department}-${index}`, departmentId: department }));
  const departments = [
    { id: 'big', name: 'Sprzedaż' },
    { id: 'small', name: 'IT' },
    { id: 'tiny', name: 'Zarząd' },
  ];
  const completions = (department: string, count: number) => Array.from({ length: count }, (_, index) => ({ userId: `${department}-${index}` }));
  const input = {
    now: NOW,
    timeZone: TZ,
    enabled: true,
    members: [...members('big', 10), ...members('small', 5), ...members('tiny', 3), { id: 'nodept', departmentId: null }],
    departments,
    // Sprzedaż: 7 ukończeń (700 pkt) / 10 osób = 70; IT: 5 ukończeń (500 pkt) / 5 osób = 100 - mniejszy łączny wynik, wyższy na osobę.
    completions: [...completions('big', 7), ...completions('small', 5), ...completions('tiny', 3), { userId: 'nodept' }],
    badges: [
      { code: ACHIEVEMENT_CODES.FIRST_CASE_CLOSED, secret: false },
      { code: ACHIEVEMENT_CODES.CURIOUS_DETECTIVE, secret: true },
      // Zależne od wyniku - poza kafelkami.
      { code: ACHIEVEMENT_CODES.FLAWLESS_CASE, secret: false },
      { code: ACHIEVEMENT_CODES.DEAD_AIR, secret: true },
    ],
  };

  it('100 pkt za każde ukończenie, ranking NA OSOBĘ: mniejszy dział z wyższą średnią przed większym; działy poniżej 5 osób poza ligą', () => {
    const league = buildLeague(input);
    expect(league.departments).toEqual([
      { departmentId: 'small', name: 'IT', people: 5, pointsPerPerson: 100 },
      { departmentId: 'big', name: 'Sprzedaż', people: 10, pointsPerPerson: 70 },
    ]);
    expect(league).toMatchObject({ enabled: true, minDepartmentSize: 5, minDepartments: 2, quarter: { label: 'Q4', year: 2026 } });
    expect(JSON.stringify(league)).not.toMatch(/big-|small-|nodept/);
  });

  it('liczba ukończeń na osobę (`count`, z groupBy - B-227) daje ten sam wynik co wpis na każde ukończenie', () => {
    const perUser = [
      { userId: 'big-0', count: 4 },
      { userId: 'big-1', count: 3 },
      { userId: 'small-0', count: 5 },
      { userId: 'tiny-0', count: 3 },
      { userId: 'nodept', count: 1 },
    ];
    expect(buildLeague({ ...input, completions: perUser }).departments).toEqual(buildLeague(input).departments);
    // Konto spoza `members` (operator platformy, nieaktywne) z wieloma ukończeniami nie dostaje punktów.
    expect(buildLeague({ ...input, completions: [...perUser, { userId: 'operator-x', count: 50 }] }).departments).toEqual(buildLeague(input).departments);
  });

  it('osiągnięcia nie dają punktów; kafelki bez osiągnięć zależnych od wyniku; serii nie ma w danych', () => {
    const league = buildLeague(input);
    expect(league.totals).toEqual({ achievements: 2, easterEggs: 1, streaks: null });
    expect(buildLeague({ ...input, badges: [] }).departments).toEqual(league.departments);
  });

  it('lista osiągnięć zależnych od wyniku obejmuje wszystkie warunki z wynikiem albo oceną przebiegu (achievements.ts)', () => {
    expect([...SCORE_BASED_ACHIEVEMENTS].sort()).toEqual(
      [ACHIEVEMENT_CODES.FLAWLESS_CASE, ACHIEVEMENT_CODES.FULL_TRANSCRIPT, ACHIEVEMENT_CODES.ASK_IT_FIRST, ACHIEVEMENT_CODES.PERFECT_PITCH, ACHIEVEMENT_CODES.DEAD_AIR, 'PERFECT_SCORE'].sort(),
    );
    // Za ukończenie, postęp i easter eggi - zostają.
    for (const code of [ACHIEVEMENT_CODES.FIRST_CASE_CLOSED, ACHIEVEMENT_CODES.THREE_CASES, ACHIEVEMENT_CODES.ALL_CASES, ACHIEVEMENT_CODES.CURIOUS_DETECTIVE, ACHIEVEMENT_CODES.OFF_THE_RECORD]) {
      expect(SCORE_BASED_ACHIEVEMENTS).not.toContain(code);
    }
  });

  it('kompletność: każdy kod z ACHIEVEMENT_CODES jest świadomie sklasyfikowany (nowe osiągnięcie wywala test, zanim przywróci przeciek wyniku)', () => {
    // Niezależne od wyniku: ukończenie, postęp, easter eggi. Nowy kod trzeba dopisać tu ALBO do SCORE_BASED_ACHIEVEMENTS (D-240).
    const scoreIndependent: string[] = [
      ACHIEVEMENT_CODES.FIRST_CASE_CLOSED,
      ACHIEVEMENT_CODES.THREE_CASES,
      ACHIEVEMENT_CODES.ALL_CASES,
      ACHIEVEMENT_CODES.CURIOUS_DETECTIVE,
      ACHIEVEMENT_CODES.OFF_THE_RECORD,
    ];
    const unclassified = Object.values(ACHIEVEMENT_CODES).filter(
      (code) => !SCORE_BASED_ACHIEVEMENTS.includes(code) && !scoreIndependent.includes(code),
    );
    expect(unclassified).toEqual([]);
  });

  it('remis - alfabetycznie; zaokrąglenie średniej', () => {
    const league = buildLeague({ ...input, members: [...members('big', 6), ...members('small', 6)], completions: [{ userId: 'big-0' }, { userId: 'small-0' }] });
    expect(league.departments.map((row) => [row.name, row.pointsPerPerson])).toEqual([
      ['IT', 17],
      ['Sprzedaż', 17],
    ]);
  });

  it('mniej niż 2 działy od 5 osób => pusta liga (karta wyjaśnia, kiedy się pojawi)', () => {
    const league = buildLeague({ ...input, members: [...members('big', 10), ...members('small', 4)] });
    expect(league.departments).toEqual([]);
    expect(league.totals.achievements).toBe(2);
  });

  it('ranking wyłączony w ustawieniach => bez działów (liczby organizacji zostają)', () => {
    const league = buildLeague({ ...input, enabled: false });
    expect(league.enabled).toBe(false);
    expect(league.departments).toEqual([]);
    expect(league.totals).toEqual({ achievements: 2, easterEggs: 1, streaks: null });
  });

  it('osoby spoza zakresu (nieaktywne, operatorzy - brak w members) nie dają punktów', () => {
    const league = buildLeague({ ...input, completions: [...input.completions, { userId: 'invited-x' }] });
    expect(league.departments.find((row) => row.departmentId === 'big')?.pointsPerPerson).toBe(70);
  });
});

describe('zgodność i audyt (D-240)', () => {
  it('pokryta osoba = co najmniej jedno aktywne obowiązkowe i wszystkie ukończone; bez obowiązkowych - niepokryta', () => {
    const coverage = complianceCoverage(
      ['a', 'b', 'c', 'd'],
      [
        { userId: 'a', status: 'COMPLETED' },
        { userId: 'a', status: 'COMPLETED' },
        { userId: 'b', status: 'COMPLETED' },
        { userId: 'b', status: 'IN_PROGRESS' },
        { userId: 'c', status: 'OVERDUE' },
        // Spoza zakresu (np. operator platformy, zaproszony) - ignorowane.
        { userId: 'x', status: 'COMPLETED' },
      ],
    );
    expect(coverage).toEqual({ scopePeople: 4, covered: 1, rate: 25 });
  });

  it('procent w dół: 100% tylko przy wszystkich (199 z 200 => 99%, 2 z 3 => 66%)', () => {
    const scope = Array.from({ length: 200 }, (_, index) => `u${index}`);
    const done = scope.map((userId, index) => ({ userId, status: index === 0 ? ('IN_PROGRESS' as const) : ('COMPLETED' as const) }));
    expect(complianceCoverage(scope, done).rate).toBe(99);
    expect(complianceCoverage(['a', 'b', 'c'], [{ userId: 'a', status: 'COMPLETED' }, { userId: 'b', status: 'COMPLETED' }]).rate).toBe(66);
    expect(complianceCoverage(['a'], [{ userId: 'a', status: 'COMPLETED' }]).rate).toBe(100);
  });

  it('pusty zakres => rate null; ten sam procent dla każdej normy w kolejności kafelków', () => {
    expect(complianceCoverage([], [])).toEqual({ scopePeople: 0, covered: 0, rate: null });
    const compliance = buildCompliance({ scopePeople: 3, covered: 2, rate: 66 }, { boardPath: null, people: 0, completed: 0 });
    expect(compliance.norms).toEqual([
      { code: 'NIS2', rate: 66 },
      { code: 'RODO', rate: 66 },
      { code: 'ISO27001', rate: 66 },
      { code: 'DORA', rate: 66 },
      { code: 'INTERNAL', rate: 66 },
    ]);
    // Linia kierownictwa przechodzi bez zmian.
    expect(compliance.management).toEqual({ boardPath: null, people: 0, completed: 0 });
  });

  it('kierownictwo (D-241): X z Y osób z ukończoną ścieżką zarządu; bez ścieżki X = 0', () => {
    const facts = { boardPathSet: true, members: [{ userId: 'a', completed: true }, { userId: 'b', completed: false }, { userId: 'c', completed: true }] };
    expect(managementCoverage({ id: 'p', name: 'NIS2' }, facts)).toEqual({ boardPath: { id: 'p', name: 'NIS2' }, people: 3, completed: 2 });
    expect(managementCoverage(null, { ...facts, boardPathSet: false })).toEqual({ boardPath: null, people: 3, completed: 0 });
    expect(buildCompliance({ scopePeople: 1, covered: 1, rate: 100 }, { boardPath: null, people: 2, completed: 0 }).management.people).toBe(2);
  });

  it('pakiet dowodów - kierownictwo (D-241): numer certyfikatu i data albo brak; e-mail tylko zamiast imienia i nazwiska', () => {
    const member = { userId: 'x', email: 'a@b.test', departmentName: 'Zarząd', completedAt: null, certificateNumber: null };
    expect(
      managementEvidenceRows([
        { ...member, firstName: 'Jan', lastName: 'Kowal', completedAt: new Date('2026-11-20T09:00:00Z'), certificateNumber: 'UNF-2026-ABCDEFGH' },
        { ...member, firstName: null, lastName: null },
      ]),
    ).toEqual([
      { name: 'Jan Kowal', departmentName: 'Zarząd', certificateNumber: 'UNF-2026-ABCDEFGH', completedAt: '2026-11-20T09:00:00.000Z' },
      { name: 'a@b.test', departmentName: 'Zarząd', certificateNumber: null, completedAt: null },
    ]);
  });
});

describe('pakiet dowodów: kampanie (D-240)', () => {
  const campaign = { id: 'c1', name: 'Kurier', windowStart: new Date('2026-11-02T08:00:00Z'), windowEnd: new Date('2026-11-05T08:00:00Z') };

  it('od 3 dostarczonych: % kliknięć, wpisanych danych i zgłoszeń (jedno miejsce po przecinku)', () => {
    expect(campaignEvidence(campaign, { delivered: 3, clicked: 1, submitted: 1, reported: 1 })).toEqual({
      campaignId: 'c1',
      name: 'Kurier',
      windowStart: '2026-11-02T08:00:00.000Z',
      windowEnd: '2026-11-05T08:00:00.000Z',
      delivered: 3,
      clickRate: 33.3,
      submitRate: 33.3,
      reportRate: 33.3,
    });
  });

  it('poniżej 3 dostarczonych - bez liczby i wskaźników; 0 dostarczonych - kampania pomijana', () => {
    expect(campaignEvidence(campaign, { delivered: 2, clicked: 1, submitted: 0, reported: 0 })).toMatchObject({ delivered: null, clickRate: null, submitRate: null, reportRate: null });
    expect(campaignEvidence(campaign, { delivered: 0, clicked: 0, submitted: 0, reported: 0 })).toBeNull();
  });

  it('imię i nazwisko, e-mail tylko zamiast nich', () => {
    expect(personName({ email: 'a@b.pl', firstName: 'Ola', lastName: 'Nowak' })).toBe('Ola Nowak');
    expect(personName({ email: 'a@b.pl', firstName: null, lastName: null })).toBe('a@b.pl');
  });
});
