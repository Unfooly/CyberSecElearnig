import {
  ACTIVE_GAP_LIMIT_MINUTES,
  activeLearningMinutes,
  learningMinutesByCourse,
  LearningTimeRow,
  activeUsersAt,
  buildSummary,
  DAY_MS,
  hardestCandidates,
  hasAssignmentsAt,
  isOverdueNow,
  mandatoryCompletionAt,
  median,
  medianReportMinutes,
  moduleRows,
  oldestOverdueDays,
  phishingRates,
  phishingTrend,
  pickHardestQuestion,
  promptOf,
  recommendations,
  RecommendationFacts,
  repeatClickers,
  seriesWindows,
  SummaryAssignment,
  SummaryInput,
  SummaryRecipient,
  summaryDataSince,
  wasOverdueAt,
} from './dashboard-summary';

const NOW = new Date('2026-12-01T12:00:00Z');
const T = NOW.getTime();
const daysAgo = (days: number) => new Date(T - days * DAY_MS);

function assignment(overrides: Partial<SummaryAssignment> = {}): SummaryAssignment {
  return {
    userId: 'u1',
    courseId: 'c1',
    mandatory: true,
    status: 'NOT_STARTED',
    createdAt: daysAgo(200),
    startedAt: null,
    completedAt: null,
    dueDate: null,
    archivedAt: null,
    ...overrides,
  };
}

function recipient(overrides: Partial<SummaryRecipient> = {}): SummaryRecipient {
  return { campaignId: 'k1', userId: 'u1', sentAt: daysAgo(10), clickedAt: null, submittedAt: null, reportedAt: null, ...overrides };
}

function input(overrides: Partial<SummaryInput> = {}): SummaryInput {
  return {
    now: NOW,
    days: 90,
    people: 10,
    departmentsCount: 2,
    assignments: [],
    recipients: [],
    lastSentAt: daysAgo(5),
    courses: [],
    hardestQuestion: null,
    ...overrides,
  };
}

describe('seriesWindows', () => {
  it.each([
    [30, 6],
    [90, 13],
    [365, 12],
  ] as const)('okres %i dni => %i pod-okien, ciągłych, od now − days do now', (days, points) => {
    const windows = seriesWindows(NOW, days);
    expect(windows).toHaveLength(points);
    expect(windows[0].from).toBe(T - days * DAY_MS);
    expect(windows[windows.length - 1].to).toBe(T);
    for (let i = 1; i < windows.length; i += 1) expect(windows[i].from).toBe(windows[i - 1].to);
  });

  it('30 dni => kroki po 5 dni', () => {
    expect(seriesWindows(NOW, 30).map((w) => (w.to - w.from) / DAY_MS)).toEqual([5, 5, 5, 5, 5, 5]);
  });
});

describe('summaryDataSince', () => {
  it('obejmuje poprzedni okres, 12 miesięcy trendu i 180 dni klikających', () => {
    // 30 dni: najdalej sięga trend (od 1 stycznia 2026).
    expect(summaryDataSince(NOW, 30)).toEqual(new Date('2026-01-01T00:00:00Z'));
    // 365 dni: poprzedni okres sięga 730 dni wstecz.
    expect(summaryDataSince(NOW, 365)).toEqual(daysAgo(730));
  });
});

