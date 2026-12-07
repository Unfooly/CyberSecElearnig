/* eslint-disable */
// Seed: PRZYKŁADOWI PRACOWNICY w istniejącej organizacji (środowisko TESTOWE / demo) - ok. 40 fikcyjnych osób w działach, z przypisanymi
// kursami (ukończone, w trakcie, po terminie), ścieżkami szkoleń, wynikami dwóch zakończonych kampanii phishingowych, zgłoszeniami
// zagrożeń i odznakami - żeby panel administratora, ranking i raporty nie były puste (decyzja właściciela 2026-12-06, D-269).
//
// Bezpieczeństwo i zasady (CLAUDE.md, Zasada nr 1):
//  - Wszystko w JEDNEJ organizacji: tej, do której należy konto SEED_ORG_ADMIN_EMAIL (ORG_ADMIN, organizacja ACTIVE). Zapisy w jednej
//    transakcji z ustawionym app.current_org_id (RLS z FORCE dotyczy też roli właściciela schematu); jedyny odczyt poza kontekstem
//    organizacji to wyszukanie konta po globalnie unikalnym e-mailu (sentinel jak w runAuthLookup i seed-org-admin.js) - wyłącznie
//    po to, by poznać organizację i sprawdzić, że wolne są adresy.
//  - Na NODE_ENV=production odmawia bez SEED_CONFIRM_TEST_ENVIRONMENT=yes-this-is-not-real-customer-data (jak seed-org-admin.js).
//  - Bez --confirm tylko wypisuje plan (nic nie zapisuje).
//  - Sam seed nie wysyła maili: przypisania z terminem dostają z góry wpisy `assignment_reminders` dla wszystkich rodzajów przypomnień
//    (D-233), więc zadanie przypomnień ich nie wybiera; zgłoszenia mają `notifiedAt` (bez powiadomienia admina); kampanie są już zakończone
//    (bez kolejki). Maile na te adresy WYŚLE natomiast zwykła praca w panelu - lista w docs/deploy-test.md (właściciel wybrał adresy
//    w prawdziwej domenie organizacji, 2026-12-06).
//  - Jedno wspólne hasło do wszystkich kont: SEED_DEMO_PASSWORD (min. 12 znaków) albo losowe, wypisane RAZ w terminalu uruchamiającego
//    (nigdzie niezapisywane). W repo nie ma żadnego hasła.
//  - Adresy: <imię>.<nazwisko>.<4 znaki z HMAC(id organizacji, osoba)>@<zweryfikowana domena organizacji> - deterministyczne (ponowny
//    bieg i --remove znajdują te same konta); sufiks zmniejsza szansę kolizji z prawdziwą skrzynką (nie jest sekretem). Imiona fikcyjne.
//  - Działy z listy muszą być bez prawdziwych kont (inaczej odmowa): menedżer przykładowy nie może widzieć wyników prawdziwych ludzi.
//
// Tryby: (brak) - plan; --confirm - utworzenie (odmowa, jeśli dane przykładowe już są); --reset-password --confirm - nowe hasło dla
// kont przykładowych; --remove --confirm - usunięcie kont przykładowych (z ich przypisaniami, zapisami, odznakami, wynikami - kaskady),
// kampanii i ścieżek z tego seeda. Zostają: działy (mogły istnieć wcześniej), zgłoszenia zagrożeń (rola aplikacji nie ma prawa DELETE
// na threat_reports - zostają bez autora) i dzienne migawki ryzyka.
//
// Plik jest zwykłym JS (obraz produkcyjny nie ma ts-node). Uruchomienie: docs/deploy-test.md, sekcja „Seed przykładowych pracowników”.
const crypto = require('crypto');
const bcrypt = require('bcrypt');

const CONFIRM_VALUE = 'yes-this-is-not-real-customer-data';
// Znacznik danych z tego seeda w polach widocznych tylko administratorowi (opis ścieżki); kampanie: createdByUserId = null + nazwa z listy.
const MARKER = 'Dane przykładowe (seed-demo-org)';
// Autor kampanii przykładowych (createdByEmail): znacznik seeda zamiast adresu prawdziwego administratora (ślad audytowy), domena .invalid.
const SEED_AUTHOR = 'seed-demo-org@dane-przykladowe.invalid';
const DAY = 24 * 60 * 60 * 1000;

