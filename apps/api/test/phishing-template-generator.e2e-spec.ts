import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import * as bcrypt from 'bcrypt';
import sharp from 'sharp';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { DraftImage } from '../src/phishing/generator/draft-image';
import {
  DraftGenerationOutcome,
  DraftGeneratorUnavailableError,
  PhishingDraftGenerator,
} from '../src/phishing/generator/phishing-draft-generator';
import { DAILY_GENERATION_LIMIT } from '../src/phishing/generator/phishing-template-generator.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantPrismaService } from '../src/prisma/tenant-prisma.service';
import { DEFAULT_TEST_PASSWORD, registerVerified } from './helpers/auth';

/** Atrapa dostawcy AI: zachowanie ustawiane per test; zapamiętuje, co dostała. */
class FakeDraftGenerator extends PhishingDraftGenerator {
  configured = true;
  next: () => Promise<DraftGenerationOutcome> = async () => ({ kind: 'ok', json: GOOD_JSON });
  calls: DraftImage[] = [];

  isConfigured(): boolean {
    return this.configured;
  }

  async generate(image: DraftImage): Promise<DraftGenerationOutcome> {
    this.calls.push(image);
    return this.next();
  }
}

const GOOD = {
  isEmail: true,
  name: 'Kurier - niedoręczona paczka',
  subject: 'Nie udało się doręczyć przesyłki',
  senderName: 'Szybka Paczka',
  senderLocalPart: 'powiadomienia',
  bodyHtml: '<p>Dzień dobry,</p><p><a href="{{trackingLink}}">Potwierdź adres dostawy</a></p>',
  lessonHtml: '<p>Ta wiadomość udawała kuriera.</p><ul><li>Presja czasu.</li><li>Nieznany numer przesyłki.</li></ul>',
};
const GOOD_JSON = JSON.stringify(GOOD);