describe('median', () => {
  it('nieparzysta, parzysta i pusta lista', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('KPI stanu szkoleń', () => {
  it('ukończenie obowiązkowych na chwilę t: tylko przypisania istniejące w t (utworzone do t, niezarchiwizowane do t), bez opcjonalnych', () => {
    const list = [
      assignment({ completedAt: daysAgo(50), status: 'COMPLETED', archivedAt: daysAgo(40) }),
      assignment({ completedAt: daysAgo(5), status: 'COMPLETED' }),
      assignment({ createdAt: daysAgo(20) }),
      assignment({ mandatory: false, completedAt: daysAgo(60), status: 'COMPLETED' }),
    ];
    expect(mandatoryCompletionAt(list, T)).toBe(50); // 1/2 - zarchiwizowane już nie istnieje (jak /overview, ryzyko i CSV)
    expect(mandatoryCompletionAt(list, daysAgo(45).getTime())).toBe(50); // 1/2 - przed archiwizacją pierwsze się liczy
    expect(mandatoryCompletionAt(list, daysAgo(30).getTime())).toBe(0); // 0/1 (pierwsze zarchiwizowane, trzecie jeszcze nie istniało)
    expect(mandatoryCompletionAt(list, daysAgo(300).getTime())).toBeNull();
  });

  it('restart kursu (ukończone zarchiwizowane + nowe przypisanie) liczy się teraz jako 0/1', () => {
    const list = [
      assignment({ completedAt: daysAgo(30), status: 'COMPLETED', archivedAt: daysAgo(5) }),
      assignment({ createdAt: daysAgo(5) }),
    ];
    expect(mandatoryCompletionAt(list, T)).toBe(0);
    expect(mandatoryCompletionAt(list, daysAgo(10).getTime())).toBe(100); // przed restartem: 1/1
  });

  it('aktywni: różne osoby z rozpoczęciem albo ukończeniem do t (każde przypisanie)', () => {
    const list = [
      assignment({ userId: 'a', startedAt: daysAgo(40) }),
      assignment({ userId: 'a', startedAt: daysAgo(10), mandatory: false }),
      assignment({ userId: 'b', completedAt: daysAgo(5) }),
      assignment({ userId: 'c' }),
    ];
    expect(activeUsersAt(list, T)).toBe(2);
    expect(activeUsersAt(list, daysAgo(20).getTime())).toBe(1);
  });

  it('zaległe teraz = definicja overdueCount z /dashboard/overview', () => {
    expect(isOverdueNow(assignment({ dueDate: daysAgo(1) }), T)).toBe(true);
    expect(isOverdueNow(assignment({ status: 'OVERDUE' }), T)).toBe(true); // stary status bez terminu
    expect(isOverdueNow(assignment({ dueDate: daysAgo(1), status: 'COMPLETED' }), T)).toBe(false);
    expect(isOverdueNow(assignment({ dueDate: daysAgo(1), archivedAt: daysAgo(1) }), T)).toBe(false);
    expect(isOverdueNow(assignment({ dueDate: new Date(T + 1000) }), T)).toBe(false);
    expect(isOverdueNow(assignment({ mandatory: false, dueDate: daysAgo(1) }), T)).toBe(true); // overview nie filtruje po mandatory
  });

  it('zaległe w przeszłości: istniało, termin minął, ukończenie dopiero później; zarchiwizowane przed t się nie liczy', () => {
    const t = daysAgo(30).getTime();
    expect(wasOverdueAt(assignment({ dueDate: daysAgo(40), completedAt: daysAgo(10), status: 'COMPLETED' }), t)).toBe(true);
    expect(wasOverdueAt(assignment({ dueDate: daysAgo(40), completedAt: daysAgo(35), status: 'COMPLETED' }), t)).toBe(false);
    expect(wasOverdueAt(assignment({ dueDate: daysAgo(20) }), t)).toBe(false); // termin jeszcze nie minął
    expect(wasOverdueAt(assignment({ dueDate: daysAgo(40), createdAt: daysAgo(25) }), t)).toBe(false); // jeszcze nie istniało
    expect(wasOverdueAt(assignment({ dueDate: daysAgo(40), archivedAt: daysAgo(31) }), t)).toBe(false);
    expect(wasOverdueAt(assignment({ dueDate: daysAgo(40), archivedAt: daysAgo(29) }), t)).toBe(true);
    expect(wasOverdueAt(assignment({ dueDate: daysAgo(40), status: 'COMPLETED' }), t)).toBe(false); // ukończone bez daty
  });

  it('najstarsza zaległość w pełnych dniach; null bez terminów', () => {
    expect(oldestOverdueDays([assignment({ dueDate: new Date(T - 3.5 * DAY_MS) }), assignment({ dueDate: daysAgo(1) })], T)).toBe(3);
    expect(oldestOverdueDays([assignment({ status: 'OVERDUE' })], T)).toBeNull();
    expect(oldestOverdueDays([], T)).toBeNull();
  });
});

describe('KPI phishingu', () => {
  const window = { from: daysAgo(30).getTime(), to: T };

  it('próg MIN_GROUP_SIZE: 2 dostarczone => null, 3 => procenty (rate z jednym miejscem po przecinku)', () => {
    const two = [recipient({ clickedAt: daysAgo(9) }), recipient()];
    expect(phishingRates(two, window)).toEqual({ delivered: 2, clickRate: null, submitRate: null, reportRate: null });
    const three = [...two, recipient({ reportedAt: daysAgo(9), submittedAt: null })];
    expect(phishingRates(three, window)).toEqual({ delivered: 3, clickRate: 33.3, submitRate: 0, reportRate: 33.3 });
  });

  it('okno (from, to]: wysłane dokładnie na początku poza oknem, na końcu - w oknie; niedostarczone pomijane', () => {
    const list = [
      recipient({ sentAt: new Date(window.from) }),
      recipient({ sentAt: new Date(window.to), clickedAt: NOW }),
      recipient(),
      recipient(),
      recipient({ sentAt: null }),
    ];
    expect(phishingRates(list, window)).toMatchObject({ delivered: 3, clickRate: 33.3 });
  });

  it('mediana minut do zgłoszenia: zgłoszenia w oknie, od 3 zgłoszeń, zaokrąglona', () => {
    const sent = daysAgo(10);
    const reported = (minutes: number) => recipient({ sentAt: sent, reportedAt: new Date(sent.getTime() + minutes * 60_000) });
    expect(medianReportMinutes([reported(10), reported(20)], window)).toBeNull();
    expect(medianReportMinutes([reported(10), reported(20), reported(31)], window)).toBe(20);
    expect(medianReportMinutes([reported(10), reported(20), reported(31), reported(100)], window)).toBe(26); // (20 + 31) / 2 = 25,5
    // Zgłoszenie poza oknem się nie liczy, nawet jeśli wysyłka była w oknie.
    const late = recipient({ sentAt: sent, reportedAt: new Date(T + 1000) });
    expect(medianReportMinutes([reported(10), reported(20), late], window)).toBeNull();
  });

  it('trend 12 miesięcy kalendarzowych: etykiety, wiadomości wysłane w miesiącu, null poniżej progu', () => {
    const november = [1, 2, 3].map((day) => recipient({ sentAt: new Date(`2026-11-0${day}T10:00:00Z`), clickedAt: day === 1 ? NOW : null }));
    const october = [recipient({ sentAt: new Date('2026-10-15T10:00:00Z'), clickedAt: NOW })];
    const trend = phishingTrend([...november, ...october], NOW);
    expect(trend).toHaveLength(12);
    expect(trend[0].month).toBe('2026-01');
    expect(trend[11]).toEqual({ month: '2026-12', clickRate: null, reportRate: null });
    expect(trend[10]).toEqual({ month: '2026-11', clickRate: 33.3, reportRate: 0 });
    expect(trend[9]).toEqual({ month: '2026-10', clickRate: null, reportRate: null });
  });

  it('klikający wielokrotnie: różne kampanie w 180 dniach; ta sama kampania i starsze kliknięcia się nie liczą', () => {
    const list = [
      recipient({ userId: 'a', campaignId: 'k1', clickedAt: NOW }),
      recipient({ userId: 'a', campaignId: 'k2', clickedAt: NOW }),
      recipient({ userId: 'b', campaignId: 'k1', clickedAt: NOW }),
      recipient({ userId: 'b', campaignId: 'k3', sentAt: daysAgo(200), clickedAt: daysAgo(199) }),
      recipient({ userId: 'c', campaignId: 'k2' }),
    ];
    expect(repeatClickers(list, NOW)).toEqual({ count: 1, delivered: 4 });
  });

  it('klikający wielokrotnie z opóźnieniem widoczności (D-239 5a): kliknięcie po clickedUntil się nie liczy, dostarczone bez zmian', () => {
    const list = [
      recipient({ userId: 'a', campaignId: 'k1', sentAt: daysAgo(10), clickedAt: daysAgo(10) }),
      recipient({ userId: 'a', campaignId: 'k2', sentAt: daysAgo(1), clickedAt: new Date(NOW.getTime() - 10 * 60_000) }),
    ];
    expect(repeatClickers(list, NOW)).toEqual({ count: 1, delivered: 2 });
    expect(repeatClickers(list, NOW, new Date(NOW.getTime() - 3_600_000))).toEqual({ count: 0, delivered: 2 });
    // buildSummary przekazuje clicksVisibleUntil tylko do REPEAT_CLICKERS.
    const base = { now: NOW, days: 30 as const, people: 10, departmentsCount: 1, assignments: [], lastSentAt: daysAgo(1), courses: [], hardestQuestion: null };
    const clickers = (summary: ReturnType<typeof buildSummary>) => summary.recommendations.find((item) => item.kind === 'REPEAT_CLICKERS');
    const many = ['a', 'b', 'c'].flatMap((userId) => list.map((item) => ({ ...item, userId })));
    expect(clickers(buildSummary({ ...base, recipients: many }))?.value).toBe(3);
    const delayed = buildSummary({ ...base, recipients: many, clicksVisibleUntil: new Date(NOW.getTime() - 3_600_000) });
    expect(clickers(delayed)).toBeUndefined();
    // Wskaźnik kliknięć (D-238) bez opóźnienia - świeże kliknięcie wciąż się liczy.
    expect(delayed.kpis.clickRate.value).toBe(buildSummary({ ...base, recipients: many }).kpis.clickRate.value);
  });
});

describe('moduły', () => {
  it('tylko aktywne przypisania; ukończenie i mediana zmierzonych minut, bez wyników quizów; malejąco wg liczby przypisań', () => {
    const rows = moduleRows(
      [
        assignment({ courseId: 'c1', status: 'COMPLETED', completedAt: daysAgo(1) }),
        assignment({ courseId: 'c1', status: 'COMPLETED', completedAt: daysAgo(1) }),
        assignment({ courseId: 'c1', status: 'COMPLETED', completedAt: daysAgo(1) }),
        assignment({ courseId: 'c1', status: 'COMPLETED', archivedAt: daysAgo(4) }),
        assignment({ courseId: 'c1' }),
        assignment({ courseId: 'c2' }),
        assignment({ courseId: 'c3', archivedAt: daysAgo(1) }),
      ],
      [
        { id: 'c2', title: 'Drugi', category: 'MALWARE' },
        { id: 'c1', title: 'Pierwszy', category: 'EMAIL_SECURITY' },
        { id: 'c3', title: 'Tylko zarchiwizowany', category: 'MALWARE' },
      ],
      new Map([['c1', [10, 20, 15]]]),
    );
    expect(rows).toEqual([
      { courseId: 'c1', title: 'Pierwszy', category: 'EMAIL_SECURITY', assigned: 4, completed: 3, completionRate: 75, medianMinutes: 15 },
      { courseId: 'c2', title: 'Drugi', category: 'MALWARE', assigned: 1, completed: 0, completionRate: 0, medianMinutes: null },
    ]);
    expect(Object.keys(rows[0])).not.toContain('averageScore');
  });

  it('typowy czas zaokrąglony do 5 min, najmniej 5 (prywatność - różnica median nie zdradza czasu osoby)', () => {
    const done = () => assignment({ courseId: 'c1', status: 'COMPLETED', completedAt: daysAgo(1) });
    const course = [{ id: 'c1', title: 'Pierwszy', category: 'EMAIL_SECURITY' }];
    expect(moduleRows([done(), done(), done()], course, new Map([['c1', [11, 13, 40]]]))[0].medianMinutes).toBe(15);
    expect(moduleRows([done(), done(), done()], course, new Map([['c1', [1, 2, 3]]]))[0].medianMinutes).toBe(5);
  });

  it('czas dopiero od 3 zmierzonych ukończeń (D-238) - przy 2 to byłyby czasy konkretnych osób', () => {
    const done = () => assignment({ courseId: 'c1', status: 'COMPLETED', completedAt: daysAgo(1) });
    const [row] = moduleRows([done(), done(), done()], [{ id: 'c1', title: 'Pierwszy', category: 'EMAIL_SECURITY' }], new Map([['c1', [10, 12]]]));
    expect(row).toMatchObject({ completed: 3, completionRate: 100, medianMinutes: null });
  });
});

describe('aktywny czas nauki (poprawka „1440 min”)', () => {
  const start = daysAgo(3);
  const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
  const row = (completedMinutes: number, blockMinutes: number[], overrides: Partial<LearningTimeRow> = {}): LearningTimeRow => ({
    courseId: 'c1',
    status: 'COMPLETED',
    startedAt: start,
    completedAt: at(completedMinutes),
    progress: {
      v: 2,
      blocks: Object.fromEntries(blockMinutes.map((minutes, index) => [`b${index}`, { type: 'TEXT', done: true, answeredAt: at(minutes).toISOString(), weight: 0 }])),
      notes: [],
    },
    ...overrides,
  });

  it('suma odstępów między startem, kolejnymi blokami i ukończeniem', () => {
    expect(activeLearningMinutes(row(12, [3, 7, 12]))).toBe(12);
  });

  it('regresja: start i ukończenie dzień od siebie - kilkanaście minut, nie 1440', () => {
    // Zaczął wieczorem (2 bloki w 5 min), wrócił następnego dnia (blok po powrocie 4 min) i skończył w kolejne 6 min. Chwili powrotu
    // nie znamy, więc pierwszy blok po przerwie się nie liczy: 2 + 3 + 6 = 11 (niedoszacowanie o jeden blok na przerwę - świadome).
    expect(activeLearningMinutes(row(24 * 60 + 10, [2, 5, 24 * 60 + 4, 24 * 60 + 10]))).toBe(11);
  });

  it(`przerwa dłuższa niż ${ACTIVE_GAP_LIMIT_MINUTES} min nie liczy się; równa limitowi - tak`, () => {
    expect(activeLearningMinutes(row(31, [31]))).toBeNull();
    expect(activeLearningMinutes(row(30, [30]))).toBe(30);
  });

  it('brak pomiaru: nieukończone, bez startu, bez znaczników, postęp zapisany hurtem dzień po starcie (stare dane demo)', () => {
    expect(activeLearningMinutes(row(12, [3, 12], { status: 'IN_PROGRESS' }))).toBeNull();
    expect(activeLearningMinutes(row(12, [3, 12], { startedAt: null }))).toBeNull();
    expect(activeLearningMinutes(row(12, []))).toBeNull();
    expect(activeLearningMinutes(row(24 * 60, [24 * 60, 24 * 60, 24 * 60]))).toBeNull();
  });

  it('ignoruje znaczniki spoza [start, ukończenie], nieukończone bloki i błędne daty', () => {
    const base = row(10, [4, 10]);
    const progress = base.progress as { blocks: Record<string, unknown> };
    progress.blocks.early = { type: 'TEXT', done: true, answeredAt: at(-600).toISOString(), weight: 0 };
    progress.blocks.open = { type: 'TEXT', done: false, answeredAt: at(5).toISOString(), weight: 0 };
    progress.blocks.bad = { type: 'TEXT', done: true, answeredAt: 'nie-data', weight: 0 };
    expect(activeLearningMinutes(base)).toBe(10);
  });

  it('postęp w formacie sprzed silnika: wpis bez answeredAt (epoka 0) odpada, ze znacznikiem - liczy się', () => {
    expect(activeLearningMinutes({ ...row(10, []), progress: { 0: { type: 'QUIZ', correct: true } } })).toBeNull();
    expect(activeLearningMinutes({ ...row(10, []), progress: { 0: { type: 'QUIZ', answeredAt: at(6).toISOString() } } })).toBe(10);
  });

  it('learningMinutesByCourse: tylko przypisania z pomiarem, per kurs', () => {
    const minutes = learningMinutesByCourse([row(12, [6, 12]), row(8, [8], { courseId: 'c2' }), row(12, [], { courseId: 'c2' })]);
    expect([...minutes.entries()]).toEqual([
      ['c1', [12]],
      ['c2', [8]],
    ]);
  });
});

describe('najtrudniejsze pytanie', () => {
  const v2 = (blocks: Record<string, { type: string; done: boolean; correct?: boolean }>) => ({ v: 2, blocks, notes: [] });
  const answers = (versionId: string, blockId: string, correct: boolean[]) =>
    correct.map((value) => ({ courseVersionId: versionId, progress: v2({ [blockId]: { type: 'QUIZ', done: true, correct: value } }) }));

  it('grupuje po (wersja, blok), od 5 odpowiedzi, rosnąco wg % poprawnych; nieukończone bloki i brak wersji pomijane', () => {
    const rows = [
      ...answers('v1', 'q1', [true, true, false, false, false]),
      ...answers('v1', 'q2', [true, true, true, true, false]),
      ...answers('v2', 'q1', [false, false, false, false]), // tylko 4 odpowiedzi
      { courseVersionId: 'v1', progress: v2({ q1: { type: 'QUIZ', done: false, correct: false } }) },
      { courseVersionId: null, progress: v2({ q1: { type: 'QUIZ', done: true, correct: false } }) },
      { courseVersionId: 'v1', progress: v2({ q9: { type: 'VIDEO', done: true } }) },
    ];
    expect(hardestCandidates(rows)).toEqual([
      { courseVersionId: 'v1', blockId: 'q1', answers: 5, correct: 2 },
      { courseVersionId: 'v1', blockId: 'q2', answers: 5, correct: 4 },
    ]);
  });

  it('czyta też postęp sprzed silnika (klucz = indeks bloku => b<indeks>)', () => {
    const legacy = Array.from({ length: 5 }, () => ({ courseVersionId: 'v0', progress: { '1': { type: 'QUIZ', answer: 0, correct: false } } }));
    expect(hardestCandidates(legacy)).toEqual([{ courseVersionId: 'v0', blockId: 'b1', answers: 5, correct: 0 }]);
  });

  const quiz = {
    id: 'q1',
    type: 'QUIZ',
    prompt: { pl: '  Co   robisz, gdy\n kurier prosi o dopłatę? ', en: 'What do you do?' },
    options: [
      { text: { pl: 'Płacę' }, correct: false, feedback: { pl: 'SEKRET-ZLE' } },
      { text: { pl: 'Sprawdzam' }, correct: true, feedback: { pl: 'SEKRET-DOBRZE' } },
    ],
    hint: { pl: 'SEKRET-PODPOWIEDZ' },
  };

  it('promptOf: tylko pole prompt (po polsku, znormalizowane), nigdy pola sekretne', () => {
    const text = promptOf({ schemaVersion: 6, contentBlocks: [quiz] }, 'q1');
    expect(text).toBe('Co robisz, gdy kurier prosi o dopłatę?');
    expect(text).not.toMatch(/SEKRET/);
  });

  it('promptOf: wersja 1 (bloki bez id) przez b<indeks>; skracanie; brak bloku, typ bez jawnego prompt i nieznany typ => null', () => {
    const legacy = { schemaVersion: 1, contentBlocks: [{ type: 'VIDEO', url: 'x' }, { type: 'QUIZ', prompt: 'Stare pytanie?', options: [] }] };
    expect(promptOf(legacy, 'b1')).toBe('Stare pytanie?');
    const long = promptOf({ schemaVersion: 5, contentBlocks: [{ id: 'q', type: 'QUIZ', prompt: 'x'.repeat(500) }] }, 'q') as string;
    expect(long).toHaveLength(200);
    expect(long.endsWith('…')).toBe(true);
    expect(promptOf({ schemaVersion: 6, contentBlocks: [quiz] }, 'brak')).toBeNull();
    expect(promptOf({ schemaVersion: 5, contentBlocks: [{ id: 'e', type: 'EMBEDDED_HTML', prompt: 'ukryte', html: '<b>' }] }, 'e')).toBeNull();
    expect(promptOf({ schemaVersion: 5, contentBlocks: [{ id: 'z', type: 'constructor', prompt: 'x' }] }, 'z')).toBeNull();
    expect(promptOf({ schemaVersion: 5, contentBlocks: 'zepsute' }, 'q')).toBeNull();
  });

  it('pickHardestQuestion: pierwszy kandydat z pytaniem; tylko tytuł kursu, pytanie i procent zaokrąglony do 10 (bez liczby odpowiedzi)', () => {
    const versions = new Map([
      ['v1', { schemaVersion: 6, contentBlocks: [quiz, { id: 'v', type: 'VIDEO', url: 'x' }], courseTitle: 'Kurier' }],
    ]);
    const result = pickHardestQuestion(
      [
        { courseVersionId: 'v1', blockId: 'v', answers: 6, correct: 0 }, // bez pytania - pomijany
        { courseVersionId: 'brak', blockId: 'q1', answers: 6, correct: 0 },
        { courseVersionId: 'v1', blockId: 'q1', answers: 8, correct: 3 },
      ],
      versions,
    );
    // 3/8 = 37,5% => 40.
    expect(result).toEqual({ courseTitle: 'Kurier', prompt: 'Co robisz, gdy kurier prosi o dopłatę?', correctRate: 40 });
    expect(Object.keys(result as object).sort()).toEqual(['correctRate', 'courseTitle', 'prompt']);
    // 2/6 = 33,3% => 30; 0 zostaje 0.
    expect(pickHardestQuestion([{ courseVersionId: 'v1', blockId: 'q1', answers: 6, correct: 2 }], versions)?.correctRate).toBe(30);
    expect(pickHardestQuestion([{ courseVersionId: 'v1', blockId: 'q1', answers: 6, correct: 0 }], versions)?.correctRate).toBe(0);
    expect(pickHardestQuestion([], versions)).toBeNull();
  });
});

describe('rekomendacje', () => {
  const facts = (overrides: Partial<RecommendationFacts> = {}): RecommendationFacts => ({
    now: NOW,
    people: 10,
    repeatClickers: { count: 0, delivered: 10 },
    overduePeople: 0,
    overdueOldestDays: null,
    lastSentAt: daysAgo(10),
    reportRate: 60,
    mandatoryCompletion: 90,
    ...overrides,
  });

  it('nic do zrobienia => jedna pozycja ALL_GOOD', () => {
    expect(recommendations(facts())).toEqual([{ kind: 'ALL_GOOD', priority: 3, value: null, detailValue: null }]);
  });

  it('klikający wielokrotnie: od 1 osoby i tylko przy >= 3 dostarczonych w 180 dniach; liczba dopiero od 3 osób (D-238)', () => {
    expect(recommendations(facts({ repeatClickers: { count: 2, delivered: 3 } }))).toEqual([
      { kind: 'REPEAT_CLICKERS', priority: 1, value: null, detailValue: null },
    ]);
    expect(recommendations(facts({ repeatClickers: { count: 3, delivered: 9 } }))[0]).toEqual({ kind: 'REPEAT_CLICKERS', priority: 1, value: 3, detailValue: null });
    expect(recommendations(facts({ repeatClickers: { count: 2, delivered: 2 } }))[0].kind).toBe('ALL_GOOD');
  });

  it('zaległe: priorytet 1 od 5 osób albo > 14 dni, inaczej 2', () => {
    expect(recommendations(facts({ overduePeople: 2, overdueOldestDays: 14 }))[0]).toEqual({ kind: 'OVERDUE', priority: 2, value: 2, detailValue: 14 });
    expect(recommendations(facts({ overduePeople: 2, overdueOldestDays: 15 }))[0].priority).toBe(1);
    expect(recommendations(facts({ overduePeople: 5, overdueOldestDays: 1 }))[0].priority).toBe(1);
  });

  it('brak symulacji: ostatnia wysyłka > 60 dni temu albo nigdy (od 3 osób)', () => {
    expect(recommendations(facts({ lastSentAt: daysAgo(60) }))[0].kind).toBe('ALL_GOOD');
    expect(recommendations(facts({ lastSentAt: daysAgo(61) }))[0]).toEqual({ kind: 'NO_RECENT_SIMULATION', priority: 2, value: 61, detailValue: null });
    expect(recommendations(facts({ lastSentAt: null }))[0]).toEqual({ kind: 'NO_RECENT_SIMULATION', priority: 2, value: null, detailValue: null });
    expect(recommendations(facts({ lastSentAt: null, people: 2 }))[0].kind).toBe('ALL_GOOD');
  });

  it('niskie zgłaszanie (< 30) i niskie ukończenie (< 70); null nie wyzwala', () => {
    expect(recommendations(facts({ reportRate: 29.9 }))[0]).toEqual({ kind: 'LOW_REPORTING', priority: 2, value: 29.9, detailValue: null });
    expect(recommendations(facts({ reportRate: 30 }))[0].kind).toBe('ALL_GOOD');
    expect(recommendations(facts({ reportRate: null }))[0].kind).toBe('ALL_GOOD');
    expect(recommendations(facts({ mandatoryCompletion: 69 }))[0]).toEqual({ kind: 'LOW_COMPLETION', priority: 3, value: 69, detailValue: null });
  });

  it('brak obowiązkowych przypisań (od 3 osób) => NO_MANDATORY_TRAINING zamiast ALL_GOOD', () => {
    expect(recommendations(facts({ mandatoryCompletion: null }))).toEqual([
      { kind: 'NO_MANDATORY_TRAINING', priority: 2, value: null, detailValue: null },
    ]);
    expect(recommendations(facts({ mandatoryCompletion: null, people: 2 }))[0].kind).toBe('ALL_GOOD');
    expect(recommendations(facts({ mandatoryCompletion: 0 }))[0].kind).toBe('LOW_COMPLETION');
  });

  it('najwyżej 4, rosnąco wg priorytetu, przy remisie wg ważności', () => {
    const list = recommendations(
      facts({
        repeatClickers: { count: 1, delivered: 5 },
        overduePeople: 1,
        overdueOldestDays: 2,
        lastSentAt: null,
        reportRate: 10,
        mandatoryCompletion: 10,
      }),
    );
    expect(list.map((item) => [item.kind, item.priority])).toEqual([
      ['REPEAT_CLICKERS', 1],
      ['OVERDUE', 2],
      ['NO_RECENT_SIMULATION', 2],
      ['LOW_REPORTING', 2],
    ]);
  });
});

describe('buildSummary', () => {
  it('KPI stanu: wartość teraz, poprzednia na początek okresu, ostatni punkt serii = wartość', () => {
    const summary = buildSummary(
      input({
        days: 30,
        assignments: [
          assignment({ userId: 'a', status: 'COMPLETED', startedAt: daysAgo(40), completedAt: daysAgo(35) }),
          assignment({ userId: 'b', status: 'COMPLETED', startedAt: daysAgo(12), completedAt: daysAgo(10) }),
          assignment({ userId: 'c', dueDate: daysAgo(20) }),
          assignment({ userId: 'd', dueDate: daysAgo(3), mandatory: false }),
        ],
      }),
    );
    const { mandatoryCompletion, activeUsers, overdue } = summary.kpis;
    expect(mandatoryCompletion).toEqual({ value: 67, previous: 33, series: [33, 33, 33, 67, 67, 67] });
    expect(activeUsers).toEqual({ value: 2, previous: 1, series: [1, 1, 1, 2, 2, 2], total: 10 });
    expect(overdue.value).toBe(2);
    expect(overdue.previous).toBe(0);
    expect(overdue.series).toHaveLength(6);
    expect(overdue.series[overdue.series.length - 1]).toBe(2);
    expect(overdue.oldestDays).toBe(20);
    // Kafelek i rekomendacja: tylko OBOWIĄZKOWE (d ma opcjonalne) - ta sama liczba osób.
    expect(overdue.mandatory).toEqual({ count: 1, people: 1, oldestDays: 20 });
    expect(summary.recommendations).toContainEqual({ kind: 'OVERDUE', priority: 1, value: 1, detailValue: 20 });
  });

  it('bez przypisań na początek okresu: porównanie null („brak porównania”), nie 0 → „wzrost o 69 pp / o 43 / o 45” (D-305)', () => {
    const late = (overrides: Partial<SummaryAssignment>) => assignment({ createdAt: daysAgo(20), ...overrides });
    const summary = buildSummary(
      input({
        days: 30,
        assignments: [
          late({ userId: 'a', status: 'COMPLETED', startedAt: daysAgo(15), completedAt: daysAgo(10) }),
          late({ userId: 'b', dueDate: daysAgo(5) }),
        ],
      }),
    );
    const { mandatoryCompletion, activeUsers, overdue } = summary.kpis;
    expect(mandatoryCompletion.value).toBe(50);
    expect(mandatoryCompletion.previous).toBeNull();
    expect(activeUsers.value).toBe(1);
    expect(activeUsers.previous).toBeNull();
    expect(overdue.value).toBe(1);
    expect(overdue.previous).toBeNull();
  });

  it('przypisanie zarchiwizowane przed początkiem okresu nie liczy się jako dane do porównania', () => {
    const summary = buildSummary(
      input({
        days: 30,
        assignments: [
          assignment({ userId: 'a', createdAt: daysAgo(60), archivedAt: daysAgo(45) }),
          assignment({ userId: 'b', createdAt: daysAgo(10) }),
        ],
      }),
    );
    expect(summary.kpis.activeUsers.previous).toBeNull();
  });

  it('granica: przypisanie utworzone dokładnie na początek okresu to już dane do porównania', () => {
    const periodStart = daysAgo(30);
    expect(hasAssignmentsAt([assignment({ createdAt: periodStart })], periodStart.getTime())).toBe(true);
    expect(hasAssignmentsAt([assignment({ createdAt: new Date(periodStart.getTime() + 1) })], periodStart.getTime())).toBe(false);
    expect(hasAssignmentsAt([assignment({ archivedAt: periodStart })], periodStart.getTime())).toBe(false);
  });

  it('osoby z zaległym szkoleniem obowiązkowym: każda osoba raz, bez opcjonalnych i bez terminów w przyszłości', () => {
    const summary = buildSummary(
      input({
        days: 30,
        assignments: [
          assignment({ userId: 'a', courseId: 'k1', dueDate: daysAgo(20) }),
          assignment({ userId: 'a', courseId: 'k2', dueDate: daysAgo(5) }),
          assignment({ userId: 'b', dueDate: daysAgo(2) }),
          assignment({ userId: 'c', dueDate: daysAgo(-5) }), // termin w przyszłości - nie zaległe
          assignment({ userId: 'e', courseId: 'k3', dueDate: daysAgo(40), mandatory: false }), // opcjonalne - tylko w `value`
        ],
      }),
    );
    expect(summary.kpis.overdue).toMatchObject({ value: 4, oldestDays: 40, mandatory: { count: 3, people: 2, oldestDays: 20 } });
    expect(summary.recommendations).toContainEqual(expect.objectContaining({ kind: 'OVERDUE', value: 2 }));
  });

  it('KPI phishingu: okres i poprzedni okres, seria pod-okien, cel zgłoszeń 50, mediana zgłoszeń', () => {
    const sentNow = daysAgo(2);
    const sentBefore = daysAgo(100); // poprzedni okres dla 90 dni
    const summary = buildSummary(
      input({
        days: 90,
        recipients: [
          recipient({ userId: 'a', sentAt: sentNow, clickedAt: daysAgo(1), submittedAt: daysAgo(1) }),
          recipient({ userId: 'b', sentAt: sentNow, reportedAt: new Date(sentNow.getTime() + 5 * 60_000) }),
          recipient({ userId: 'c', sentAt: sentNow, reportedAt: new Date(sentNow.getTime() + 7 * 60_000) }),
          recipient({ userId: 'd', sentAt: sentNow, reportedAt: new Date(sentNow.getTime() + 60 * 60_000) }),
          ...['a', 'b', 'c'].map((userId) => recipient({ userId, campaignId: 'k0', sentAt: sentBefore, clickedAt: daysAgo(99) })),
        ],
      }),
    );
    const { clickRate, reportRate, medianReportMinutes: medianKpi } = summary.kpis;
    expect(clickRate).toMatchObject({ value: 25, previous: 100, submitRate: 25 });
    expect(clickRate.series).toHaveLength(13);
    expect(clickRate.series[12]).toBe(25);
    expect(clickRate.series.slice(0, 12).every((point) => point === null)).toBe(true);
    expect(reportRate).toMatchObject({ value: 75, previous: 0, target: 50 });
    expect(medianKpi).toMatchObject({ value: 7, previous: null });
    expect(summary.phishingTrend).toHaveLength(12);
    expect(summary.trainingTrend).toHaveLength(12);
    // a kliknął w k0 i k1 w ciągu 180 dni - jedna osoba, więc bez liczby (próg 3, D-238).
    expect(summary.recommendations[0]).toEqual({ kind: 'REPEAT_CLICKERS', priority: 1, value: null, detailValue: null });
  });

  it('pusta organizacja: null zamiast procentów, serie właściwej długości, NO_MANDATORY_TRAINING (bez przypisań) gdy ostatnia wysyłka niedawno', () => {
    const summary = buildSummary(input({ days: 365 }));
    expect(summary.periodDays).toBe(365);
    expect(summary.kpis.mandatoryCompletion).toEqual({ value: null, previous: null, series: Array(12).fill(null) });
    expect(summary.kpis.clickRate).toEqual({ value: null, previous: null, series: Array(12).fill(null), submitRate: null });
    expect(summary.kpis.overdue.oldestDays).toBeNull();
    expect(summary.kpis.overdue.mandatory).toEqual({ count: 0, people: 0, oldestDays: null });
    expect(summary.modules).toEqual([]);
    expect(summary.hardestQuestion).toBeNull();
    expect(summary.recommendations).toEqual([{ kind: 'NO_MANDATORY_TRAINING', priority: 2, value: null, detailValue: null }]);
  });
});