const DEPARTMENTS = ['Zarząd', 'IT', 'Sprzedaż', 'Księgowość', 'HR', 'Obsługa klienta'];

// 40 fikcyjnych osób: [imię, nazwisko, dział, rola]. Pierwsza osoba działu z rolą MANAGER zostaje DEPARTMENT_MANAGER.
const PEOPLE = [
  ['Marta', 'Wiśniewska', 'Zarząd', 'MANAGER'],
  ['Tomasz', 'Zieliński', 'Zarząd'],
  ['Ewelina', 'Kaczmarek', 'Zarząd'],
  ['Paweł', 'Nowicki', 'IT', 'MANAGER'],
  ['Krzysztof', 'Wróbel', 'IT'],
  ['Agnieszka', 'Mazur', 'IT'],
  ['Michał', 'Krawczyk', 'IT'],
  ['Łukasz', 'Pawlak', 'IT'],
  ['Natalia', 'Dudek', 'IT'],
  ['Bartosz', 'Sikora', 'IT'],
  ['Katarzyna', 'Baran', 'Sprzedaż', 'MANAGER'],
  ['Adrian', 'Szymański', 'Sprzedaż'],
  ['Joanna', 'Lis', 'Sprzedaż'],
  ['Damian', 'Wieczorek', 'Sprzedaż'],
  ['Monika', 'Jabłońska', 'Sprzedaż'],
  ['Rafał', 'Majewski', 'Sprzedaż'],
  ['Karolina', 'Olszewska', 'Sprzedaż'],
  ['Sebastian', 'Stępień', 'Sprzedaż'],
  ['Aleksandra', 'Malinowska', 'Sprzedaż'],
  ['Grzegorz', 'Górski', 'Księgowość', 'MANAGER'],
  ['Beata', 'Rutkowska', 'Księgowość'],
  ['Iwona', 'Michalak', 'Księgowość'],
  ['Wojciech', 'Sobczak', 'Księgowość'],
  ['Dorota', 'Czarnecka', 'Księgowość'],
  ['Anna', 'Kowalczyk', 'HR', 'MANAGER'],
  ['Patrycja', 'Zawadzka', 'HR'],
  ['Jakub', 'Ostrowski', 'HR'],
  ['Magdalena', 'Witkowska', 'HR'],
  ['Piotr', 'Walczak', 'Obsługa klienta', 'MANAGER'],
  ['Kinga', 'Adamczyk', 'Obsługa klienta'],
  ['Mateusz', 'Kozłowski', 'Obsługa klienta'],
  ['Sylwia', 'Jankowska', 'Obsługa klienta'],
  ['Dawid', 'Wojciechowski', 'Obsługa klienta'],
  ['Weronika', 'Kwiatkowska', 'Obsługa klienta'],
  ['Kamil', 'Grabowski', 'Obsługa klienta'],
  ['Justyna', 'Pietrzak', 'Obsługa klienta'],
  ['Marcin', 'Wysocki', 'Obsługa klienta'],
  ['Paulina', 'Kubiak', 'Obsługa klienta'],
  ['Oskar', 'Laskowski', 'Obsługa klienta'],
  ['Zuzanna', 'Wilk', 'Obsługa klienta'],
];

const PATHS = [
  { name: 'Ścieżka startowa – wszyscy pracownicy', description: `${MARKER}: podstawy dla każdego pracownika.`, courses: 3, dueInDays: 30, who: () => true },
  { name: 'Ścieżka pogłębiona – IT i Zarząd', description: `${MARKER}: dla osób z szerokimi uprawnieniami.`, courses: 5, dueInDays: 45, who: (p) => p.department === 'IT' || p.department === 'Zarząd' },
];

const CAMPAIGNS = [
  { name: 'Faktura do zapłaty – test wiosenny', daysAgo: 70, rates: { click: 0.32, submit: 0.14, report: 0.18 } },
  { name: 'Reset hasła do poczty – test jesienny', daysAgo: 20, rates: { click: 0.18, submit: 0.06, report: 0.38 } },
];

