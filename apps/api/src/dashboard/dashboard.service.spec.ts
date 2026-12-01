import { DashboardService, escapeCsvField, toCsv } from './dashboard.service';

describe('escapeCsvField', () => {
  it('zwraca zwykły tekst bez zmian', () => {
    expect(escapeCsvField('Jan Kowalski')).toBe('Jan Kowalski');
  });

  it('cytuje pole zawierające przecinek', () => {
    expect(escapeCsvField('IT, Bezpieczeństwo')).toBe('"IT, Bezpieczeństwo"');
  });

  it('cytuje i podwaja cudzysłowy w polu zawierającym cudzysłów', () => {
    expect(escapeCsvField('Dział "Specjalny"')).toBe('"Dział ""Specjalny"""');
  });

  it('cytuje pole zawierające znak nowej linii', () => {
    expect(escapeCsvField('Linia 1\nLinia 2')).toBe('"Linia 1\nLinia 2"');
  });

  it('cytuje pole zawierające CRLF', () => {
    expect(escapeCsvField('Linia 1\r\nLinia 2')).toBe('"Linia 1\r\nLinia 2"');
  });
});

describe('escapeCsvField — formula injection', () => {
  it.each(['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)'])(
    'neutralizuje pole zaczynające się od znaku formuły: %s',
    (value) => {
      expect(escapeCsvField(value).replace(/^"/, '').startsWith("'")).toBe(true);
    },
  );

  it('nie zmienia zwykłego tekstu', () => {
    expect(escapeCsvField('Jan Kowalski')).toBe('Jan Kowalski');
  });
});

describe('toCsv', () => {
  it('łączy wiersze CRLF i dodaje końcowy CRLF (RFC4180)', () => {
    const csv = toCsv([
      ['Email', 'Dział'],
      ['jan@example.test', 'IT'],
    ]);
    expect(csv).toBe('Email,Dział\r\njan@example.test,IT\r\n');
  });

  it('poprawnie serializuje wiersz z polem wymagającym cytowania, nie łamiąc struktury kolumn', () => {
    const csv = toCsv([
      ['Email', 'Dział'],
      ['jan@example.test', 'Sprzedaż, Marketing'],
    ]);
    expect(csv).toBe('Email,Dział\r\njan@example.test,"Sprzedaż, Marketing"\r\n');
  });
});

describe('DashboardService.getSummary', () => {
  const NOW = new Date('2026-12-01T12:00:00Z');

  function service() {
    const answer = (correct: boolean) => ({ courseVersionId: 'v1', progress: { v: 2, blocks: { q1: { type: 'QUIZ', done: true, correct } }, notes: [] } });
    const tx = {
      user: { count: jest.fn().mockResolvedValue(4) },
      department: { count: jest.fn().mockResolvedValue(1) },
      courseAssignment: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            {
              userId: 'u1',
              courseId: 'c1',
              mandatory: true,
              status: 'COMPLETED',
              createdAt: new Date('2026-10-01T00:00:00Z'),
              startedAt: new Date('2026-10-02T00:00:00Z'),
              completedAt: new Date('2026-10-02T00:30:00Z'),
              dueDate: null,
              archivedAt: null,
            },
          ])
          .mockResolvedValueOnce([answer(false), answer(false), answer(true), answer(false), answer(false)]),
      },
      phishingCampaignRecipient: {
        findMany: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue({ _max: { sentAt: null } }),
      },
      course: { findMany: jest.fn().mockResolvedValue([{ id: 'c1', title: 'Kurier', category: 'EMAIL_SECURITY' }]) },
      courseVersion: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'v1',
            schemaVersion: 6,
            contentBlocks: [{ id: 'q1', type: 'QUIZ', prompt: { pl: 'Pytanie?' }, options: [{ text: { pl: 'A' }, correct: true, feedback: { pl: 'SEKRET' } }] }],
            course: { title: 'Kurier' },
          },
        ]),
      },
    };
    const tenantPrisma = { runInOrgContext: jest.fn((organizationId: string, fn: (t: typeof tx) => unknown) => fn(tx)) };
    // Konfiguracja testowa: NODE_ENV=test => bez opóźnienia widoczności kliknięć (RESULTS_CACHE_TTL_SECONDS).
    const config = { get: (key: string) => (key === 'NODE_ENV' ? 'test' : undefined) };
    return { dashboard: new DashboardService(tenantPrisma as never, {} as never, config as never), tenantPrisma, tx };
  }

  it('czyta wyłącznie w kontekście organizacji z JWT, każde zapytanie na danych klienta filtruje po organizationId', async () => {
    const { dashboard, tenantPrisma, tx } = service();
    await dashboard.getSummary('org-a', 30, NOW);

    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledTimes(1);
    expect(tenantPrisma.runInOrgContext).toHaveBeenCalledWith('org-a', expect.any(Function), { maxWait: 5_000, timeout: 15_000 });
    const scoped = expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a' }) });
    expect(tx.user.count).toHaveBeenCalledWith({ where: { organizationId: 'org-a', role: { not: 'SUPER_ADMIN' } } });
    expect(tx.department.count).toHaveBeenCalledWith(scoped);
    expect(tx.courseAssignment.findMany).toHaveBeenNthCalledWith(1, scoped);
    expect(tx.courseAssignment.findMany).toHaveBeenNthCalledWith(2, scoped);
    // Odpowiedzi tylko z aktywnych przypisań - restarty jednej osoby nie mnożą „odpowiedzi”.
    expect(tx.courseAssignment.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: expect.objectContaining({ archivedAt: null }) }));
    expect(tx.phishingCampaignRecipient.findMany).toHaveBeenCalledWith(scoped);
    expect(tx.phishingCampaignRecipient.aggregate).toHaveBeenCalledWith(scoped);
    // Katalog kursów i wersje są globalne - tylko po identyfikatorach z przypisań tej organizacji.
    expect(tx.course.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['c1'] } } }));
    expect(tx.courseVersion.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ['v1'] } } }));
  });

  it('składa odpowiedź: okres, moduły, najtrudniejsze pytanie bez klucza odpowiedzi, rekomendacje', async () => {
    const { dashboard } = service();
    const summary = await dashboard.getSummary('org-a', 30, NOW);

    expect(summary.periodDays).toBe(30);
    expect(summary).toMatchObject({ people: 4, departmentsCount: 1 });
    expect(summary.kpis.mandatoryCompletion.series).toHaveLength(6);
    expect(summary.modules).toEqual([
      // Jedno ukończenie - wynik i czas ukryte (próg 3 ukończeń, D-238).
      // Bez średniego wyniku quizów w ogóle (ryzyko różnicowe, decyzja właściciela „Bez wyników w modułach”).
      { courseId: 'c1', title: 'Kurier', category: 'EMAIL_SECURITY', assigned: 1, completed: 1, completionRate: 100, medianMinutes: null },
    ]);
    // Bez liczby odpowiedzi, procent zaokrąglony do 10.
    expect(summary.hardestQuestion).toEqual({ courseTitle: 'Kurier', prompt: 'Pytanie?', correctRate: 20 });
    expect(JSON.stringify(summary)).not.toMatch(/SEKRET|"correct"/);
    // 4 osoby i nigdy żadnej symulacji.
    expect(summary.recommendations).toEqual([{ kind: 'NO_RECENT_SIMULATION', priority: 2, value: null, detailValue: null }]);
  });
});
