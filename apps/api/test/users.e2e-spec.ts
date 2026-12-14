import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { registerVerified } from './helpers/auth';
import { EmailService } from '../src/email/email.service';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';

describe('Zarządzanie i zapraszanie pracowników (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;

  const uniqueSuffix = Date.now();
  // Osobne domeny dla A/B - organizations.name jest unikalne (nazwa = domena).
  const orgAEmail = `admin-a-${uniqueSuffix}@org-a.users-e2e-test.test`;
  const orgBEmail = `admin-b-${uniqueSuffix}@org-b.users-e2e-test.test`;

  let orgAId: string;
  let orgBId: string;
  let orgAToken: string;
  let orgBUserId: string;
  let orgBDepartmentId: string;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);

    const orgAResponse = await registerVerified(app, tenantPrisma, { email: orgAEmail, password: 'SuperSecret123!' });
    await registerVerified(app, tenantPrisma, { email: orgBEmail, password: 'SuperSecret123!' });

    orgAToken = orgAResponse.body.accessToken;

    const orgAAdmin = await tenantPrisma.runAuthLookup({ email: orgAEmail });
    const orgBAdmin = await tenantPrisma.runAuthLookup({ email: orgBEmail });
    orgAId = orgAAdmin!.organizationId;
    orgBId = orgBAdmin!.organizationId;
    orgBUserId = orgBAdmin!.id;

    const department = await tenantPrisma.runInOrgContext(orgBId, (tx) =>
      tx.department.create({ data: { organizationId: orgBId, name: `Dział B ${uniqueSuffix}` } }),
    );
    orgBDepartmentId = department.id;
  });

  // Limity żądań (@Throttle) mają własne testy w auth.e2e-spec.ts - ten plik
  // wysyła łącznie >10 zaproszeń na minutę, więc przed każdym testem czyścimy
  // licznik throttlera (globalny APP_GUARD, więc overrideGuard go nie wyłącza).
  beforeEach(() => {
    (app.get<ThrottlerStorageService>(ThrottlerStorage)).storage.clear();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: 'users-e2e-test.test' } } });
    await prisma.organization.deleteMany({ where: { name: { endsWith: 'users-e2e-test.test' } } });
    await app.close();
  });

  async function captureInviteActivationUrl<T>(action: () => Promise<T>): Promise<{
    response: T;
    activationUrl: string | null;
  }> {
    const emailService = app.get(EmailService);
    const sendSpy = jest.spyOn(emailService, 'send').mockResolvedValue(true);

    const response = await action();

    const call = sendSpy.mock.calls[sendSpy.mock.calls.length - 1]?.[0];
    const activationUrl = call ? ((call.templateData as { activationUrl: string }).activationUrl ?? null) : null;
    sendSpy.mockRestore();

    return { response, activationUrl };
  }

  describe('Izolacja tenantów', () => {
    it('ORG_ADMIN organizacji A nie może zaprosić użytkownika do organizacji B (obcy departmentId odrzucony)', async () => {
      const response = await request(app.getHttpServer())
        .post('/users/invite')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({
          email: `cross-org-invite-${uniqueSuffix}@org-a.users-e2e-test.test`,
          firstName: 'Jan',
          lastName: 'Kowalski',
          departmentId: orgBDepartmentId,
          role: 'EMPLOYEE',
        })
        .expect(400);

      expect(response.body.message).toMatch(/dział/i);
    });

    it('ORG_ADMIN organizacji A nie może edytować użytkownika organizacji B', async () => {
      await request(app.getHttpServer())
        .patch(`/users/${orgBUserId}`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ firstName: 'Zmienione' })
        .expect(404);

      // Dane organizacji B nie zostały naruszone przez odrzuconą próbę.
      const orgBAdminAfter = await tenantPrisma.runAuthLookup({ email: orgBEmail });
      expect(orgBAdminAfter!.firstName).not.toBe('Zmienione');
    });

    it('ORG_ADMIN organizacji A nie może usunąć użytkownika organizacji B', async () => {
      await request(app.getHttpServer())
        .delete(`/users/${orgBUserId}`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(404);

      const stillExists = await tenantPrisma.runAuthLookup({ id: orgBUserId });
      expect(stillExists).not.toBeNull();
    });

    it('odrzuca dostęp bez roli ORG_ADMIN (EMPLOYEE nie może zapraszać)', async () => {
      const employeeEmail = `employee-${uniqueSuffix}@org-a.users-e2e-test.test`;
      const { activationUrl } = await captureInviteActivationUrl(() =>
        request(app.getHttpServer())
          .post('/users/invite')
          .set('Authorization', `Bearer ${orgAToken}`)
          .send({
            email: employeeEmail,
            firstName: 'Ewa',
            lastName: 'Nowak',
            role: 'EMPLOYEE',
          })
          .expect(201),
      );
      expect(activationUrl).toEqual(expect.any(String));

      const employeeUser = await tenantPrisma.runAuthLookup({ email: employeeEmail });

      // Hasło jest losowe i nieznane requestowi - jedyny sposób na realny
      // token EMPLOYEE (bez ręcznego podpisywania JWT) to przejście przez
      // reset flow, tak jak zrobiłby to prawdziwy zaproszony pracownik.
      const resetToken = new URL(activationUrl!).searchParams.get('token');
      await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: resetToken, newPassword: 'NoweHasloEmp123' })
        .expect(200);

      const employeeTokenResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: employeeEmail, password: 'NoweHasloEmp123' })
        .expect(200);

      await request(app.getHttpServer())
        .post('/users/invite')
        .set('Authorization', `Bearer ${employeeTokenResponse.body.accessToken}`)
        .send({
          email: `should-fail-${uniqueSuffix}@org-a.users-e2e-test.test`,
          firstName: 'X',
          lastName: 'Y',
          role: 'EMPLOYEE',
        })
        .expect(403);

      expect(employeeUser!.role).toBe('EMPLOYEE');

      // Lista Zespół (z liczbami całej organizacji w `summary`, D-329) tylko dla ORG_ADMIN - EMPLOYEE i DEPARTMENT_MANAGER dostają 403.
      await request(app.getHttpServer()).get('/users').set('Authorization', `Bearer ${employeeTokenResponse.body.accessToken}`).expect(403);
      await request(app.getHttpServer())
        .patch(`/users/${employeeUser!.id}`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ role: 'DEPARTMENT_MANAGER' })
        .expect(200);
      const managerLogin = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: employeeEmail, password: 'NoweHasloEmp123' }) // gitleaks:allow - hasło testowe ustawione wyżej w tym teście
        .expect(200);
      await request(app.getHttpServer()).get('/users').set('Authorization', `Bearer ${managerLogin.body.accessToken}`).expect(403);
    });
  });

  describe('Własny avatar (Topbar)', () => {
    it('GET /users/me/avatar zwraca avatar zalogowanego użytkownika (null, potem ustawiony)', async () => {
      const before = await request(app.getHttpServer())
        .get('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(200);
      expect(before.body).toEqual({ avatarUrl: null });

      await request(app.getHttpServer())
        .patch('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ avatarUrl: 'fox' })
        .expect(200);

      const after = await request(app.getHttpServer())
        .get('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(200);
      expect(after.body).toEqual({ avatarUrl: 'fox' });
    });

    it('odrzuca dostęp bez tokena', async () => {
      await request(app.getHttpServer()).get('/users/me/avatar').expect(401);
    });

    it('odrzuca avatar z niezabezpieczonym adresem http (tylko https lub preset)', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/avatar')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ avatarUrl: 'http://example.test/a.png' })
        .expect(400);
    });
  });

  describe('Walidacja imienia i nazwiska (ochrona przed phishingiem w mailu zaproszenia)', () => {
    it('odrzuca "imię" będące frazą phishingową/z cyframi i znakami specjalnymi', async () => {
      await request(app.getHttpServer())
        .post('/users/invite')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({
          email: `phish-${uniqueSuffix}@org-a.users-e2e-test.test`,
          firstName: 'Konto zablokowane: kliknij http://zly.pl',
          lastName: 'Kowalski',
          role: 'EMPLOYEE',
        })
        .expect(400);
    });

    it('akceptuje polskie znaki, apostrof i myślnik w nazwisku', async () => {
      await request(app.getHttpServer())
        .post('/users/invite')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({
          email: `nazwisko-${uniqueSuffix}@org-a.users-e2e-test.test`,
          firstName: 'Zażółć',
          lastName: "Gęślą-O'Brien",
          role: 'EMPLOYEE',
        })
        .expect(201);
    });
  });

  describe('Poprawność adresu i ponowne zaproszenie', () => {
    it('odrzuca adres ze znakami spoza ASCII w części lokalnej (dostawca e-mail ich nie przyjmuje)', async () => {
      await request(app.getHttpServer())
        .post('/users/invite')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({
          email: `adrian.poźniak-${uniqueSuffix}@org-a.users-e2e-test.test`,
          firstName: 'A',
          lastName: 'B',
          role: 'EMPLOYEE',
        })
        .expect(400);
    });

    it('resend-invite: działa dla zaproszonego, odrzuca aktywnego i konto innej organizacji', async () => {
      const email = `resend-${uniqueSuffix}@org-a.users-e2e-test.test`;
      const invited = await request(app.getHttpServer())
        .post('/users/invite')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ email, firstName: 'R', lastName: 'S', role: 'EMPLOYEE' })
        .expect(201);
      expect(typeof invited.body.inviteEmailSent).toBe('boolean');

      // Zaraz po zaproszeniu obowiązuje cooldown na ponowną wysyłkę (429).
      await request(app.getHttpServer())
        .post(`/users/${invited.body.id}/resend-invite`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(429);

      // Po cooldownie (cofamy createdAt tokenu) ponowna wysyłka działa.
      await tenantPrisma.runInOrgContext(orgAId, (tx) =>
        tx.passwordResetToken.updateMany({
          where: { userId: invited.body.id },
          data: { createdAt: new Date(Date.now() - 10 * 60_000) },
        }),
      );
      const resent = await request(app.getHttpServer())
        .post(`/users/${invited.body.id}/resend-invite`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(200);
      expect(typeof resent.body.inviteEmailSent).toBe('boolean');

      const admin = await tenantPrisma.runAuthLookup({ email: orgAEmail });
      await request(app.getHttpServer())
        .post(`/users/${admin!.id}/resend-invite`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .post(`/users/${orgBUserId}/resend-invite`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(404);
    });
  });

  describe('Ochrona administratorów', () => {
    it('ORG_ADMIN nie może zmienić własnej roli ani usunąć własnego konta', async () => {
      const admin = await tenantPrisma.runAuthLookup({ email: orgAEmail });

      await request(app.getHttpServer())
        .patch(`/users/${admin!.id}`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ role: 'EMPLOYEE' })
        .expect(400);

      await request(app.getHttpServer())
        .delete(`/users/${admin!.id}`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(400);
    });

    it('odrzuca pusty departmentId w PATCH (walidacja DTO, nie 500)', async () => {
      const admin = await tenantPrisma.runAuthLookup({ email: orgAEmail });

      await request(app.getHttpServer())
        .patch(`/users/${admin!.id}`)
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ departmentId: '' })
        .expect(400);
    });

    it('normalizuje e-mail zaproszenia do małych liter (brak duplikatów wielkością liter)', async () => {
      const email = `Case-${uniqueSuffix}@org-a.users-e2e-test.test`;
      const first = await request(app.getHttpServer())
        .post('/users/invite')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ email, firstName: 'A', lastName: 'B', role: 'EMPLOYEE' })
        .expect(201);
      expect(first.body.email).toBe(email.toLowerCase());

      await request(app.getHttpServer())
        .post('/users/invite')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({ email: email.toUpperCase().replace('LOCAL', 'local'), firstName: 'A', lastName: 'B', role: 'EMPLOYEE' })
        .expect(400);
    });
  });

  describe('Zapraszanie pojedynczego użytkownika', () => {
    it('happy path: invite tworzy usera ze statusem INVITED, aktywacja przez /auth/reset-password przełącza na ACTIVE i pozwala się zalogować', async () => {
      const inviteEmail = `invite-happy-${uniqueSuffix}@org-a.users-e2e-test.test`;

      const { response, activationUrl } = await captureInviteActivationUrl(() =>
        request(app.getHttpServer())
          .post('/users/invite')
          .set('Authorization', `Bearer ${orgAToken}`)
          .send({
            email: inviteEmail,
            firstName: 'Nowy',
            lastName: 'Pracownik',
            role: 'EMPLOYEE',
          })
          .expect(201),
      );

      expect(response.body.status).toBe('INVITED');
      expect(activationUrl).toEqual(expect.any(String));

      const invitedUser = await tenantPrisma.runAuthLookup({ email: inviteEmail });
      expect(invitedUser!.status).toBe('INVITED');

      const resetToken = new URL(activationUrl!).searchParams.get('token');
      await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({ token: resetToken, newPassword: 'PierwszeHaslo123' })
        .expect(200);

      const activatedUser = await tenantPrisma.runAuthLookup({ email: inviteEmail });
      expect(activatedUser!.status).toBe('ACTIVE');

      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: inviteEmail, password: 'PierwszeHaslo123' })
        .expect(200);
    });

    it('odrzuca zaproszenie z rolą SUPER_ADMIN', async () => {
      await request(app.getHttpServer())
        .post('/users/invite')
        .set('Authorization', `Bearer ${orgAToken}`)
        .send({
          email: `super-admin-attempt-${uniqueSuffix}@org-a.users-e2e-test.test`,
          firstName: 'X',
          lastName: 'Y',
          role: 'SUPER_ADMIN',
        })
        .expect(400);
    });
  });

  describe('Lista pracowników: paginacja i wyszukiwanie', () => {
    beforeAll(async () => {
      await tenantPrisma.runInOrgContext(orgAId, async (tx) => {
        for (const [firstName, lastName] of [
          ['Alicja', 'Zenon'],
          ['Bartosz', 'Yeti'],
          ['Celina', 'Xander'],
        ] as const) {
          await tx.user.create({
            data: {
              organizationId: orgAId,
              email: `${firstName.toLowerCase()}-${uniqueSuffix}@org-a.users-e2e-test.test`,
              passwordHash: 'unused-in-tests',
              firstName,
              lastName,
              role: 'EMPLOYEE',
            },
          });
        }
      });
    });

    it('wyszukiwanie po imieniu zwraca tylko pasujący podzbiór', async () => {
      const response = await request(app.getHttpServer())
        .get('/users')
        .query({ search: 'Alicja' })
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(200);

      expect(response.body.items).toHaveLength(1);
      expect(response.body.items[0].firstName).toBe('Alicja');
    });

    it('wyszukiwanie traktuje %, _ i \\ dosłownie (B-221)', async () => {
      const created = await tenantPrisma.runInOrgContext(orgAId, async (tx) => {
        const make = (local: string, lastName: string) =>
          tx.user.create({
            data: { organizationId: orgAId, email: `${local}-${uniqueSuffix}@org-a.users-e2e-test.test`, passwordHash: 'unused-in-tests', firstName: 'Znak', lastName, role: 'EMPLOYEE' },
          });
        return { underscore: await make('jan_k', 'Podkreslnik'), plain: await make('janxk', 'Zwykly'), percent: await make('rabat', '100%') };
      });
      const find = async (search: string) =>
        (
          await request(app.getHttpServer()).get('/users').query({ search, pageSize: 100 }).set('Authorization', `Bearer ${orgAToken}`).expect(200)
        ).body.items.map((item: { id: string }) => item.id);

      expect(await find(`jan_k-${uniqueSuffix}`)).toEqual([created.underscore.id]);
      expect(await find('100%')).toEqual([created.percent.id]);
      expect(await find('%')).toEqual([created.percent.id]);
      expect(await find('\\')).toEqual([]);
    });

    it('sortowanie po nazwisku w obu kierunkach; tylko osoby własnej organizacji; nieznany klucz = 400', async () => {
      const list = async (sort: string) =>
        (
          await request(app.getHttpServer())
            .get('/users')
            .query({ sort, pageSize: 100 })
            .set('Authorization', `Bearer ${orgAToken}`)
            .expect(200)
        ).body.items as { email: string; lastName: string | null }[];

      const ascending = await list('name');
      const named = ascending.filter((item) => ['Zenon', 'Yeti', 'Xander'].includes(item.lastName ?? ''));
      expect(named.map((item) => item.lastName)).toEqual(['Xander', 'Yeti', 'Zenon']);
      const descending = await list('-name');
      expect(descending.filter((item) => ['Zenon', 'Yeti', 'Xander'].includes(item.lastName ?? '')).map((item) => item.lastName)).toEqual([
        'Zenon',
        'Yeti',
        'Xander',
      ]);
      // Izolacja: sortowanie (także po dziale - złączenie z tabelą działów) nie dokłada osób innej organizacji.
      for (const sort of ['name', '-department', 'status']) {
        const items = await list(sort);
        expect(items.length).toBeGreaterThan(0);
        expect(items.every((item) => item.email.endsWith('@org-a.users-e2e-test.test'))).toBe(true);
      }

      await request(app.getHttpServer()).get('/users').query({ sort: 'passwordHash' }).set('Authorization', `Bearer ${orgAToken}`).expect(400);
    });

    it('sortowanie z remisami (rola) - strony po jednej osobie bez dubli i braków', async () => {
      const all = (
        await request(app.getHttpServer()).get('/users').query({ sort: 'role', pageSize: 100 }).set('Authorization', `Bearer ${orgAToken}`).expect(200)
      ).body;
      const paged: string[] = [];
      for (let page = 1; page <= all.total; page += 1) {
        const response = await request(app.getHttpServer())
          .get('/users')
          .query({ sort: 'role', pageSize: 1, page })
          .set('Authorization', `Bearer ${orgAToken}`)
          .expect(200);
        paged.push(response.body.items[0].id);
      }
      expect(paged).toEqual(all.items.map((item: { id: string }) => item.id));
      expect(new Set(paged).size).toBe(all.total);
    });

    it('filtry roli i statusu (D-329): tylko pasujące osoby własnej organizacji; SUPER_ADMIN i nieznany status = 400', async () => {
      const invited = await tenantPrisma.runInOrgContext(orgAId, (tx) =>
        tx.user.create({
          data: {
            organizationId: orgAId,
            email: `kierownik-${uniqueSuffix}@org-a.users-e2e-test.test`,
            passwordHash: 'unused-in-tests',
            firstName: 'Kira',
            lastName: 'Kierownik',
            role: 'DEPARTMENT_MANAGER',
            status: 'INVITED',
          },
        }),
      );
      const list = async (query: Record<string, string | number>) =>
        (await request(app.getHttpServer()).get('/users').query({ pageSize: 100, ...query }).set('Authorization', `Bearer ${orgAToken}`).expect(200))
          .body as { items: { id: string; email: string; role: string; status: string }[]; total: number };

      const managers = await list({ role: 'DEPARTMENT_MANAGER' });
      expect(managers.items.map((item) => item.id)).toContain(invited.id);
      expect(managers.items.every((item) => item.role === 'DEPARTMENT_MANAGER')).toBe(true);
      expect(managers.total).toBe(managers.items.length);

      const pending = await list({ status: 'INVITED' });
      expect(pending.items.map((item) => item.id)).toContain(invited.id);
      expect(pending.items.every((item) => item.status === 'INVITED')).toBe(true);

      const both = await list({ role: 'DEPARTMENT_MANAGER', status: 'ACTIVE' });
      expect(both.items.map((item) => item.id)).not.toContain(invited.id);
      // Izolacja: filtr nie dokłada osób innej organizacji (admin B jest ACTIVE i ORG_ADMIN).
      for (const query of [{ role: 'ORG_ADMIN' }, { status: 'ACTIVE' }] as Record<string, string>[]) {
        const result = await list(query);
        expect(result.items.length).toBeGreaterThan(0);
        expect(result.items.every((item) => item.email.endsWith('@org-a.users-e2e-test.test'))).toBe(true);
      }

      for (const query of [{ role: 'SUPER_ADMIN' }, { role: 'ADMIN' }, { status: 'DELETED' }]) {
        await request(app.getHttpServer()).get('/users').query(query).set('Authorization', `Bearer ${orgAToken}`).expect(400);
      }
    });

    it('summary (D-329): liczby całej własnej organizacji, niezależne od wyszukiwania, filtrów i strony', async () => {
      // Własna osoba INVITED - test nie zależy od kolejności innych testów.
      await tenantPrisma.runInOrgContext(orgAId, (tx) =>
        tx.user.create({
          data: {
            organizationId: orgAId,
            email: `zaproszona-summary-${uniqueSuffix}@org-a.users-e2e-test.test`,
            passwordHash: 'unused-in-tests',
            firstName: 'Zofia',
            lastName: 'Zaproszona',
            role: 'EMPLOYEE',
            status: 'INVITED',
          },
        }),
      );
      const countsOf = (organizationId: string) =>
        tenantPrisma.runInOrgContext(organizationId, async (tx) => {
          const [active, invited] = await Promise.all([
            tx.user.count({ where: { organizationId, status: 'ACTIVE' } }),
            tx.user.count({ where: { organizationId, status: 'INVITED' } }),
          ]);
          return { total: active + invited, active, invited };
        });
      const expected = await countsOf(orgAId);
      expect(expected.invited).toBeGreaterThan(0);

      for (const query of [{}, { search: 'Alicja' }, { status: 'INVITED', pageSize: 1, page: 2 }, { role: 'EMPLOYEE' }]) {
        const response = await request(app.getHttpServer()).get('/users').query(query).set('Authorization', `Bearer ${orgAToken}`).expect(200);
        expect(response.body.summary).toEqual(expected);
      }

      // Organizacja B widzi wyłącznie własne liczby (sam admin), nie osoby organizacji A.
      const orgBLogin = await request(app.getHttpServer()).post('/auth/login').send({ email: orgBEmail, password: 'SuperSecret123!' }).expect(200);
      const orgB = await request(app.getHttpServer()).get('/users').set('Authorization', `Bearer ${orgBLogin.body.accessToken}`).expect(200);
      expect(orgB.body.summary).toEqual(await countsOf(orgBId));
      expect(orgB.body.summary).not.toEqual(expected);
    });

    it('paginacja (pageSize=1) zwraca poprawny total i po jednym elemencie na stronę', async () => {
      const page1 = await request(app.getHttpServer())
        .get('/users')
        .query({ page: 1, pageSize: 1, search: uniqueSuffix.toString() })
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(200);

      expect(page1.body.items).toHaveLength(1);
      expect(page1.body.total).toBeGreaterThanOrEqual(3);

      const page2 = await request(app.getHttpServer())
        .get('/users')
        .query({ page: 2, pageSize: 1, search: uniqueSuffix.toString() })
        .set('Authorization', `Bearer ${orgAToken}`)
        .expect(200);

      expect(page2.body.items).toHaveLength(1);
      expect(page2.body.items[0].id).not.toBe(page1.body.items[0].id);
    });
  });
});
