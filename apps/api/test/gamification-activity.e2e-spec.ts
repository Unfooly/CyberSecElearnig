import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

// Oś czasu „Działania” na stronie osiągnięć (D-307): wyłącznie własne zdarzenia (odznaki, ukończone moduły, zgłoszone symulacje),
// stronicowanie kursorem bez zgubionych i powtórzonych pozycji przy tej samej chwili, izolacja organizacji A/B.
describe('Oś czasu osiągnięć /gamification/activity (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;

  const suffix = Date.now();
  const domainSuffix = 'gami-activity-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label.split('-')[0]}.${domainSuffix}`;
  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.now();

  let courseId: string;
  interface Org {
    organizationId: string;
    adminId: string;
    adminToken: string;
  }
  let orgA: Org;
  let orgB: Org;
  let colleagueId: string;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);

    courseId = (
      await prisma.course.create({
        data: { title: `Oś czasu kurs ${suffix}`, thumbnail: 'oś/miniatura.svg', category: 'EMAIL_SECURITY', durationMinutes: 5, contentBlocks: [{ type: 'VIDEO', url: 'https://example.test/v.mp4' }] },
      })
    ).id;

    orgA = await newOrg('a');
    orgB = await newOrg('b');
    colleagueId = await tenantPrisma.runInOrgContext(orgA.organizationId, async (tx) =>
      (await tx.user.create({ data: { organizationId: orgA.organizationId, email: email('a-kolega'), passwordHash: 'unused-in-tests', role: 'EMPLOYEE', status: 'ACTIVE' } })).id,
    );

    const firstCase = await prisma.badge.findUniqueOrThrow({ where: { code: 'first-case-closed' } });
    // Organizacja A, administrator: 25 zgłoszeń symulacji po 6 w tej samej chwili, więc granica strony (20) wypada w środku najstarszej
    // grupy remisów (pozycje 19-24 od zera). W TEJ SAMEJ chwili co ta grupa: moduł na 100% (cuid) i odznaka (uuid) - remis między typami
    // (decyduje typ, potem id) na granicy strony, na prawdziwych id z bazy.
    const boundary = new Date(now - DAY);
    await completeCourse(orgA, orgA.adminId, boundary, 100);
    await unlockBadge(orgA, orgA.adminId, firstCase.id, boundary);
    for (let i = 0; i < 25; i += 1) {
      await addReport(orgA, orgA.adminId, `a-${i}`, new Date(now - DAY + Math.floor(i / 6) * 60_000));
    }
    // Kolega z tej samej organizacji i osoba z organizacji B: ich zdarzeń administrator A nie widzi.
    await completeCourse(orgA, colleagueId, new Date(now - DAY / 2), 80);
    await addReport(orgA, colleagueId, 'a-kolega', new Date(now - DAY / 3));
    await completeCourse(orgB, orgB.adminId, new Date(now - DAY / 4), 70);
    await unlockBadge(orgB, orgB.adminId, firstCase.id, new Date(now - DAY / 5));
    await addReport(orgB, orgB.adminId, 'b-0', new Date(now - DAY / 6));
    // Zdarzenie B starsze niż granica strony A - test kursora z cudzej osi ma czego „nie zgubić”.
    await addReport(orgB, orgB.adminId, 'b-stare', new Date(now - 2 * DAY));
  });

  afterAll(async () => {
    // Najpierw organizacje (kasują przypisania kaskadowo), potem kurs (RESTRICT, B-032).
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await app.close();
  });

  beforeEach(() => {
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
  });

  async function newOrg(label: string): Promise<Org> {
    const credentials = { email: email(label), password: DEFAULT_TEST_PASSWORD };
    const { body } = await registerVerified(app, tenantPrisma, credentials);
    const admin = await tenantPrisma.runAuthLookup({ email: credentials.email });
    return { organizationId: admin!.organizationId, adminId: admin!.id, adminToken: body.accessToken };
  }

  async function completeCourse(org: Org, userId: string, completedAt: Date, score: number) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.courseAssignment.create({ data: { organizationId: org.organizationId, userId, courseId, status: 'COMPLETED', startedAt: new Date(completedAt.getTime() - 60_000), completedAt, score } }),
    );
  }

  async function unlockBadge(org: Org, userId: string, badgeId: string, unlockedAt: Date) {
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) => tx.userBadge.create({ data: { organizationId: org.organizationId, userId, badgeId, unlockedAt } }));
  }

  async function addCampaign(org: Org): Promise<string> {
    const campaign = await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaign.create({
        data: {
          organizationId: org.organizationId,
          name: 'Kampania osi czasu',
          status: 'COMPLETED',
          audienceType: 'ALL',
          templateName: 'Szablon tajny',
          subject: 'Temat, którego oś czasu nie zdradza',
          bodyHtml: '<p><a href="{{trackingLink}}">x</a></p>',
          lessonHtml: '<p>l</p>',
          senderName: 'Kurier',
          senderLocalPart: 'kurier',
          windowStart: new Date(now - 5 * DAY),
          windowEnd: new Date(now - DAY / 10),
          createdByEmail: email('a'),
        },
      }),
    );
    return campaign.id;
  }

  // Każde zgłoszenie we własnej kampanii: odbiorca jest unikalny w parze (kampania, osoba) - jedna osoba, jedno zgłoszenie na kampanię.
  async function addReport(org: Org, userId: string, label: string, reportedAt: Date) {
    const campaignId = await addCampaign(org);
    const sentAt = new Date(reportedAt.getTime() - 10 * 60_000);
    await tenantPrisma.runInOrgContext(org.organizationId, (tx) =>
      tx.phishingCampaignRecipient.create({
        data: { organizationId: org.organizationId, campaignId, userId, scheduledAt: sentAt, claimedAt: sentAt, sentAt, tokenHash: `activity-${label}-${suffix}`, reportedAt },
      }),
    );
  }

  // Accept-Language jak z przeglądarki PL: bez nagłówka API wybiera język domyślny gracza (nazwy i grafiki odznak po angielsku).
  const get = (token: string, path: string) =>
    request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${token}`).set('Accept-Language', 'pl-PL,pl;q=0.9');

  interface Item {
    key: string;
    type: string;
    at: string;
    title: string | null;
    icon: string | null;
    thumbnail: string | null;
    courseId: string | null;
    xp: number | null;
  }

  async function allPages(token: string): Promise<{ items: Item[]; pages: number }> {
    const items: Item[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const path: string = cursor ? `/gamification/activity?before=${encodeURIComponent(cursor)}` : '/gamification/activity';
      const { body } = await get(token, path).expect(200);
      expect(body.items.length).toBeLessThanOrEqual(20);
      items.push(...body.items);
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    return { items, pages };
  }

  it('organizacja A: tylko własne zdarzenia, od najnowszych, każde dokładnie raz przez wszystkie strony (także przy remisach)', async () => {
    const { items, pages } = await allPages(orgA.adminToken);

    expect(pages).toBe(2);
    expect(items).toHaveLength(27);
    expect(new Set(items.map((item) => item.key)).size).toBe(27);
    const times = items.map((item) => new Date(item.at).getTime());
    expect([...times].sort((x, y) => y - x)).toEqual(times);
    expect(items.filter((item) => item.type === 'SIMULATION_REPORTED')).toHaveLength(25);
    // Najstarsza chwila: najpierw 6 zgłoszeń, potem moduł, na końcu odznaka (klucz malejąco: S > M > B).
    expect(items.slice(-8).map((item) => item.type)).toEqual([...Array(6).fill('SIMULATION_REPORTED'), 'MODULE_COMPLETED', 'BADGE']);

    const badge = items.find((item) => item.type === 'BADGE');
    expect(badge).toMatchObject({ title: 'Pierwszy moduł ukończony', icon: 'pl/osiagniecie-pierwsza-sprawa', xp: 50, courseId: null });
    const module = items.find((item) => item.type === 'MODULE_COMPLETED');
    expect(module).toMatchObject({ title: `Oś czasu kurs ${suffix}`, thumbnail: 'oś/miniatura.svg', courseId, xp: 150 });
  });

  it('zgłoszenie symulacji: sam typ i chwila - bez kampanii, szablonu, tematu i treści', async () => {
    const { body } = await get(orgA.adminToken, '/gamification/activity').expect(200);
    const report = body.items.find((item: Item) => item.type === 'SIMULATION_REPORTED');
    expect(Object.keys(report).sort()).toEqual(['at', 'courseId', 'icon', 'key', 'thumbnail', 'title', 'type', 'xp']);
    expect(report).toMatchObject({ title: null, icon: null, thumbnail: null, courseId: null, xp: null });
    expect(JSON.stringify(body)).not.toMatch(/Szablon tajny|Temat, którego|Kampania osi czasu/);
  });

  it('izolacja: organizacja B widzi wyłącznie swoje cztery zdarzenia; żadne id z A nie przecieka (i odwrotnie)', async () => {
    const b = await allPages(orgB.adminToken);
    expect(b.items.map((item) => item.type).sort()).toEqual(['BADGE', 'MODULE_COMPLETED', 'SIMULATION_REPORTED', 'SIMULATION_REPORTED']);

    const a = await allPages(orgA.adminToken);
    const aKeys = new Set(a.items.map((item) => item.key));
    expect(b.items.some((item) => aKeys.has(item.key))).toBe(false);
  });

  it('kursor z cudzej osi nie ujawnia cudzych zdarzeń: B z kursorem wskazującym rekord A dostaje tylko swoje starsze pozycje', async () => {
    const { body: first } = await get(orgA.adminToken, '/gamification/activity').expect(200);
    const foreignCursor = first.nextCursor as string;
    const { body } = await get(orgB.adminToken, `/gamification/activity?before=${encodeURIComponent(foreignCursor)}`).expect(200);
    const bItems = (await allPages(orgB.adminToken)).items;
    // Dokładnie jedno zdarzenie B jest starsze niż chwila kursora A (zgłoszenie sprzed 2 dni) - wraca tylko ono, nic z A.
    const older = bItems.filter((item) => new Date(item.at).getTime() < now - DAY);
    expect(older).toHaveLength(1);
    expect(body.items).toEqual(older);
    expect(body.nextCursor).toBeNull();
  });

  it('błędny kursor i obce parametry - 400; bez sesji - 401', async () => {
    await get(orgA.adminToken, '/gamification/activity?before=wczoraj').expect(400);
    await get(orgA.adminToken, `/gamification/activity?before=${encodeURIComponent("2026-01-01T00:00:00.000Z|BADGE:x' OR 1=1")}`).expect(400);
    await get(orgA.adminToken, `/gamification/activity?userId=${colleagueId}`).expect(400);
    await request(app.getHttpServer()).get('/gamification/activity').expect(401);
  });
});