const REPORTS = [
  { subject: 'Pilne: zaległa faktura FV/2026/11/482', senderText: 'ksiegowosc@faktury-online24.pl', status: 'THREAT', daysAgo: 12 },
  { subject: 'Twoja paczka czeka na dopłatę 1,99 zł', senderText: 'powiadomienia@kurier-dostawa.info', status: 'THREAT', daysAgo: 9 },
  { subject: 'Zaproszenie na webinar partnera', senderText: 'events@partner-szkolenia.pl', status: 'SAFE', daysAgo: 6 },
  { subject: 'Udostępniono Ci dokument „Premie Q4.xlsx”', senderText: 'no-reply@docs-share-secure.com', status: 'IN_REVIEW', daysAgo: 2 },
  { subject: 'Weryfikacja konta bankowego', senderText: 'bezpieczenstwo@bank-weryfikacja.net', status: 'NEW', daysAgo: 1 },
];

/** Deterministyczny generator liczb (mulberry32) z ziarna - ten sam układ danych przy każdym biegu dla tej organizacji. */
function rng(seedText) {
  let a = crypto.createHash('sha256').update(seedText).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ascii(text) {
  return text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z]/g, '');
}

/** Adres osoby przykładowej: imię.nazwisko.<4 znaki HMAC(id organizacji)>@domena - deterministyczny dla organizacji. */
function demoEmail(organizationId, person, domain) {
  const local = `${ascii(person[0])}.${ascii(person[1])}`;
  const tag = crypto.createHmac('sha256', organizationId).update(local).digest('hex').slice(0, 4);
  return `${local}.${tag}@${domain}`;
}

function levelForXp(xp) {
  return Math.floor(Math.sqrt(xp / 100)) + 1;
}

const MIN_PASSWORD_LENGTH = 12;

function randomPassword() {
  // 112 bitów losowości: 19 znaków base64url + „7a” (zawsze litera i cyfra - walidacja haseł w UI) = 21 znaków.
  return `${crypto.randomBytes(14).toString('base64url')}7a`;
}

function assertPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Hasło kont przykładowych (SEED_DEMO_PASSWORD) musi mieć co najmniej ${MIN_PASSWORD_LENGTH} znaków - seed niczego nie zmienia.`);
  }
}

function assertEnvironment(env) {
  if (env.NODE_ENV === 'production' && env.SEED_CONFIRM_TEST_ENVIRONMENT !== CONFIRM_VALUE) {
    throw new Error(
      `seed-demo-org odmawia na NODE_ENV=production. To środowisko TESTOWE bez prawdziwych klientów? Ustaw SEED_CONFIRM_TEST_ENVIRONMENT=${CONFIRM_VALUE}.`,
    );
  }
}

/** Organizacja docelowa z konta administratora (globalny e-mail - sentinel jak w runAuthLookup; zwracamy tylko id i domenę). */
async function resolveTarget(prisma, adminEmail) {
  const email = String(adminEmail || '').trim().toLowerCase();
  const match = /^[^\s@]+@([^\s@]+\.[^\s@]+)$/.exec(email);
  if (!match) throw new Error('Podaj SEED_ORG_ADMIN_EMAIL - adres administratora organizacji, w której mają powstać dane przykładowe.');
  const admin = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.bypass_tenant_rls', 'on', true)`;
    return tx.user.findUnique({ where: { email }, select: { organizationId: true, role: true, status: true } });
  });
  if (!admin || admin.role !== 'ORG_ADMIN' || admin.status !== 'ACTIVE') {
    throw new Error(`Brak aktywnego konta ORG_ADMIN ${email} - seed niczego nie zmienia.`);
  }
  const organization = await prisma.organization.findUnique({ where: { id: admin.organizationId }, select: { id: true, name: true, status: true } });
  if (!organization || organization.status !== 'ACTIVE') throw new Error('Organizacja administratora nie jest ACTIVE (zweryfikowana domena) - seed niczego nie zmienia.');
  // Domena kont przykładowych = zweryfikowana domena organizacji (DNS TXT), nie sam adres z parametru.
  const verified = await inOrg(prisma, organization.id, (tx) =>
    tx.organizationDomain.findFirst({ where: { organizationId: organization.id, verifiedAt: { not: null } }, orderBy: { verifiedAt: 'asc' }, select: { domain: true } }),
  );
  if (!verified) throw new Error('Organizacja nie ma zweryfikowanej domeny - seed niczego nie zmienia.');
  return { organizationId: organization.id, organizationName: organization.name, domain: verified.domain, adminEmail: email };
}

