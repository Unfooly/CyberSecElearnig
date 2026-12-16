import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ManualOverdueRemindersService } from '../src/courses/reminders/manual-overdue-reminders.service';
import { EmailService } from '../src/email/email.service';
import { MailOutcome, MailResult, SendEmailOptions } from '../src/email/interfaces/send-email-options.interface';
import { JobsService } from '../src/jobs/jobs.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { registerVerified } from './helpers/auth';

// Przypomnienie o zaległych szkoleniach na żądanie (D-352): POST /course-assignments/reminders zleca zadanie, `sendBatch` wysyła. Izolacja
// A/B, role, kto dostaje mail, jeden mail dziennie na osobę (także równolegle), wybrane kursy, odrzucenie przejściowe.
describe('Przypomnienia administratora o zaległych szkoleniach (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  let reminders: ManualOverdueRemindersService;
  let enqueue: jest.SpyInstance;

  const suffix = Date.now();
  const domain = 'manual-reminders-e2e-test.test';
  const DAY = 24 * 60 * 60 * 1000;
  const past = new Date(Date.now() - 3 * DAY);
  const courseIds: string[] = [];

  interface Org {
    id: string;
    label: string;
    adminToken: string;
    users: Record<string, string>;
  }
  let orgA: Org;
  let orgB: Org;

  const sent: SendEmailOptions[] = [];
  let nextResult: MailResult = { status: 'SENT' };

  async function setupOrg(label: string): Promise<Org> {
    const jwt = app.get(JwtService);
    const secret = app.get(ConfigService).get<string>('JWT_SECRET');
    const adminEmail = `admin-${label}-${suffix}@${label}.${domain}`;
    await registerVerified(app, tenantPrisma, { email: adminEmail, password: 'SuperSecret123!' });
    const admin = await tenantPrisma.runAuthLookup({ email: adminEmail });
    const id = admin!.organizationId;
    const sign = (sub: string, role: string, email: string) => jwt.signAsync({ sub, organizationId: id, role, email }, { secret, expiresIn: '15m' });
    return tenantPrisma.runInOrgContext(id, async (tx) => {
      const users: Record<string, string> = {};
      const add = async (name: string, extra: Record<string, unknown> = {}) => {
        const user = await tx.user.create({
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
        users[name] = user.id;
      };
      await add('anna');
      await add('borys');
      await add('zaproszony', { status: 'INVITED', emailVerifiedAt: null });
      await add('operator', { role: 'SUPER_ADMIN' });
      return {
        id,
        label,
        users,
        adminToken: await sign(admin!.id, 'ORG_ADMIN', adminEmail),
      };
    });
  }

  const assign = (org: Org, user: string, course = 0, data: Record<string, unknown> = {}) =>
    tenantPrisma.runInOrgContext(org.id, (tx) =>
      tx.courseAssignment.create({
        data: { organizationId: org.id, userId: org.users[user], courseId: courseIds[course], mandatory: true, dueDate: past, ...data },
      }),
    );
  const post = (org: Org, body: object = {}, token = org.adminToken) =>
    request(app.getHttpServer()).post('/course-assignments/reminders').set('Authorization', `Bearer ${token}`).send(body);
  const recipients = () => sent.map((mail) => String(mail.to)).sort();
  const courseTitles = (mail: SendEmailOptions) => (mail.templateData.courses as { title: string }[]).map((course) => course.title).sort();

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    reminders = app.get(ManualOverdueRemindersService);
    jest.spyOn(app.get(EmailService), 'send').mockImplementation(async (options: SendEmailOptions, outcome?: MailOutcome) => {
      sent.push(options);
      if (outcome) outcome.result = nextResult;
      return nextResult.status === 'SENT';
    });
    enqueue = jest.spyOn(app.get(JobsService), 'enqueueDelayed');
    for (const name of ['Phishing', 'Hasła']) {
      const course = await prisma.course.create({
        data: { title: `${name} ${suffix}`, category: 'GENERAL_AWARENESS', durationMinutes: 12, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
      });
      courseIds.push(course.id);
    }
    orgA = await setupOrg('orga');
    orgB = await setupOrg('orgb');
  });

  beforeEach(() => {
    sent.length = 0;
    nextResult = { status: 'SENT' };
    reminders.maxPeoplePerTask = 200;
    enqueue.mockReset().mockResolvedValue(undefined);
    app.get<ThrottlerStorageService>(ThrottlerStorage).storage.clear();
  });

  afterEach(async () => {
    for (const org of [orgA, orgB]) {
      await tenantPrisma.runInOrgContext(org.id, async (tx) => {
        await tx.courseAssignment.deleteMany({ where: { organizationId: org.id } });
        await tx.riskGroupReactionRun.deleteMany({ where: { organizationId: org.id } });
      });
    }
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { name: { endsWith: domain } } });
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
    await app.close();
  });

  it('liczy odbiorców tylko własnej organizacji i zleca zadanie z samymi identyfikatorami', async () => {
    await assign(orgA, 'anna');
    await assign(orgA, 'zaproszony');
    await assign(orgA, 'operator');
    await assign(orgA, 'borys', 0, { status: 'COMPLETED', completedAt: new Date() });
    await assign(orgB, 'anna');
    await assign(orgB, 'borys');

    await post(orgA).expect(200, { recipients: 1, alreadyToday: 0, unreachable: 1 });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0].slice(0, 2)).toEqual(['manual-overdue-reminders', { organizationId: orgA.id }]);

    await reminders.sendBatch(orgA.id);
    expect(recipients()).toEqual([`anna-orga-${suffix}@orga.${domain}`]);
  });

  it('jeden mail ze wszystkimi zaległymi kursami osoby; drugi raz tego samego dnia - nic', async () => {
    await assign(orgA, 'anna', 0);
    await assign(orgA, 'anna', 1);
    await assign(orgA, 'borys', 1);

    // Przypomnienie o kursie 0: tylko Anna, ale w mailu oba jej zaległe kursy.
    await post(orgA, { courseIds: [courseIds[0]] }).expect(200, { recipients: 1, alreadyToday: 0, unreachable: 0 });
    expect(enqueue.mock.calls[0][1]).toEqual({ organizationId: orgA.id, courseIds: [courseIds[0]] });
    // Dwa równoległe zadania (podwójne kliknięcie) - jeden mail.
    await Promise.all([reminders.sendBatch(orgA.id, [courseIds[0]]), reminders.sendBatch(orgA.id, [courseIds[0]])]);
    expect(sent).toHaveLength(1);
    expect(courseTitles(sent[0])).toEqual([`Hasła ${suffix}`, `Phishing ${suffix}`]);

    enqueue.mockClear();
    await post(orgA, { courseIds: [courseIds[0]] }).expect(200, { recipients: 0, alreadyToday: 1, unreachable: 0 });
    expect(enqueue).not.toHaveBeenCalled();
    await reminders.sendBatch(orgA.id);
    // Wszystkie kursy: już tylko Borys.
    expect(sent).toHaveLength(2);
    expect(courseTitles(sent[1])).toEqual([`Hasła ${suffix}`]);
    // Następnego dnia znowu można.
    expect((await reminders.sendBatch(orgA.id, undefined, new Date(Date.now() + DAY))).sent).toBe(2);
  });

  it('limit na zadanie: reszta w kolejnym; odrzucenie przejściowe zwalnia osobę do ponowienia', async () => {
    await assign(orgA, 'anna');
    await assign(orgA, 'borys');
    reminders.maxPeoplePerTask = 1;
    expect(await reminders.sendBatch(orgA.id)).toEqual({ sent: 1, failed: 0, more: true });

    nextResult = { status: 'REJECTED', code: 'HTTP_429' };
    await expect(reminders.sendBatch(orgA.id)).rejects.toThrow('poczta niedostępna');
    nextResult = { status: 'SENT' };
    expect(await reminders.sendBatch(orgA.id)).toEqual({ sent: 1, failed: 0, more: false });
    expect(await reminders.sendBatch(orgA.id)).toEqual({ sent: 0, failed: 0, more: false });
  });

  it('niedostępna kolejka => 503', async () => {
    await assign(orgA, 'anna');
    enqueue.mockRejectedValue(new Error('Kolejka zadań niedostępna.'));
    await post(orgA).expect(503);
  });

  it('organizacja przed weryfikacją domeny: 403, a zlecone wcześniej zadanie nic nie wysyła', async () => {
    await assign(orgA, 'anna');
    await prisma.organization.update({ where: { id: orgA.id }, data: { status: 'PENDING_DOMAIN_VERIFICATION' } });
    try {
      await post(orgA).expect(403);
      expect(await reminders.sendBatch(orgA.id)).toEqual({ sent: 0, failed: 0, more: false });
    } finally {
      await prisma.organization.update({ where: { id: orgA.id }, data: { status: 'ACTIVE' } });
    }
    expect(enqueue).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });

  it('każda rola poza ORG_ADMIN 403, bez sesji 401, zła lista kursów 400', async () => {
    const secret = app.get(ConfigService).get<string>('JWT_SECRET');
    for (const role of ['EMPLOYEE', 'DEPARTMENT_MANAGER', 'SUPER_ADMIN']) {
      const token = await app
        .get(JwtService)
        .signAsync({ sub: orgA.users.anna, organizationId: orgA.id, role, email: `anna-orga-${suffix}@orga.${domain}` }, { secret, expiresIn: '15m' });
      await post(orgA, {}, token).expect(403);
    }
    await request(app.getHttpServer()).post('/course-assignments/reminders').send({}).expect(401);
    for (const body of [{ courseIds: [] }, { courseIds: null }, { courseIds: ['../x'] }, { courseIds: 'c1' }, { organizationId: orgB.id }]) {
      await post(orgA, body).expect(400);
    }
    expect(enqueue).not.toHaveBeenCalled();
  });
});
