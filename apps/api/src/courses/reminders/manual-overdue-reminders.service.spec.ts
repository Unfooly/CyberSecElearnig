import type { MailOutcome, MailResult } from '../../email/interfaces/send-email-options.interface';
import { MANUAL_OVERDUE_TASK, ManualOverdueRemindersService, type ManualReminderRun } from './manual-overdue-reminders.service';

// Zadanie przypomnień administratora (D-352) bez bazy: dane zadania, kolejne zadanie przy limicie, wynik niepewny, granica dnia w strefie
// organizacji. Zapytania, izolacja A/B i współbieżność: test/manual-overdue-reminders.e2e-spec.ts.
describe('ManualOverdueRemindersService', () => {
  const now = new Date('2026-12-16T10:00:00.000Z');

  function setup({ people = ['u1'], timezone = 'Europe/Warsaw', result = { status: 'SENT' } as MailResult | Error } = {}) {
    const tx = {
      user: {
        findMany: jest.fn().mockResolvedValue(people.map((id) => ({ id }))),
        findFirst: jest.fn().mockResolvedValue({ email: 'anna@firma.test', firstName: 'Anna' }),
      },
      courseAssignment: {
        findMany: jest.fn().mockResolvedValue([{ courseId: 'c1', dueDate: new Date('2026-12-10T22:59:59.999Z'), course: { title: 'Hasła' } }]),
      },
      riskGroupReactionRun: { createMany: jest.fn().mockResolvedValue({ count: 1 }), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const send = jest.fn(async (_options: unknown, outcome?: MailOutcome) => {
      if (result instanceof Error) throw result;
      if (outcome) outcome.result = result;
      return result.status === 'SENT';
    });
    const jobs = { registerTask: jest.fn(), enqueueDelayed: jest.fn().mockResolvedValue(undefined) };
    const service = new ManualOverdueRemindersService(
      { organization: { findUnique: jest.fn().mockResolvedValue({ status: 'ACTIVE', timezone }) } } as never,
      { runInOrgContext: (_organizationId: string, run: (client: typeof tx) => unknown) => run(tx) } as never,
      { send } as never,
      { get: () => 'https://app.test' } as never,
      jobs as never,
    );
    service.onModuleInit();
    const handler = jobs.registerTask.mock.calls[0][0].handler as (data: unknown) => Promise<ManualReminderRun | 'SKIPPED'>;
    return { service, tx, send, jobs, handler };
  }

  it.each([undefined, {}, { organizationId: '../x' }, { organizationId: 'org1', courseIds: 'c1' }, { organizationId: 'org1', courseIds: ['a b'] }])(
    'nieprawidłowe dane zadania (%j) - pominięte, bez wysyłki',
    async (data) => {
      const { handler, send, jobs } = setup();
      expect(await handler(data)).toBe('SKIPPED');
      expect(send).not.toHaveBeenCalled();
      expect(jobs.enqueueDelayed).not.toHaveBeenCalled();
    },
  );

  it('limit osób na zadanie: reszta idzie w kolejnym zadaniu z tymi samymi kursami', async () => {
    const { service, handler, send, jobs } = setup({ people: ['u1', 'u2'] });
    service.maxPeoplePerTask = 1;
    expect(await handler({ organizationId: 'org1', courseIds: ['c1'] })).toEqual({ sent: 1, failed: 0, more: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(jobs.enqueueDelayed).toHaveBeenCalledTimes(1);
    expect(jobs.enqueueDelayed.mock.calls[0].slice(0, 2)).toEqual([MANUAL_OVERDUE_TASK, { organizationId: 'org1', courseIds: ['c1'] }]);
    // BullMQ nie przyjmuje `:` w identyfikatorze zadania.
    expect(jobs.enqueueDelayed.mock.calls[0][2].jobId).not.toContain(':');
  });

  it('wynik niepewny (mail mógł wyjść) zostawia znacznik - bez drugiego maila', async () => {
    const { service, tx } = setup({ result: { status: 'UNCERTAIN', code: 'TIMEOUT' } });
    expect(await service.sendBatch('org1', undefined, now)).toEqual({ sent: 0, failed: 1, more: false });
    expect(tx.riskGroupReactionRun.deleteMany).not.toHaveBeenCalled();
  });

  it('wyjątek wysyłki zwalnia znacznik tej osoby i przerywa zadanie (kolejka ponowi)', async () => {
    const { service, tx } = setup({ result: new Error('sieć') });
    await expect(service.sendBatch('org1', undefined, now)).rejects.toThrow('poczta niedostępna');
    expect(tx.riskGroupReactionRun.deleteMany).toHaveBeenCalledWith({
      where: { organizationId: 'org1', userId: 'u1', group: 'OVERDUE_TRAINING', eventKey: 'digest:2026-12-16' },
    });
  });

  it('osoba zajęta przez równoległe zadanie nie dostaje maila', async () => {
    const { service, tx, send } = setup();
    tx.riskGroupReactionRun.createMany.mockResolvedValue({ count: 0 });
    expect(await service.sendBatch('org1', undefined, now)).toEqual({ sent: 0, failed: 0, more: false });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['Europe/Warsaw', '2026-12-16T22:30:00.000Z', 'digest:2026-12-16'],
    ['Europe/Warsaw', '2026-12-16T23:30:00.000Z', 'digest:2026-12-17'],
    ['UTC', '2026-12-16T23:30:00.000Z', 'digest:2026-12-16'],
  ])('dzień liczony w strefie organizacji: %s, %s', async (timezone, at, eventKey) => {
    const { service, tx } = setup({ timezone });
    await service.sendBatch('org1', undefined, new Date(at));
    expect(tx.riskGroupReactionRun.createMany.mock.calls[0][0].data[0]).toMatchObject({ organizationId: 'org1', userId: 'u1', eventKey });
  });
});