/** Transakcja w kontekście organizacji (RLS) - jak TenantPrismaService.runInOrgContext. */
function inOrg(prisma, organizationId, fn) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_org_id', ${organizationId}, true)`;
      return fn(tx);
    },
    { timeout: 120000, maxWait: 10000 },
  );
}

function plannedPeople(target) {
  const managerTaken = new Set();
  return PEOPLE.map((row) => {
    const [firstName, lastName, department, kind] = row;
    const manager = kind === 'MANAGER' && !managerTaken.has(department);
    if (manager) managerTaken.add(department);
    return {
      firstName,
      lastName,
      department,
      role: manager ? 'DEPARTMENT_MANAGER' : 'EMPLOYEE',
      isManagement: department === 'Zarząd',
      email: demoEmail(target.organizationId, row, target.domain),
    };
  });
}

/**
 * Główna funkcja. `options`: { adminEmail, mode: 'plan'|'create'|'reset-password'|'remove', password?, now? }.
 * Zwraca podsumowanie (bez hasła i hashy) - hasło wypisuje main() tylko wtedy, gdy je wylosował.
 */
async function seedDemoOrg(prisma, options, env = process.env) {
  assertEnvironment(env);
  const target = await resolveTarget(prisma, options.adminEmail);
  const people = plannedPeople(target);
  const emails = people.map((person) => person.email);
  const mode = options.mode || 'plan';
  const now = options.now || new Date();

  const existing = await inOrg(prisma, target.organizationId, (tx) =>
    tx.user.findMany({ where: { organizationId: target.organizationId, email: { in: emails } }, select: { id: true } }),
  );

  if (mode === 'plan') {
    return { mode, organizationName: target.organizationName, people: people.length, existing: existing.length, sample: samples(people) };
  }

  if (mode === 'reset-password') {
    if (existing.length === 0) throw new Error('Brak kont przykładowych w tej organizacji - najpierw utwórz je (--confirm).');
    assertPassword(options.password);
    const passwordHash = await bcrypt.hash(options.password, 12);
    const updated = await inOrg(prisma, target.organizationId, async (tx) => {
      const organizationId = target.organizationId;
      const ids = existing.map((user) => user.id);
      const result = await tx.user.updateMany({ where: { organizationId, id: { in: ids } }, data: { passwordHash, sessionsRevokedAt: now } });
      // Nowe hasło = koniec starych sesji: odświeżenie sprawdza refresh_tokens.revokedAt (jak revokeAllInTransaction przy resecie hasła).
      // Ważny access token wygasa sam (krótki czas życia) - seed nie ma dostępu do listy unieważnień w Redisie.
      await tx.refreshToken.updateMany({ where: { organizationId, userId: { in: ids }, revokedAt: null }, data: { revokedAt: now } });
      return result;
    });
    return { mode, organizationName: target.organizationName, updated: updated.count, sample: samples(people) };
  }

  if (mode === 'remove') {
    return inOrg(prisma, target.organizationId, async (tx) => {
      const organizationId = target.organizationId;
      const campaigns = await tx.phishingCampaign.deleteMany({
        where: { organizationId, createdByUserId: null, createdByEmail: SEED_AUTHOR, name: { in: CAMPAIGNS.map((c) => c.name) } },
      });
      const paths = await tx.learningPath.deleteMany({ where: { organizationId, description: { startsWith: MARKER } } });
      const users = await tx.user.deleteMany({ where: { organizationId, email: { in: emails } } });
      return { mode, organizationName: target.organizationName, users: users.count, campaigns: campaigns.count, paths: paths.count };
    });
  }

  if (mode !== 'create') throw new Error(`Nieznany tryb: ${mode}`);
  if (existing.length > 0) {
    throw new Error(`Dane przykładowe już są (${existing.length} kont) - seed niczego nie zmienia. Usuń je (--remove --confirm) albo zmień hasło (--reset-password --confirm).`);
  }
  // Adresy przykładowe nie mogą być zajęte w innej organizacji (globalny unikat) - sprawdzamy przed transakcją, jak przy imporcie.
  const takenElsewhere = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.bypass_tenant_rls', 'on', true)`;
    return tx.user.count({ where: { email: { in: emails } } });
  });
  if (takenElsewhere > 0) throw new Error('Część adresów przykładowych jest zajęta w innej organizacji - seed niczego nie zmienia.');
  // Menedżerowie przykładowi (wspólne hasło) nie mogą widzieć wyników prawdziwych ludzi: działy o nazwach z listy muszą być puste
  // (decyzja właściciela 2026-12-06 po przeglądzie bezpieczeństwa).
  const peopleInDepartments = await inOrg(prisma, target.organizationId, (tx) =>
    tx.user.count({ where: { organizationId: target.organizationId, department: { name: { in: DEPARTMENTS } } } }),
  );
  if (peopleInDepartments > 0) {
    throw new Error(`W działach ${DEPARTMENTS.join(', ')} są już prawdziwe konta (${peopleInDepartments}) - seed niczego nie zmienia (menedżerowie przykładowi widzieliby ich wyniki).`);
  }
  assertPassword(options.password);

  const passwordHash = await bcrypt.hash(options.password, 12);
  const random = rng(target.organizationId);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const daysAgo = (days) => new Date(now.getTime() - days * DAY);

  // Katalog: kursy z co najmniej jedną wersją (najnowsza wersja = przypięta), badge'e globalne jawne, szablony globalne. Bez danych
  // klienckich (tabele globalne).
  const courses = (await prisma.course.findMany({
    orderBy: { createdAt: 'asc' },
    select: { id: true, title: true, durationMinutes: true, versions: { orderBy: { version: 'desc' }, take: 1, select: { id: true, contentBlocks: true, blockCount: true } } },
  })).filter((course) => course.versions.length > 0);
  if (courses.length === 0) throw new Error('Brak kursów z wersją treści (content-import) - seed niczego nie zmienia.');
  const badges = await prisma.badge.findMany({ where: { retiredAt: null, hidden: false }, orderBy: { sortOrder: 'asc' }, select: { id: true, code: true, xpReward: true } });
  return inOrg(prisma, target.organizationId, async (tx) => {
    const organizationId = target.organizationId;
    // Szablony globalne (organizationId null) - tabela ma RLS, więc odczyt w kontekście organizacji.
    const templates = await tx.phishingTemplate.findMany({ where: { organizationId: null }, orderBy: { createdAt: 'asc' }, take: CAMPAIGNS.length });
    if (templates.length === 0) throw new Error('Brak globalnych szablonów phishingu - seed niczego nie zmienia.');
    const counts = { users: 0, assignments: 0, completed: 0, inProgress: 0, overdue: 0, enrollments: 0, badges: 0, recipients: 0, reports: 0 };

    // Działy: istniejące o tej nazwie zostają (unikat organizacja + nazwa), brakujące powstają.
    const departmentIds = {};
    for (const name of DEPARTMENTS) {
      const department = await tx.department.upsert({
        where: { organizationId_name: { organizationId, name } },
        update: {},
        create: { organizationId, name },
        select: { id: true },
      });
      departmentIds[name] = department.id;
    }

    const users = [];
    for (const person of people) {
      const joinedDaysAgo = 90 + Math.floor(random() * 120);
      const user = await tx.user.create({
        data: {
          organizationId,
          email: person.email,
          passwordHash,
          role: person.role,
          status: 'ACTIVE',
          emailVerifiedAt: daysAgo(joinedDaysAgo),
          departmentId: departmentIds[person.department],
          firstName: person.firstName,
          lastName: person.lastName,
          isManagement: person.isManagement,
          avatarUrl: pick(['fox', 'owl', 'wolf', 'eagle', 'bear', 'shield', 'robot', 'ninja']),
          createdAt: daysAgo(joinedDaysAgo),
        },
        select: { id: true },
      });
      users.push({ ...person, id: user.id, departmentId: departmentIds[person.department], completed: 0, joinedDaysAgo });
      counts.users += 1;
    }

    // Postęp osoby: „pilny” (wszystko ukończone), „typowy” albo „zaległy” - ranking i ryzyko mają rozrzut.
    const profileOf = () => {
      const r = random();
      return r < 0.35 ? 'diligent' : r < 0.8 ? 'typical' : 'behind';
    };
    const assigned = new Map(); // userId -> Set(courseId)

    async function assign(user, course, { source, mandatory, profile, dueInDays }) {
      const set = assigned.get(user.id) || new Set();
      if (set.has(course.id)) return;
      set.add(course.id);
      assigned.set(user.id, set);
      const version = course.versions[0];
      const blockIds = Array.isArray(version.contentBlocks) ? version.contentBlocks.map((block, index) => (block && block.id) || `b${index}`) : [];
      const createdDaysAgo = Math.min(user.joinedDaysAgo, 20 + Math.floor(random() * 70));
      const createdAt = daysAgo(createdDaysAgo);
      const dueDate = new Date(createdAt.getTime() + dueInDays * DAY);
      const r = random();
      const completeChance = profile === 'diligent' ? 0.95 : profile === 'typical' ? 0.6 : 0.2;
      let status;
      if (r < completeChance) status = 'COMPLETED';
      else if (dueDate < now) status = random() < 0.5 ? 'IN_PROGRESS' : 'NOT_STARTED';
      else status = random() < 0.6 ? 'IN_PROGRESS' : 'NOT_STARTED';

      const data = { organizationId, userId: user.id, courseId: course.id, courseVersionId: version.id, mandatory, source, dueDate, createdAt, status };
      if (status === 'COMPLETED') {
        const finishedDaysAgo = Math.max(1, createdDaysAgo - 1 - Math.floor(random() * Math.min(createdDaysAgo - 1, dueInDays)));
        // Nauka 8-25 min, bloki ukończone po kolei w równych odstępach - „typowy czas” modułu na dashboardzie liczy aktywny czas z tych
        // chwil (poprawka „1440 min”: wcześniej start był dzień przed ukończeniem, a wszystkie bloki miały tę samą chwilę). Czas z liczb,
        // które już są (bez dodatkowego random()), żeby reszta danych demo została taka sama.
        const completedAt = daysAgo(finishedDaysAgo);
        const learnMs = (8 + ((finishedDaysAgo * 7 + blockIds.length * 3 + user.joinedDaysAgo) % 18)) * 60 * 1000;
        const startedAt = new Date(completedAt.getTime() - learnMs);
        const stepMs = blockIds.length > 0 ? learnMs / blockIds.length : 0;
        Object.assign(data, {
          startedAt,
          completedAt,
          score: 60 + Math.floor(random() * 41),
          currentBlockIndex: Math.max(0, blockIds.length - 1),
          progress: {
            v: 2,
            blocks: Object.fromEntries(
              blockIds.map((id, i) => [
                id,
                { type: blockType(version, i), done: true, answeredAt: new Date(startedAt.getTime() + (i + 1) * stepMs).toISOString(), weight: 0 },
              ]),
            ),
            notes: [],
          },
        });
        user.completed += 1;
        counts.completed += 1;
      } else if (status === 'IN_PROGRESS') {
        const reached = Math.max(1, Math.floor(random() * Math.max(1, blockIds.length - 1)));
        const answeredAt = daysAgo(Math.max(1, createdDaysAgo - 2)).toISOString();
        Object.assign(data, {
          startedAt: daysAgo(Math.max(1, createdDaysAgo - 2)),
          currentBlockIndex: reached,
          progress: { v: 2, blocks: Object.fromEntries(blockIds.slice(0, reached).map((id, i) => [id, { type: blockType(version, i), done: true, answeredAt, weight: 0 }])), notes: [] },
        });
        counts.inProgress += 1;
      }
      if (status !== 'COMPLETED' && dueDate < now) counts.overdue += 1;
      const created = await tx.courseAssignment.create({ data, select: { id: true } });
      counts.assignments += 1;
      if (status !== 'COMPLETED') {
        // Bez maili na fikcyjne adresy: przypomnienia dla bieżącego terminu „już wysłane” (D-233 wybiera tylko przypisania bez wpisu).
        await tx.assignmentReminder.createMany({
          data: ['DUE_SOON', 'DUE_TOMORROW', 'OVERDUE'].map((kind) => ({ organizationId, assignmentId: created.id, kind, dueDate })),
          skipDuplicates: true,
        });
      }
    }

    // Ścieżki: definicja + zapisy + przypisania kursów ścieżki (źródło PATH).
    const profiles = new Map(users.map((user) => [user.id, profileOf()]));
    for (const definition of PATHS) {
      const pathCourses = courses.slice(0, Math.min(definition.courses, courses.length));
      const path = await tx.learningPath.create({ data: { organizationId, name: definition.name, description: definition.description }, select: { id: true } });
      await tx.learningPathCourse.createMany({
        data: pathCourses.map((course, position) => ({ organizationId, pathId: path.id, courseId: course.id, position, dueInDays: definition.dueInDays })),
      });
      for (const user of users.filter(definition.who)) {
        await tx.learningPathEnrollment.create({
          data: { organizationId, userId: user.id, pathId: path.id, pathName: definition.name, courseIds: pathCourses.map((course) => course.id), assignedAt: daysAgo(Math.min(user.joinedDaysAgo, 60)) },
        });
        counts.enrollments += 1;
        for (const course of pathCourses) await assign(user, course, { source: 'PATH', mandatory: true, profile: profiles.get(user.id), dueInDays: definition.dueInDays });
      }
    }

    // Pojedyncze kursy spoza ścieżek: przypisane przez administratora albo wybrane samodzielnie z katalogu.
    for (const user of users) {
      const extra = courses.filter((course) => !(assigned.get(user.id) || new Set()).has(course.id));
      for (const course of extra) {
        if (random() < 0.55) await assign(user, course, { source: random() < 0.7 ? 'ADMIN' : 'SELF', mandatory: random() < 0.5, profile: profiles.get(user.id), dueInDays: 21 });
      }
    }

    // Odznaki i XP: tyle odznak, ile wynika z postępu (z rozrzutem); część osób przypina 1-3.
    for (const user of users) {
      const count = Math.min(badges.length, Math.floor(user.completed * 0.8 + random() * 2));
      const shuffled = [...badges].sort(() => random() - 0.5).slice(0, count);
      if (shuffled.length > 0) {
        await tx.userBadge.createMany({
          data: shuffled.map((badge) => ({ organizationId, userId: user.id, badgeId: badge.id, unlockedAt: daysAgo(1 + Math.floor(random() * 60)) })),
        });
        counts.badges += shuffled.length;
      }
      const xp = user.completed * 120 + shuffled.reduce((sum, badge) => sum + badge.xpReward, 0) + Math.floor(random() * 60);
      const pinned = random() < 0.6 ? shuffled.slice(0, 1 + Math.floor(random() * 3)).map((badge) => badge.code) : [];
      await tx.user.update({ where: { id: user.id }, data: { xp, level: levelForXp(xp), pinnedAchievements: pinned } });
    }

    // Kampanie phishingowe: zakończone, z wynikami (bez wysyłki; skróty tokenów nieznanych nikomu - bez działających linków).
    for (const [index, definition] of CAMPAIGNS.entries()) {
      const template = templates[index % templates.length];
      const windowStart = daysAgo(definition.daysAgo);
      const windowEnd = daysAgo(definition.daysAgo - 3);
      const campaign = await tx.phishingCampaign.create({
        data: {
          organizationId,
          name: definition.name,
          status: 'COMPLETED',
          audienceType: 'ALL',
          templateId: template.id,
          templateName: template.name,
          subject: template.subject,
          bodyHtml: template.bodyHtml,
          lessonHtml: template.lessonHtml,
          senderName: template.senderName,
          senderLocalPart: template.senderLocalPart,
          windowStart,
          windowEnd,
          createdByUserId: null,
          createdByEmail: SEED_AUTHOR,
          createdAt: daysAgo(definition.daysAgo + 2),
          completedAt: windowEnd,
        },
        select: { id: true },
      });
      const recipients = users.map((user) => {
        const sentAt = new Date(windowStart.getTime() + random() * (windowEnd.getTime() - windowStart.getTime()));
        const at = (hours) => new Date(sentAt.getTime() + hours * 60 * 60 * 1000);
        const clicked = random() < definition.rates.click;
        const submitted = clicked && random() < definition.rates.submit / definition.rates.click;
        const reported = !submitted && random() < definition.rates.report;
        return {
          organizationId,
          campaignId: campaign.id,
          userId: user.id,
          departmentId: user.departmentId,
          departmentName: user.department,
          scheduledAt: sentAt,
          claimedAt: sentAt,
          sentAt,
          sendAttempts: 1,
          // CHECK w bazie: wysłany/kliknięty odbiorca ma skrót tokenu. Skrót LOSOWEGO tokenu, który od razu przepada (nigdzie nie
          // zapisany ani wypisany) - żaden link śledzący /t/<token> do tych wierszy nie istnieje.
          tokenHash: crypto.createHash('sha256').update(crypto.randomBytes(32)).digest('hex'),
          clickedAt: clicked ? at(0.5 + random() * 20) : null,
          submittedAt: submitted ? at(21) : null,
          reportedAt: reported ? at(0.2 + random() * 6) : null,
        };
      });
      await tx.phishingCampaignRecipient.createMany({ data: recipients });
      counts.recipients += recipients.length;
    }

    // Zgłoszenia prawdziwych podejrzanych wiadomości (skrzynka zgłoszeń admina); notifiedAt - bez maila do administratora.
    for (const report of REPORTS) {
      const reporter = pick(users);
      const createdAt = daysAgo(report.daysAgo);
      await tx.threatReport.create({
        data: {
          organizationId,
          reporterUserId: reporter.id,
          reporterDepartmentId: reporter.departmentId,
          kind: 'REAL',
          status: report.status,
          senderText: report.senderText,
          subject: report.subject,
          senderDomain: report.senderText.split('@')[1],
          comment: 'Wygląda podejrzanie - proszę o sprawdzenie.',
          notifiedAt: createdAt,
          createdAt,
        },
      });
      counts.reports += 1;
    }

    return { mode, organizationName: target.organizationName, ...counts, sample: samples(people) };
  });
}

