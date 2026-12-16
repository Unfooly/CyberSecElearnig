import { repeatClickers } from './dashboard-summary';
import {
  ActiveCampaign,
  ActiveRecipient,
  buildCalendar,
  buildRiskGroups,
  calendarMonthOffset,
  GroupFacts,
  ManagementFacts,
  managementStatus,
  ReportRow,
  recentReports,
  riskGroupMembers,
  thresholdCount,
} from './dashboard-insights';

const NOW = new Date('2026-12-10T12:00:00Z');
const DAY = 24 * 3_600_000;
const HOUR = 3_600_000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);
const user = (id: string, overrides: Partial<GroupFacts['users'][number]> = {}) => ({
  id,
  status: 'ACTIVE' as const,
  emailVerifiedAt: daysAgo(400),
  createdAt: daysAgo(400),
  ...overrides,
});
const click = (userId: string | null, campaignId: string, sentDaysAgo: number, clicked = true) => ({
  userId,
  campaignId,
  sentAt: daysAgo(sentDaysAgo),
  clickedAt: clicked ? new Date(daysAgo(sentDaysAgo).getTime() + 60_000) : null,
  reportedAt: null,
});

describe('grupy ryzyka (D-239)', () => {
  const clickFacts: GroupFacts = {
    users: ['first', 'old', 'repeat', 'sameTwice', 'oldAndNew', 'outside', 'notClicked'].map((id) => user(id)),
    clicks: [
      click('first', 'c1', 10),
      // Jedyne kliknięcie 120 dni temu - ani pierwsze (poza 90 dniami), ani powtórne.
      click('old', 'c1', 120),
      click('repeat', 'c1', 10),
      click('repeat', 'c2', 50),
      // Dwa wiersze tej samej kampanii - to jedna kampania (pierwsze kliknięcie).
      click('sameTwice', 'c3', 20),
      click('sameTwice', 'c3', 20),
      // Kliknięcie 150 dni temu + nowe 5 dni temu => powtórne, nie pierwsze.
      click('oldAndNew', 'c4', 150),
      click('oldAndNew', 'c5', 5),
      // Wysyłka 200 dni temu - poza oknem historii.
      click('outside', 'c6', 200),
      click('notClicked', 'c1', 10, false),
      // Usunięty pracownik (userId null) i osoba spoza listy kont - pomijani.
      click(null, 'c1', 10),
      click('stranger', 'c1', 10),
      // Kliknięcie bez daty wysyłki - jak w rekomendacji REPEAT_CLICKERS nie liczy się (okno po dacie wysyłki).
      { userId: 'notClicked', campaignId: 'c9', sentAt: null, clickedAt: daysAgo(2), reportedAt: null },
    ],
    assignments: [],
  };

  it('pierwsze kliknięcie: jedyna kliknięta kampania z 180 dni wysłana w ostatnich 90; powtórne: 2 RÓŻNE kampanie w 180 dniach', () => {
    const members = riskGroupMembers(clickFacts, NOW);
    expect([...members.FIRST_CLICK].sort()).toEqual(['first', 'sameTwice']);
    expect([...members.REPEAT_CLICK].sort()).toEqual(['oldAndNew', 'repeat']);
  });

  it('powtórne kliknięcie = ta sama podstawa co rekomendacja REPEAT_CLICKERS (liczby na ekranie się zgadzają)', () => {
    const recipients = clickFacts.clicks.filter((recipient) => recipient.userId !== 'stranger').map((recipient) => ({ ...recipient, submittedAt: null }));
    expect(riskGroupMembers(clickFacts, NOW).REPEAT_CLICK.size).toBe(repeatClickers(recipients, NOW).count);
  });

  it('opóźnienie widoczności: kliknięcie młodsze niż visibleUntil się nie liczy', () => {
    const facts: GroupFacts = {
      users: [user('fresh'), user('repeatFresh')],
      clicks: [
        { userId: 'fresh', campaignId: 'c1', sentAt: new Date(NOW.getTime() - 2 * HOUR), clickedAt: new Date(NOW.getTime() - 30 * 60_000), reportedAt: null },
        click('repeatFresh', 'c1', 10),
        { userId: 'repeatFresh', campaignId: 'c2', sentAt: new Date(NOW.getTime() - 2 * HOUR), clickedAt: new Date(NOW.getTime() - 10 * 60_000), reportedAt: null },
      ],
      assignments: [],
    };
    const delayed = riskGroupMembers(facts, NOW, new Date(NOW.getTime() - HOUR));
    expect([...delayed.FIRST_CLICK]).toEqual(['repeatFresh']);
    expect(delayed.REPEAT_CLICK.size).toBe(0);
    const immediate = riskGroupMembers(facts, NOW);
    expect([...immediate.FIRST_CLICK]).toEqual(['fresh']);
    expect([...immediate.REPEAT_CLICK]).toEqual(['repeatFresh']);
  });

  it('zaległe szkolenia: nieukończone aktywne obowiązkowe po terminie albo ze statusem OVERDUE; osoba liczona raz', () => {
    const facts: GroupFacts = {
      users: ['late', 'lateTwice', 'legacy', 'future', 'noDue', 'done'].map((id) => user(id)),
      clicks: [],
      assignments: [
        { userId: 'late', status: 'NOT_STARTED', dueDate: daysAgo(1) },
        { userId: 'lateTwice', status: 'IN_PROGRESS', dueDate: daysAgo(3) },
        { userId: 'lateTwice', status: 'NOT_STARTED', dueDate: daysAgo(30) },
        { userId: 'legacy', status: 'OVERDUE', dueDate: null },
        { userId: 'future', status: 'NOT_STARTED', dueDate: new Date(NOW.getTime() + DAY) },
        { userId: 'noDue', status: 'NOT_STARTED', dueDate: null },
        { userId: 'done', status: 'COMPLETED', dueDate: daysAgo(10) },
      ],
    };
    expect([...riskGroupMembers(facts, NOW).OVERDUE_TRAINING].sort()).toEqual(['late', 'lateTwice', 'legacy']);
  });

  it('nowi pracownicy: konto ACTIVE aktywowane w ostatnich 30 dniach (bez potwierdzenia e-maila - data utworzenia); zaproszenia pomijane', () => {
    const facts: GroupFacts = {
      users: [
        user('fresh', { emailVerifiedAt: daysAgo(2), createdAt: daysAgo(40) }),
        user('noVerify', { emailVerifiedAt: null, createdAt: daysAgo(29) }),
        user('edge', { emailVerifiedAt: daysAgo(30) }),
        user('old', { emailVerifiedAt: daysAgo(31), createdAt: daysAgo(5) }),
        user('invited', { status: 'INVITED', emailVerifiedAt: null, createdAt: daysAgo(1) }),
      ],
      clicks: [],
      assignments: [],
    };
    expect([...riskGroupMembers(facts, NOW).NEW_EMPLOYEES].sort()).toEqual(['fresh', 'noVerify']);
  });

  it('próg liczebności: 0 i od 3 - liczba, 1-2 => null; kierownictwo bez wskazanej ścieżki zarządu niedostępne bez liczby', () => {
    expect([0, 1, 2, 3, 10].map(thresholdCount)).toEqual([0, null, null, 3, 10]);
    const facts: GroupFacts = {
      users: ['a', 'b', 'c', 'd'].map((id) => user(id, { emailVerifiedAt: daysAgo(1) })),
      clicks: [click('a', 'c1', 5)],
      assignments: [],
    };
    expect(buildRiskGroups(4, facts, NOW, NOW, { boardPathSet: false, members: [] })).toEqual({
      people: 4,
      minCount: 3,
      groups: [
        { kind: 'FIRST_CLICK', available: true, unavailableReason: null, count: null },
        { kind: 'REPEAT_CLICK', available: true, unavailableReason: null, count: 0 },
        { kind: 'OVERDUE_TRAINING', available: true, unavailableReason: null, count: 0 },
        { kind: 'NEW_EMPLOYEES', available: true, unavailableReason: null, count: 4 },
        { kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_BOARD_PATH', count: null },
      ],
    });
  });
});

describe('kierownictwo bez ścieżki NIS2 (D-241)', () => {
  const facts: GroupFacts = { users: [], clicks: [], assignments: [] };
  const members = (completed: boolean[]) => completed.map((done, index) => ({ userId: `m${index}`, completed: done }));
  const row = (management: ManagementFacts) => buildRiskGroups(10, facts, NOW, NOW, management).groups.find((group) => group.kind === 'MANAGEMENT_NIS2');

  it('najpierw brak ścieżki zarządu (nawet przy oznaczonym kierownictwie), potem brak kierownictwa', () => {
    expect(row({ boardPathSet: false, members: members([false, false, false]) })).toEqual({
      kind: 'MANAGEMENT_NIS2',
      available: false,
      unavailableReason: 'NO_BOARD_PATH',
      count: null,
    });
    expect(row({ boardPathSet: true, members: [] })).toEqual({ kind: 'MANAGEMENT_NIS2', available: false, unavailableReason: 'NO_MANAGEMENT', count: null });
  });

  it('liczba = kierownictwo bez ukończonej ścieżki, z tym samym progiem co inne grupy (0 widoczne, 1-2 => null)', () => {
    expect(row({ boardPathSet: true, members: members([true, true]) })).toMatchObject({ available: true, count: 0 });
    expect(row({ boardPathSet: true, members: members([true, false, false]) })).toMatchObject({ available: true, count: null });
    expect(row({ boardPathSet: true, members: members([false, false, false, true]) })).toMatchObject({ available: true, count: 3 });
  });

  it('managementStatus: X z Y (ukończone z wszystkich); bez ścieżki - 0 ukończonych i pusta lista', () => {
    expect(managementStatus({ boardPathSet: true, members: members([true, false, true]) })).toEqual({
      unavailableReason: null,
      pending: new Set(['m1']),
      people: 3,
      completed: 2,
    });
    expect(managementStatus({ boardPathSet: false, members: members([true]) })).toEqual({ unavailableReason: 'NO_BOARD_PATH', pending: new Set(), people: 1, completed: 0 });
  });
});

describe('kalendarz symulacji (D-239)', () => {
  const campaign = (id: string, status: ActiveCampaign['status'], windowStart = NOW): ActiveCampaign => ({ id, name: `Kampania ${id}`, status, windowStart });
  const pending = (campaignId: string, scheduledAt: Date, departmentName: string | null = 'IT'): ActiveRecipient => ({ campaignId, scheduledAt, sentAt: null, failedAt: null, departmentName });
  const sentAt = (iso: string, clicked = false) => ({ sentAt: new Date(iso), clickedAt: clicked ? new Date(iso) : null });

  it('wszystkie dni miesiąca w strefie; dzień z kliknięciem od 3 wysłanych, bez kliknięć, poniżej 3 - neutralny; próg w odpowiedzi', () => {
    const calendar = buildCalendar({
      now: NOW,
      timeZone: 'Europe/Warsaw',
      sent: [
        sentAt('2026-12-02T09:00:00Z', true),
        sentAt('2026-12-02T09:00:00Z'),
        sentAt('2026-12-02T10:00:00Z'),
        sentAt('2026-12-03T09:00:00Z'),
        sentAt('2026-12-03T09:00:00Z'),
        sentAt('2026-12-03T09:00:00Z'),
        // Dwie wiadomości, jedna kliknięta - za mało osób, bez informacji o kliknięciu.
        sentAt('2026-12-04T09:00:00Z', true),
        sentAt('2026-12-04T09:00:00Z'),
      ],
      campaigns: [],
      recipients: [],
    });
    expect(calendar.month).toBe('2026-12');
    expect(calendar.today).toBe('2026-12-10');
    expect(calendar.minCount).toBe(3);
    expect(calendar.days).toHaveLength(31);
    expect(calendar.days[0]).toEqual({ date: '2026-12-01', sent: null, scheduled: false });
    expect(calendar.days.slice(1, 4).map((day) => day.sent)).toEqual(['CLICKS', 'NO_CLICKS', 'NEUTRAL']);
    expect(calendar.nextCampaign).toBeNull();
  });

  it('opóźnienie widoczności: kliknięcie po visibleUntil nie zmienia dnia na „były kliknięcia”', () => {
    const sent = [0, 1, 2].map(() => ({ sentAt: new Date(NOW.getTime() - 2 * HOUR), clickedAt: null as Date | null }));
    sent[0].clickedAt = new Date(NOW.getTime() - 20 * 60_000);
    const delayed = buildCalendar({ now: NOW, timeZone: 'Europe/Warsaw', visibleUntil: new Date(NOW.getTime() - HOUR), sent, campaigns: [], recipients: [] });
    expect(delayed.days[9].sent).toBe('NO_CLICKS');
    expect(buildCalendar({ now: NOW, timeZone: 'Europe/Warsaw', sent, campaigns: [], recipients: [] }).days[9].sent).toBe('CLICKS');
  });

  it('granice miesiąca wg strefy organizacji: 30.11 23:30 UTC to 1 grudnia w Warszawie, 31.12 23:30 UTC to już styczeń', () => {
    const sent = [sentAt('2026-11-30T23:30:00Z'), sentAt('2026-11-30T23:30:00Z'), sentAt('2026-11-30T23:30:00Z'), sentAt('2026-12-31T23:30:00Z')];
    const warsaw = buildCalendar({ now: NOW, timeZone: 'Europe/Warsaw', sent, campaigns: [], recipients: [] });
    expect(warsaw.days[0].sent).toBe('NO_CLICKS');
    expect(warsaw.days[30].sent).toBeNull();
    const utc = buildCalendar({ now: NOW, timeZone: 'UTC', sent, campaigns: [], recipients: [] });
    expect(utc.days[0].sent).toBeNull();
    expect(utc.days[30].sent).toBe('NEUTRAL');
    // Początek grudnia w Warszawie, a w UTC jeszcze listopad: miesiąc kalendarza to grudzień.
    expect(buildCalendar({ now: new Date('2026-11-30T23:30:00Z'), timeZone: 'Europe/Warsaw', sent: [], campaigns: [], recipients: [] }).month).toBe('2026-12');
  });

  it('inny miesiąc (D-350): wysyłki i plan tylko z tego miesiąca, „dziś” i najbliższa kampania bez zmian; przejście roku', () => {
    const base = {
      now: NOW,
      timeZone: 'Europe/Warsaw',
      sent: [0, 1, 2].map(() => sentAt('2026-11-12T09:00:00Z', true)),
      campaigns: [campaign('s', 'SCHEDULED')],
      recipients: [pending('s', new Date('2027-01-05T08:00:00Z'))],
    };
    const november = buildCalendar({ ...base, monthOffset: -1 });
    expect(november.month).toBe('2026-11');
    expect(november.today).toBe('2026-12-10');
    expect(november.days).toHaveLength(30);
    expect(november.days[11]).toEqual({ date: '2026-11-12', sent: 'CLICKS', scheduled: false });
    expect(november.days.some((day) => day.scheduled)).toBe(false);
    const january = buildCalendar({ ...base, monthOffset: 1 });
    expect(january.month).toBe('2027-01');
    expect(january.days.filter((day) => day.scheduled).map((day) => day.date)).toEqual(['2027-01-05']);
    expect(january.days.some((day) => day.sent)).toBe(false);
    expect(january.nextCampaign).toEqual(november.nextCampaign);
    expect(january.nextCampaign?.sendAt).toBe('2027-01-05T08:00:00.000Z');
  });

  it('odległość miesiąca od bieżącego w strefie organizacji (D-350)', () => {
    expect(['2026-12', '2026-11', '2027-01', '2025-12'].map((month) => calendarMonthOffset(month, NOW, 'Europe/Warsaw'))).toEqual([0, -1, 1, -12]);
    // 31.12 23:30 UTC w Warszawie to już styczeń.
    const newYear = new Date('2026-12-31T23:30:00Z');
    expect(calendarMonthOffset('2027-01', newYear, 'Europe/Warsaw')).toBe(0);
    expect(calendarMonthOffset('2027-01', newYear, 'UTC')).toBe(1);
  });

  it('zaplanowane: niewysłane wiadomości kampanii SCHEDULED/RUNNING od dzisiejszej północy; wysłane, nieudane, przeszłe i zakończone - nie', () => {
    const calendar = buildCalendar({
      now: NOW,
      timeZone: 'Europe/Warsaw',
      sent: [],
      campaigns: [campaign('s', 'SCHEDULED'), campaign('r', 'RUNNING'), campaign('done', 'COMPLETED'), campaign('empty', 'SCHEDULED', new Date('2026-12-20T08:00:00Z'))],
      recipients: [
        pending('s', new Date('2026-12-15T08:00:00Z')),
        pending('r', new Date('2026-12-12T08:00:00Z')),
        // Dziś rano (przed now) - wciąż „dziś”, więc zaplanowane.
        pending('r', new Date('2026-12-10T06:00:00Z')),
        // Wczoraj, niewysłane (zaległość kolejki) - nie.
        pending('r', new Date('2026-12-09T08:00:00Z')),
        { ...pending('r', new Date('2026-12-11T08:00:00Z')), sentAt: new Date('2026-12-11T08:00:00Z') },
        { ...pending('r', new Date('2026-12-13T08:00:00Z')), failedAt: new Date('2026-12-13T08:00:00Z') },
        pending('done', new Date('2026-12-14T08:00:00Z')),
        // Następny miesiąc - poza kalendarzem.
        pending('s', new Date('2027-01-05T08:00:00Z')),
      ],
    });
    const scheduled = calendar.days.filter((day) => day.scheduled).map((day) => day.date);
    expect(scheduled).toEqual(['2026-12-10', '2026-12-12', '2026-12-15', '2026-12-20']);
  });

  it('najbliższa kampania: najwcześniejsza przyszła wysyłka; działy z migawek (do 3 + ile innych), liczba odbiorców', () => {
    const calendar = buildCalendar({
      now: NOW,
      timeZone: 'Europe/Warsaw',
      sent: [],
      campaigns: [campaign('later', 'SCHEDULED'), campaign('soon', 'RUNNING')],
      recipients: [
        pending('later', new Date('2026-12-20T08:00:00Z')),
        // Przeszła niewysłana wiadomość nie jest „najbliższą wysyłką”.
        pending('later', new Date('2026-12-01T08:00:00Z')),
        { ...pending('soon', new Date('2026-12-09T08:00:00Z'), 'Finanse'), sentAt: new Date('2026-12-09T08:00:00Z') },
        pending('soon', new Date('2026-12-14T08:00:00Z'), 'Sprzedaż'),
        pending('soon', new Date('2026-12-14T09:00:00Z'), 'HR'),
        pending('soon', new Date('2026-12-16T09:00:00Z'), 'Zarząd'),
        pending('soon', new Date('2026-12-16T09:00:00Z'), 'HR'),
        pending('soon', new Date('2026-12-16T09:00:00Z'), null),
      ],
    });
    expect(calendar.nextCampaign).toEqual({
      campaignId: 'soon',
      name: 'Kampania soon',
      sendAt: '2026-12-14T08:00:00.000Z',
      departments: ['Finanse', 'HR', 'Sprzedaż'],
      moreDepartments: 1,
      withoutDepartment: true,
      people: 6,
    });
  });
});

describe('zgłoszenia od zespołu (D-239)', () => {
  const report = (id: string, overrides: Partial<ReportRow> = {}): ReportRow => ({
    id,
    status: 'NEW',
    subject: `Temat ${id}`,
    contentPurgedAt: null,
    createdAt: daysAgo(1),
    ...overrides,
  });

  it('statusy, temat po retencji, 4 najnowsze; bez działu i danych zgłaszającego', () => {
    const rows = recentReports([
      report('old', { createdAt: daysAgo(20) }),
      report('review', { status: 'IN_REVIEW', createdAt: daysAgo(1) }),
      report('purged', { status: 'THREAT', subject: 'zostało w bazie?', contentPurgedAt: daysAgo(2), createdAt: daysAgo(2) }),
      report('safe', { status: 'SAFE', createdAt: daysAgo(3) }),
      report('empty', { subject: '  ', createdAt: daysAgo(4) }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(['review', 'purged', 'safe', 'empty']);
    expect(rows[0]).toEqual({ id: 'review', subject: 'Temat review', contentPurged: false, createdAt: daysAgo(1).toISOString(), status: 'TO_REVIEW' });
    expect(rows[1]).toMatchObject({ status: 'THREAT', subject: null, contentPurged: true });
    expect(rows[2].status).toBe('SAFE');
    expect(rows[3].subject).toBeNull();
    expect(Object.keys(rows[0]).sort()).toEqual(['contentPurged', 'createdAt', 'id', 'status', 'subject']);
  });

  it('długi temat skrócony do 120 znaków', () => {
    const [row] = recentReports([report('long', { subject: 'x'.repeat(300) })]);
    expect(row.subject).toHaveLength(120);
    expect(row.subject?.endsWith('…')).toBe(true);
  });
});
