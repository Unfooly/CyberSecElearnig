import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { EmailService } from '../src/email/email.service';
import { MailOutcome, MailResult, SendEmailOptions } from '../src/email/interfaces/send-email-options.interface';
import { TrainingRemindersService } from '../src/courses/reminders/training-reminders.service';
import { registerVerified } from './helpers/auth';

// Przypomnienia o terminach szkoleń (D-233): okna w dniach kalendarzowych strefy organizacji (Europe/Warsaw), godziny wysyłki, brak
// duplikatów (powtórny i równoległy bieg), limit na bieg bez zagłodzenia, zmiana terminu, odrzucenia przejściowe i trwałe, kto dostaje
// maile, przełącznik organizacji i izolacja A/B. Zegar zamrożony przez parametr `now`.
describe('Przypomnienia o terminach szkoleń (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let reminders: TrainingRemindersService;
  let jwtService: JwtService;
  let configService: ConfigService;

  const suffix = Date.now();
  const domain = 'training-reminders-e2e-test.test';
  // Termin z UI = koniec dnia w strefie organizacji (D-232): 10.06.2030 23:59:59.999 w Warszawie (czas letni, UTC+2).
  const DUE = new Date('2030-06-10T21:59:59.999Z');
  // Bieg o 10:15 czasu warszawskiego wybranego dnia czerwca 2030.
  const at = (day: number, utcHour = 8) => new Date(Date.UTC(2030, 5, day, utcHour, 15));
  let courseId: string;

  interface Org {
    id: string;
    adminToken: string;
    employeeToken: string;
    users: Record<string, string>;
  }
  let orgA: Org;
  let orgB: Org;

  const sent: SendEmailOptions[] = [];
  let nextResult: MailResult = { status: 'SENT' };

  async function setupOrg(label: string): Promise<Org> {
    const adminEmail = `admin-${label}-${suffix}@${label}.${domain}`;
    await registerVerified(app, tenantPrisma, { email: adminEmail, password: 'SuperSecret123!' });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    const id = admin!.organizationId;
    const sign = (payload: Record<string, string>) =>
      jwtService.signAsync(payload, { secret: configService.get<string>('JWT_SECRET'), expiresIn: '15m' });
    return tenantPrisma.runInOrgContext(id, async (tx) => {
      const add = (name: string, extra: Record<string, unknown> = {}) =>
        tx.user.create({
          data: {
            organizationId: id,
            email: `${name}-${label}-${suffix}@${label}.${domain}`,
            passwordHash: 'unused-in-tests',
            role: 'EMPLOYEE',
            status: 'ACTIVE',
            emailVerifiedAt: new Date(),
            firstName: name,
            ...extra,
          },
        });
      const users: Record<string, string> = {};
      users.anna = (await add('anna')).id;
      users.zaproszony = (await add('zaproszony', { status: 'INVITED', emailVerifiedAt: null })).id;
      users.niepotwierdzony = (await add('niepotwierdzony', { emailVerifiedAt: null })).id;
      users.operator = (await add('operator', { role: 'SUPER_ADMIN' })).id;
      for (let i = 1; i <= 5; i += 1) users[`p${i}`] = (await add(`p${i}`)).id;
      const anna = users.anna;
      return {
        id,
        adminToken: await sign({ sub: admin!.id, organizationId: id, role: 'ORG_ADMIN', email: adminEmail }),
        employeeToken: await sign({ sub: anna, organizationId: id, role: 'EMPLOYEE', email: `anna-${label}-${suffix}@${label}.${domain}` }),
        users,
      };
    });
  }

  const assign = (org: Org, user: string, data: Record<string, unknown> = {}) =>
    tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.courseAssignment.create({ data: { organizationId: org.id, userId: org.users[user], courseId, mandatory: true, dueDate: DUE, ...data } }),
    );
  const label = (org: Org) => (org === orgA ? 'org-a' : 'org-b');
  const mailsTo = (org: Org, user: string) => sent.filter((mail) => mail.to === `${user}-${label(org)}-${suffix}@${label(org)}.${domain}`);
  const kinds = (org: Org, user: string) => mailsTo(org, user).map((mail) => mail.templateData.kind);
  const reminderRows = (org: Org) =>
    tenantPrisma.runInOrgContext(org.id, (tx) => tx.assignmentReminder.findMany({ where: { organizationId: org.id } }));

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    reminders = app.get(TrainingRemindersService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);

    jest.spyOn(app.get(EmailService), 'send').mockImplementation(async (options: SendEmailOptions, outcome?: MailOutcome) => {
      sent.push(options);
      if (outcome) outcome.result = nextResult;
      return nextResult.status === 'SENT';
    });

    const course = await prisma.course.create({
      data: { title: `Przypomnienia ${suffix}`, category: 'GENERAL_AWARENESS', durationMinutes: 12, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
    });
    courseId = course.id;
    orgA = await setupOrg('org-a');
    orgB = await setupOrg('org-b');
  });

  beforeEach(() => {
    sent.length = 0;
    nextResult = { status: 'SENT' };
    reminders.maxMailsPerOrganizationRun = 500;
    app.get<ThrottlerStorageService>(ThrottlerStorage).storage.clear();
  });

  afterEach(async () => {
    for (const org of [orgA, orgB]) {
      await tenantPrisma.runInOrgContext(org.id, async (tx) => {
        await tx.courseAssignment.deleteMany({ where: { organizationId: org.id, courseId } });
        await tx.trainingReminderSettings.deleteMany({ where: { organizationId: org.id } });
      });
    }
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { name: { endsWith: domain } } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await app.close();
  });

  it('jeden mail na okno: 7 dni przed, dzień przed i dzień po terminie (dni kalendarzowe w Warszawie); powtórki nie dublują', async () => {
    await assign(orgA, 'anna');

    await reminders.runForOrganization(orgA.id, at(3)); // termin za 7 dni
    await reminders.runForOrganization(orgA.id, at(3, 9));
    await reminders.runForOrganization(orgA.id, at(8)); // za 2 dni - DUE_SOON już był
    expect(kinds(orgA, 'anna')).toEqual(['DUE_SOON']);
    expect(mailsTo(orgA, 'anna')[0]).toMatchObject({
      templateName: 'training-reminder',
      templateData: expect.objectContaining({ courseTitle: `Przypomnienia ${suffix}`, dueDate: '10 czerwca 2030', durationMinutes: 12 }),
    });

    await reminders.runForOrganization(orgA.id, at(9)); // jutro
    await reminders.runForOrganization(orgA.id, at(9, 12));
    await reminders.runForOrganization(orgA.id, at(10)); // dziś - nic
    await reminders.runForOrganization(orgA.id, at(11)); // wczoraj minął
    await reminders.runForOrganization(orgA.id, at(12));
    await reminders.runForOrganization(orgA.id, at(19)); // ponad 7 dni po - nic

    expect(kinds(orgA, 'anna')).toEqual(['DUE_SOON', 'DUE_TOMORROW', 'OVERDUE']);
  });

  it('poza godzinami pracy (8-18 w strefie organizacji) nic nie wychodzi - także tuż po północy w dniu przed terminem', async () => {
    await assign(orgA, 'anna');
    await reminders.runForOrganization(orgA.id, new Date('2030-06-08T22:15:00Z')); // 00:15 9.06 w Warszawie
    await reminders.runForOrganization(orgA.id, at(9, 16)); // 18:15
    expect(sent).toHaveLength(0);
    await reminders.runForOrganization(orgA.id, at(9, 6)); // 08:15
    expect(kinds(orgA, 'anna')).toEqual(['DUE_TOMORROW']);
  });

  it('bez maili: ukończone, zarchiwizowane, bez terminu, konto zaproszone, niepotwierdzony e-mail, operator platformy', async () => {
    await assign(orgA, 'anna', { status: 'COMPLETED', completedAt: at(1) });
    await assign(orgA, 'anna', { archivedAt: at(1) });
    await assign(orgA, 'p1', { dueDate: null });
    await assign(orgA, 'zaproszony');
    await assign(orgA, 'niepotwierdzony');
    await assign(orgA, 'operator');

    await reminders.runForOrganization(orgA.id, at(9));

    expect(sent).toHaveLength(0);
    expect(await reminderRows(orgA)).toHaveLength(0);
  });

  it('izolacja A/B: bieg organizacji B nie wysyła maili A ani nie zapisuje jej przypomnień; złożony FK blokuje przypomnienie B do przypisania A', async () => {
    const assignmentA = await assign(orgA, 'anna');

    await reminders.runForOrganization(orgB.id, at(9));
    expect(sent).toHaveLength(0);
    expect(await reminderRows(orgB)).toHaveLength(0);
    expect(await reminderRows(orgA)).toHaveLength(0);

    await expect(
      tenantPrisma.runInOrgContext(orgB.id, (tx) =>
        tx.assignmentReminder.create({ data: { organizationId: orgB.id, assignmentId: assignmentA.id, kind: 'DUE_SOON', dueDate: DUE } }),
      ),
    ).rejects.toThrow();
  });

  it('nowy termin (zmiana przez administratora) = nowe przypomnienie', async () => {
    const assignment = await assign(orgA, 'anna');
    await reminders.runForOrganization(orgA.id, at(4));
    await tenantPrisma.runInOrgContext(orgA.id, (tx) =>
      tx.courseAssignment.update({ where: { id: assignment.id }, data: { dueDate: new Date('2030-06-11T21:59:59.999Z') } }),
    );
    await reminders.runForOrganization(orgA.id, at(4, 9));
    expect(kinds(orgA, 'anna')).toEqual(['DUE_SOON', 'DUE_SOON']);
  });

  it('dwa równoległe biegi wysyłają jeden mail', async () => {
    await assign(orgA, 'anna');
    await Promise.allSettled([reminders.runForOrganization(orgA.id, at(9)), reminders.runForOrganization(orgA.id, at(9))]);
    expect(kinds(orgA, 'anna')).toEqual(['DUE_TOMORROW']);
  });

  it('limit na bieg nie zagładza reszty: kolejne biegi obsługują następnych, każdy dostaje dokładnie jeden mail', async () => {
    for (const user of ['p1', 'p2', 'p3', 'p4', 'p5']) await assign(orgA, user);
    reminders.maxMailsPerOrganizationRun = 2;

    const runs = [];
    for (let hour = 6; hour <= 10; hour += 1) runs.push(await reminders.runForOrganization(orgA.id, at(9, hour)));

    expect(runs.map((run) => run.sent)).toEqual([2, 2, 1, 0, 0]);
    for (const user of ['p1', 'p2', 'p3', 'p4', 'p5']) expect(kinds(orgA, user)).toEqual(['DUE_TOMORROW']);
  });

  it('odrzucenie przejściowe (limit dostawcy) zwalnia zajęcie i przerywa bieg; trwałe i niepewne nie są ponawiane', async () => {
    await assign(orgA, 'p1');
    await assign(orgA, 'p2');

    nextResult = { status: 'REJECTED', code: 'HTTP_429' };
    expect(await reminders.runForOrganization(orgA.id, at(9))).toEqual({ sent: 0, failed: 1, aborted: true });
    expect(sent).toHaveLength(1);
    expect(await reminderRows(orgA)).toHaveLength(0);

    // Trwałe odrzucenie (np. adres na liście wykluczeń): obie osoby, zajęcia zostają.
    nextResult = { status: 'REJECTED', code: 'HTTP_422' };
    expect(await reminders.runForOrganization(orgA.id, at(9, 7))).toEqual({ sent: 0, failed: 2, aborted: false });
    // Wynik niepewny (nowa osoba): zajęcie zostaje.
    await assign(orgA, 'p3');
    nextResult = { status: 'UNCERTAIN', code: 'TIMEOUT_UNKNOWN' };
    expect(await reminders.runForOrganization(orgA.id, at(9, 8))).toEqual({ sent: 0, failed: 1, aborted: false });
    nextResult = { status: 'SENT' };
    expect(await reminders.runForOrganization(orgA.id, at(9, 9))).toEqual({ sent: 0, failed: 0, aborted: false });
    expect(sent).toHaveLength(4);
    expect(await reminderRows(orgA)).toHaveLength(3);
  });

  it('wyłączone przypomnienia w A: A bez maili, B dostaje; pełny bieg joba obejmuje obie organizacje', async () => {
    await assign(orgA, 'anna');
    await assign(orgB, 'anna');
    await request(app.getHttpServer())
      .put('/course-assignments/settings')
      .set('Authorization', `Bearer ${orgA.adminToken}`)
      .send({ remindersEnabled: false })
      .expect(200, { remindersEnabled: false });

    const result = await reminders.run(at(9));

    expect(result.organizationsFailed).toBe(0);
    expect(mailsTo(orgA, 'anna')).toHaveLength(0);
    expect(kinds(orgB, 'anna')).toEqual(['DUE_TOMORROW']);
  });

  it('ustawienia: domyślnie włączone, zmiana tylko we własnej organizacji, pracownik 403', async () => {
    const server = app.getHttpServer();
    await request(server).get('/course-assignments/settings').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200, { remindersEnabled: true });
    await request(server).put('/course-assignments/settings').set('Authorization', `Bearer ${orgA.adminToken}`).send({ remindersEnabled: false }).expect(200);
    await request(server).get('/course-assignments/settings').set('Authorization', `Bearer ${orgB.adminToken}`).expect(200, { remindersEnabled: true });
    await request(server).get('/course-assignments/settings').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200, { remindersEnabled: false });

    await request(server).get('/course-assignments/settings').set('Authorization', `Bearer ${orgA.employeeToken}`).expect(403);
    await request(server).put('/course-assignments/settings').set('Authorization', `Bearer ${orgA.employeeToken}`).send({ remindersEnabled: true }).expect(403);
    await request(server).put('/course-assignments/settings').set('Authorization', `Bearer ${orgA.adminToken}`).send({ remindersEnabled: 'nie' }).expect(400);
    await request(server).get('/course-assignments/settings').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200, { remindersEnabled: false });
  });

  it('dashboard: zaległość liczona z terminu - tylko we własnej organizacji', async () => {
    await assign(orgA, 'anna', { dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000) });
    const a = await request(app.getHttpServer()).get('/dashboard/overview').set('Authorization', `Bearer ${orgA.adminToken}`).expect(200);
    const b = await request(app.getHttpServer()).get('/dashboard/overview').set('Authorization', `Bearer ${orgB.adminToken}`).expect(200);
    expect(a.body.overdueCount).toBe(1);
    expect(b.body.overdueCount).toBe(0);
  });
});