function blockType(version, index) {
  const block = Array.isArray(version.contentBlocks) ? version.contentBlocks[index] : null;
  return (block && typeof block.type === 'string' && block.type) || 'NARRATIVE';
}

/** Przykładowe loginy do wypisania: menedżer działu i dwie osoby bez roli kierowniczej. */
function samples(people) {
  const manager = people.find((person) => person.role === 'DEPARTMENT_MANAGER');
  const employees = people.filter((person) => person.role === 'EMPLOYEE').slice(3, 5);
  return [manager, ...employees].filter(Boolean).map((person) => ({ email: person.email, role: person.role, department: person.department }));
}

async function main(argv = process.argv.slice(2), env = process.env) {
  const confirm = argv.includes('--confirm');
  const mode = argv.includes('--remove') ? 'remove' : argv.includes('--reset-password') ? 'reset-password' : confirm ? 'create' : 'plan';
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  try {
    if (mode !== 'plan' && !confirm) {
      const plan = await seedDemoOrg(prisma, { adminEmail: env.SEED_ORG_ADMIN_EMAIL, mode: 'plan' }, env);
      console.log(`Tryb ${mode} bez --confirm: nic nie zmieniono. Organizacja „${plan.organizationName}”, konta przykładowe: ${plan.existing}.`);
      return;
    }
    const generated = !env.SEED_DEMO_PASSWORD;
    const password = env.SEED_DEMO_PASSWORD || randomPassword();
    const result = await seedDemoOrg(prisma, { adminEmail: env.SEED_ORG_ADMIN_EMAIL, mode, password }, env);
    if (mode === 'plan') {
      console.log(`PLAN (nic nie zapisano): organizacja „${result.organizationName}”, ${result.people} osób, już istnieje: ${result.existing}.`);
      console.log('Uruchom z --confirm, żeby utworzyć dane przykładowe.');
      return;
    }
    if (mode === 'remove') {
      console.log(`Usunięto z „${result.organizationName}”: kont ${result.users}, kampanii ${result.campaigns}, ścieżek ${result.paths}.`);
      console.log('Zostały: działy, zgłoszenia zagrożeń (bez autora) i dzienne migawki ryzyka.');
      return;
    }
    console.log(JSON.stringify({ ...result, sample: undefined }));
    console.log('Przykładowe konta:');
    for (const sample of result.sample) console.log(`  ${sample.email}  (${sample.role}, ${sample.department})`);
    if (generated) {
      console.log(`Wspólne hasło do wszystkich kont przykładowych (wypisane tylko teraz, nigdzie niezapisane): ${password}`);
    } else {
      console.log('Hasło: wartość z SEED_DEMO_PASSWORD.');
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`BŁĄD: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { seedDemoOrg, demoEmail, plannedPeople, CONFIRM_VALUE, MARKER, SEED_AUTHOR, DEPARTMENTS, PEOPLE, CAMPAIGNS, PATHS };