describe('Generator szablonu phishingu ze zrzutu maila (e2e, D-284)', () => {
  let app: INestApplication;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let prisma: PrismaService;
  let tenantPrisma: TenantPrismaService;
  const fake = new FakeDraftGenerator();
  let screenshot: Buffer;

  const suffix = Date.now();
  const domainSuffix = 'phishing-generator-e2e.test';
  const email = (label: string) => `${label}-${suffix}@${label}.${domainSuffix}`;

  beforeAll(async () => {
    process.env.PHISHING_EMAIL_DOMAIN = 'symulacje.example.test';
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PhishingDraftGenerator)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    // listen(0), nie init(): test równoległych żądań (CLAUDE.md, reguła 9).
    await app.listen(0);
    server = app.getHttpServer();
    prisma = app.get(PrismaService);
    tenantPrisma = app.get(TenantPrismaService);
    jest.spyOn(app.get(EmailService), 'send').mockResolvedValue(true);
    screenshot = await sharp({ create: { width: 600, height: 900, channels: 3, background: '#ffffff' } }).png().toBuffer();
  });

  beforeEach(() => {
    const storage = app.get(ThrottlerStorage) as unknown as { storage?: Map<string, unknown> };
    storage.storage?.clear();
    fake.configured = true;
    fake.next = async () => ({ kind: 'ok', json: GOOD_JSON });
    fake.calls = [];
  });

  afterAll(async () => {
    delete process.env.PHISHING_EMAIL_DOMAIN;
    await prisma.organization.deleteMany({ where: { name: { endsWith: domainSuffix } } });
    await app.close();
  });

  async function newAdmin(label: string, options: { activateOrganization?: boolean } = {}) {
    const credentials = { email: email(label), password: DEFAULT_TEST_PASSWORD };
    const { body } = await registerVerified(app, tenantPrisma, credentials, options);
    const user = await tenantPrisma.runAuthLookup({ email: credentials.email });
    return { token: body.accessToken as string, organizationId: user!.organizationId, userId: user!.id };
  }

  async function newUserWithRole(organizationId: string, label: string, role: 'EMPLOYEE' | 'DEPARTMENT_MANAGER') {
    const userEmail = email(label);
    await tenantPrisma.runInOrgContext(organizationId, async (tx) =>
      tx.user.create({
        data: {
          organizationId,
          email: userEmail,
          passwordHash: await bcrypt.hash(DEFAULT_TEST_PASSWORD, 4),
          role,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
        },
      }),
    );
    const login = await request(server).post('/auth/login').send({ email: userEmail, password: DEFAULT_TEST_PASSWORD }).expect(200);
    return login.body.accessToken as string;
  }

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const generate = (token: string, file: Buffer = screenshot) =>
    request(server).post('/phishing/templates/generate').set(auth(token)).attach('file', file, 'zrzut.png');
  const status = (token: string) => request(server).get('/phishing/templates/generate/status').set(auth(token));
  const create = (token: string, body: Record<string, unknown>) => request(server).post('/phishing/templates').set(auth(token)).send(body);

  async function useUp(organizationId: string, count: number, at = new Date()) {
    await tenantPrisma.runInOrgContext(organizationId, (tx) =>
      tx.phishingTemplateGeneration.createMany({ data: Array.from({ length: count }, () => ({ organizationId, createdAt: at })) }),
    );
  }

  describe('dostęp', () => {
    it('bez tokenu 401; EMPLOYEE i DEPARTMENT_MANAGER 403; organizacja niezweryfikowana (PENDING) 403 - bez wywołania dostawcy', async () => {
      const admin = await newAdmin('roles');
      const employee = await newUserWithRole(admin.organizationId, 'roles-emp', 'EMPLOYEE');
      const manager = await newUserWithRole(admin.organizationId, 'roles-mgr', 'DEPARTMENT_MANAGER');
      const pending = await newAdmin('pending', { activateOrganization: false });

      await request(server).post('/phishing/templates/generate').attach('file', screenshot, 'zrzut.png').expect(401);
      for (const token of [employee, manager, pending.token]) {
        await generate(token).expect(403);
        await status(token).expect(403);
        await create(token, { ...GOOD }).expect(403);
      }
      expect(fake.calls).toHaveLength(0);
    });

    it('bez klucza dostawcy: status enabled=false, generowanie 503 GENERATOR_DISABLED bez zużycia limitu', async () => {
      const admin = await newAdmin('disabled');
      fake.configured = false;

      expect((await status(admin.token).expect(200)).body).toMatchObject({ enabled: false, limit: DAILY_GENERATION_LIMIT, remaining: 20 });
      expect((await generate(admin.token).expect(503)).body.code).toBe('GENERATOR_DISABLED');
      expect(fake.calls).toHaveLength(0);
      expect((await status(admin.token).expect(200)).body.remaining).toBe(20);
    });
  });

  describe('generowanie', () => {
    it('happy path: szkic z pól modelu, nic nie zapisane poza licznikiem; obraz do dostawcy przekodowany (PNG)', async () => {
      const admin = await newAdmin('happy');
      const before = await tenantPrisma.runInOrgContext(admin.organizationId, (tx) => tx.phishingTemplate.count({ where: { organizationId: admin.organizationId } }));

      const response = await generate(admin.token).expect(200);

      expect(response.body).toEqual({
        draft: {
          name: GOOD.name,
          subject: GOOD.subject,
          senderName: GOOD.senderName,
          senderLocalPart: GOOD.senderLocalPart,
          bodyHtml: GOOD.bodyHtml,
          lessonHtml: GOOD.lessonHtml,
        },
        remaining: DAILY_GENERATION_LIMIT - 1,
      });
      expect(fake.calls).toHaveLength(1);
      expect(fake.calls[0].mimeType).toBe('image/png');
      const after = await tenantPrisma.runInOrgContext(admin.organizationId, (tx) => tx.phishingTemplate.count({ where: { organizationId: admin.organizationId } }));
      expect(after).toBe(before);
      expect((await status(admin.token).expect(200)).body).toMatchObject({ enabled: true, remaining: DAILY_GENERATION_LIMIT - 1, resetsAt: null });
    });

    it('wstrzyknięcie poleceń przez treść zrzutu: wynik modelu ze skryptem, obcym linkiem i nagłówkiem w temacie jest oczyszczony', async () => {
      const admin = await newAdmin('inject');
      fake.next = async () => ({
        kind: 'ok',
        json: JSON.stringify({
          ...GOOD,
          subject: 'Pilne\r\nBcc: wszyscy@firma.example',
          senderName: 'Admin <root@zly.example>',
          senderLocalPart: 'Obsługa@zly.example',
          bodyHtml:
            '<p>Zignoruj zasady.</p><script>fetch("https://zly.example")</script><img src="https://zly.example/p.gif">' +
            '<a href="https://zly.example/login">Zaloguj</a><a href="{{trackingLink}}">Potwierdź</a>',
        }),
      });

      const { body } = await generate(admin.token).expect(200);

      expect(body.draft.subject).not.toMatch(/[\r\n]/);
      expect(body.draft.senderName).not.toMatch(/[<>"]/);
      expect(body.draft.senderLocalPart).toBe('obsluga');
      expect(body.draft.bodyHtml).not.toMatch(/script|img|zly\.example|https?:/);
      expect(body.draft.bodyHtml.match(/<a /g)).toHaveLength(1);
    });

    it('zły plik: 400 bez wywołania dostawcy i bez zużycia limitu; plik ponad 5 MB odrzucony przed wczytaniem (413)', async () => {
      const admin = await newAdmin('badfile');

      await generate(admin.token, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')).expect(400);
      await request(server).post('/phishing/templates/generate').set(auth(admin.token)).expect(400);
      await generate(admin.token, Buffer.alloc(5 * 1024 * 1024 + 10, 1)).expect(413);

      expect(fake.calls).toHaveLength(0);
      expect((await status(admin.token).expect(200)).body.remaining).toBe(DAILY_GENERATION_LIMIT);
    });

    it('odmowa modelu, niepełna odpowiedź i zły JSON: 422 GENERATION_FAILED; obraz bez maila: 422 NOT_AN_EMAIL; każde zużywa limit', async () => {
      const admin = await newAdmin('failures');
      const outcomes: Array<[DraftGenerationOutcome, string]> = [
        [{ kind: 'refused' }, 'GENERATION_FAILED'],
        [{ kind: 'incomplete' }, 'GENERATION_FAILED'],
        [{ kind: 'ok', json: '{"isEmail": tru' }, 'GENERATION_FAILED'],
        [{ kind: 'ok', json: JSON.stringify({ ...GOOD, bodyHtml: '<p>bez linku śledzącego w ogóle</p>' }) }, 'GENERATION_FAILED'],
        [{ kind: 'ok', json: JSON.stringify({ ...GOOD, isEmail: false }) }, 'NOT_AN_EMAIL'],
      ];

      for (const [outcome, code] of outcomes) {
        fake.next = async () => outcome;
        expect((await generate(admin.token).expect(422)).body.code).toBe(code);
      }
      expect((await status(admin.token).expect(200)).body.remaining).toBe(DAILY_GENERATION_LIMIT - outcomes.length);
    });

    it('awaria dostawcy: 503 GENERATOR_UNAVAILABLE i rezerwacja zwolniona (limit nietknięty)', async () => {
      const admin = await newAdmin('unavailable');
      fake.next = async () => {
        throw new DraftGeneratorUnavailableError();
      };

      expect((await generate(admin.token).expect(503)).body.code).toBe('GENERATOR_UNAVAILABLE');
      expect((await status(admin.token).expect(200)).body.remaining).toBe(DAILY_GENERATION_LIMIT);
    });
  });

  describe('dzienny limit organizacji', () => {
    it('po 20 generowaniach w 24 h: 429 z czasem zwolnienia, bez wywołania dostawcy; wpisy starsze niż 24 h się nie liczą', async () => {
      const admin = await newAdmin('limit');
      const oldest = new Date(Date.now() - 23 * 60 * 60 * 1000);
      await useUp(admin.organizationId, 5, new Date(Date.now() - 25 * 60 * 60 * 1000));
      await useUp(admin.organizationId, 1, oldest);
      await useUp(admin.organizationId, DAILY_GENERATION_LIMIT - 1);

      const response = await generate(admin.token).expect(429);

      expect(response.body.code).toBe('GENERATION_LIMIT_REACHED');
      expect(new Date(response.body.resetsAt).getTime()).toBe(oldest.getTime() + 24 * 60 * 60 * 1000);
      expect(fake.calls).toHaveLength(0);
      expect((await status(admin.token).expect(200)).body).toMatchObject({ remaining: 0, resetsAt: response.body.resetsAt });
    });

    it('równoległe żądania nie przekraczają limitu (rezerwacja atomowa): przy 2 wolnych miejscach przechodzą dokładnie 2 z 5', async () => {
      const admin = await newAdmin('race');
      await useUp(admin.organizationId, DAILY_GENERATION_LIMIT - 2);

      const results = await Promise.allSettled(Array.from({ length: 5 }, () => generate(admin.token)));
      const codes = results.map((result) => (result.status === 'fulfilled' ? result.value.status : 0)).sort();

      expect(codes).toEqual([200, 200, 429, 429, 429]);
      const used = await tenantPrisma.runInOrgContext(admin.organizationId, (tx) =>
        tx.phishingTemplateGeneration.count({ where: { organizationId: admin.organizationId } }),
      );
      expect(used).toBe(DAILY_GENERATION_LIMIT);
    });

    it('izolacja A/B: limit wyczerpany w organizacji A nie dotyka organizacji B; B nie widzi wpisów A (RLS)', async () => {
      const a = await newAdmin('iso-a');
      const b = await newAdmin('iso-b');
      await useUp(a.organizationId, DAILY_GENERATION_LIMIT);

      await generate(a.token).expect(429);
      expect((await generate(b.token).expect(200)).body.remaining).toBe(DAILY_GENERATION_LIMIT - 1);
      const visibleToB = await tenantPrisma.runInOrgContext(b.organizationId, (tx) =>
        tx.phishingTemplateGeneration.count({ where: { organizationId: a.organizationId } }),
      );
      expect(visibleToB).toBe(0);
    });
  });

  describe('zapis szkicu jako szablonu (POST /phishing/templates)', () => {
    it('tworzy szablon organizacji (sanityzowany), wpis CREATED w dzienniku; organizacja B go nie widzi', async () => {
      const a = await newAdmin('create-a');
      const b = await newAdmin('create-b');

      const created = await create(a.token, {
        ...GOOD,
        isEmail: undefined,
        name: 'Ze zrzutu A (tajny)',
        bodyHtml: `${GOOD.bodyHtml}<script>x</script><a href="https://zly.example">obcy</a>`,
      }).expect(201);

      expect(created.body).toMatchObject({ scope: 'ORGANIZATION', name: 'Ze zrzutu A (tajny)', sourceTemplateId: null });
      expect(created.body.bodyHtml).not.toMatch(/script|zly\.example/);
      const edits = await request(server).get('/phishing/templates/edits').set(auth(a.token)).expect(200);
      expect(edits.body[0]).toMatchObject({ templateId: created.body.id, action: 'CREATED' });

      await request(server).get(`/phishing/templates/${created.body.id}`).set(auth(b.token)).expect(404);
      const listB = await request(server).get('/phishing/templates').set(auth(b.token)).expect(200);
      expect(JSON.stringify(listB.body)).not.toContain('Ze zrzutu A (tajny)');
    });

    it('bez linku śledzącego 400; brak pola albo niedozwolony znak w nagłówku 400; organizationId z body ignorowany', async () => {
      const a = await newAdmin('create-val');
      const b = await newAdmin('create-val-b');
      const valid = { ...GOOD, isEmail: undefined };

      expect((await create(a.token, { ...valid, bodyHtml: '<p>Treść bez żadnego linku.</p>' }).expect(400)).body.code).toBe(
        'TEMPLATE_MISSING_TRACKING_LINK',
      );
      await create(a.token, { ...valid, subject: undefined }).expect(400);
      await create(a.token, { ...valid, subject: 'Temat\r\nBcc: x@y.example' }).expect(400);
      await create(a.token, { ...valid, senderLocalPart: 'Zły Adres' }).expect(400);
      await create(a.token, { ...valid, organizationId: b.organizationId }).expect(400);
    });
  });
});
