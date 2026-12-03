import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AssignmentSource, Prisma } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { safeTimeZone, zonedDayStart } from '../../common/zoned-day';
import { CourseAssignmentsService, assignCourseToUsers, lockOrganizationAssignments } from '../assignments/course-assignments.service';
import { recordPathEnrollments } from './path-enrollments';
import { recordSettingChange, SettingsAuditActor } from '../../organizations/settings-audit/settings-audit';
import { AssignLearningPathDto, AssignLearningPathResult, LearningPathView, PATH_LIMITS, SaveLearningPathDto } from './learning-path.dto';

// Przypisanie ścieżki: do 20 kursów × do 5000 osób w jednej transakcji - dłuższy limit niż domyślne 5 s. Bezpieczne dla wspólnej puli
// połączeń, bo organizacja ma naraz najwyżej jedno przypisanie (lockOrganizationAssignments, bez czekania).
const ASSIGN_TX_OPTIONS = { maxWait: 5_000, timeout: 60_000 };

/** Termin kursu ze ścieżki: koniec dnia (23:59:59.999) `days` dni po dniu `now` w strefie organizacji - jak termin wybrany w UI (D-232). */
export function pathDueDate(now: Date, timeZone: string, days: number): Date {
  return new Date(zonedDayStart(now, timeZone, days + 1).getTime() - 1);
}

/**
 * Zmiany ścieżki NIS2 dla zarządu (D-241) idą w organizacji po kolei: blokada doradcza transakcji (z czekaniem - zmiana jest krótka). Bez niej
 * dwie równoległe zmiany (np. dwie nowe ścieżki zarządu) zdjęłyby stare oznaczenie i obie ustawiły nowe - częściowy indeks unikalny
 * odrzuciłby drugą jako błąd 500.
 *
 * NIEZMIENNIK: każdy zapis ustawiający `isBoardPath = true` bierze `lockBoardPath` PRZED `FOR UPDATE` wiersza ścieżki (odwrotna kolejność
 * blokad w dwóch transakcjach = zakleszczenie). Nowa ścieżka zapisu oznaczenia musi zachować tę kolejność.
 */
async function lockBoardPath(tx: Prisma.TransactionClient, organizationId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`board-path:${organizationId}`}))`;
}

type PathActor = SettingsAuditActor & { organizationId: string };

/** Wpis dziennika ustawień (B-199, D-246) o zmianie oznaczenia ścieżki zarządu; nazwa ścieżki to nie dane osobowe, a zostaje po jej usunięciu. */
function recordBoardPath(
  tx: Prisma.TransactionClient,
  actor: PathActor,
  pathId: string,
  before: { isBoardPath: boolean; name: string } | null,
  after: { isBoardPath: boolean; name: string } | null,
): Promise<boolean> {
  return recordSettingChange(tx, actor.organizationId, { userId: actor.userId, email: actor.email }, {
    kind: 'BOARD_PATH',
    objectId: pathId,
    oldValue: before,
    newValue: after,
  });
}

/** Zdejmuje oznaczenie ścieżki zarządu z pozostałych ścieżek organizacji (pod blokadą `lockBoardPath`), z wpisem w dzienniku. */
async function clearBoardPath(tx: Prisma.TransactionClient, actor: PathActor, exceptPathId?: string): Promise<void> {
  const organizationId = actor.organizationId;
  await lockBoardPath(tx, organizationId);
  // UPDATE ... RETURNING: wpisy tylko dla wierszy, z których ta transakcja NAPRAWDĘ zdjęła oznaczenie. Zdjęcie oznaczenia (edycja na false,
  // usunięcie ścieżki) nie bierze `lockBoardPath`, więc osobny odczyt mógłby zobaczyć ścieżkę równolegle odznaczoną albo usuniętą i zapisać
  // fałszywy wpis, którego w dzienniku tylko do dopisywania nie da się już poprawić.
  const cleared = await tx.$queryRaw<{ id: string; name: string }[]>`
    UPDATE "learning_paths" SET "isBoardPath" = false, "updatedAt" = CURRENT_TIMESTAMP
    WHERE "organizationId" = ${organizationId} AND "isBoardPath" = true AND "id" <> ${exceptPathId ?? ''}
    RETURNING "id", "name"`;
  for (const path of cleared) {
    await recordBoardPath(tx, actor, path.id, { isBoardPath: true, name: path.name }, { isBoardPath: false, name: path.name });
  }
}

/**
 * Ścieżki szkoleń organizacji (D-235). Szablon kursów z terminami „+N dni”; przypisanie ścieżki = zwykłe przypisanie każdego kursu
 * (wszystkie naraz, obowiązkowe, termin = koniec dnia N dni po dziś w strefie organizacji), tą samą regułą co pojedynczy kurs (D-232):
 * postęp bez zmian, istniejące przypisania tylko zaostrzane. Całość pod RLS organizacji wywołującego, bez wyjątków od Zasady nr 1.
 */
@Injectable()
export class LearningPathsService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly assignments: CourseAssignmentsService,
  ) {}

  list(organizationId: string): Promise<LearningPathView[]> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const paths = await tx.learningPath.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          description: true,
          isBoardPath: true,
          updatedAt: true,
          courses: {
            orderBy: { position: 'asc' },
            select: { courseId: true, dueInDays: true, course: { select: { title: true, durationMinutes: true } } },
          },
        },
      });
      return paths.map((path) => ({
        id: path.id,
        name: path.name,
        description: path.description,
        isBoardPath: path.isBoardPath,
        updatedAt: path.updatedAt,
        courses: path.courses.map((item) => ({
          courseId: item.courseId,
          title: item.course.title,
          durationMinutes: item.course.durationMinutes,
          dueInDays: item.dueInDays,
        })),
      }));
    });
  }

  /** organizationId i aktor wyłącznie z JWT. Zmiany oznaczenia ścieżki zarządu - wpisy w dzienniku ustawień (B-199, D-246). */
  create(actor: PathActor, dto: SaveLearningPathDto): Promise<{ id: string }> {
    const organizationId = actor.organizationId;
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Limit miękki: równoległe tworzenie może go przekroczyć o kilka ścieżek (bez serializacji; skalę ogranicza limit żądań) - świadomie.
      if ((await tx.learningPath.count({ where: { organizationId } })) >= PATH_LIMITS.maxPaths) {
        throw new BadRequestException(`Organizacja może mieć najwyżej ${PATH_LIMITS.maxPaths} ścieżek.`);
      }
      await this.ensureCoursesExist(tx, dto);
      if (dto.isBoardPath === true) await clearBoardPath(tx, actor);
      const path = await tx.learningPath.create({
        data: { organizationId, name: dto.name, description: dto.description || null, isBoardPath: dto.isBoardPath === true },
        select: { id: true },
      });
      if (dto.isBoardPath === true) await recordBoardPath(tx, actor, path.id, null, { isBoardPath: true, name: dto.name });
      await this.writeCourses(tx, organizationId, path.id, dto);
      return path;
    });
  }

  update(actor: PathActor, pathId: string, dto: SaveLearningPathDto): Promise<{ id: string }> {
    const organizationId = actor.organizationId;
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Oznaczenie ścieżki zarządu: blokada organizacji PRZED blokadą wiersza (ta sama kolejność co przy tworzeniu) - inaczej dwie
      // równoległe zmiany ścieżki zarządu mogłyby się zakleszczyć na wierszach ścieżek.
      if (dto.isBoardPath === true) await lockBoardPath(tx, organizationId);
      // Blokada wiersza ścieżki: równoległe edycje i usunięcie idą po kolei (zamiast konfliktu unikalności albo FK, czyli 500).
      const [locked] = await tx.$queryRaw<{ id: string; name: string; isBoardPath: boolean }[]>`
        SELECT "id", "name", "isBoardPath" FROM "learning_paths" WHERE "id" = ${pathId} AND "organizationId" = ${organizationId} FOR UPDATE`;
      if (!locked) throw new NotFoundException('Ścieżka nie istnieje.');
      await this.ensureCoursesExist(tx, dto);
      if (dto.isBoardPath === true) await clearBoardPath(tx, actor, pathId);
      await tx.learningPath.updateMany({
        where: { organizationId, id: pathId },
        data: { name: dto.name, description: dto.description || null, ...(dto.isBoardPath !== undefined ? { isBoardPath: dto.isBoardPath } : {}) },
      });
      // Do dziennika tylko zmiana oznaczenia (sama zmiana nazwy ścieżki to nie zmiana ustawienia).
      if (dto.isBoardPath !== undefined && dto.isBoardPath !== locked.isBoardPath) {
        await recordBoardPath(tx, actor, pathId, { isBoardPath: locked.isBoardPath, name: locked.name }, { isBoardPath: dto.isBoardPath, name: dto.name });
      }
      await tx.learningPathCourse.deleteMany({ where: { organizationId, pathId } });
      await this.writeCourses(tx, organizationId, pathId, dto);
      return { id: pathId };
    });
  }

  /**
   * Usunięcie ścieżki nie rusza przypisań, które z niej powstały (to zwykłe przypisania kursów), ani zapisów osób i wydanych certyfikatów
   * ścieżki (D-236: zapis ma kopię nazwy i listy kursów, `pathId` bez klucza obcego). Usunięcie ścieżki zarządu zdejmuje oznaczenie -
   * wpis w dzienniku (nowa wartość pusta = ścieżka usunięta).
   */
  remove(actor: PathActor, pathId: string): Promise<{ id: string }> {
    const organizationId = actor.organizationId;
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // DELETE ... RETURNING: stan oznaczenia z chwili usunięcia (atomowo, bez osobnego odczytu).
      const [deleted] = await tx.$queryRaw<{ name: string; isBoardPath: boolean }[]>`
        DELETE FROM "learning_paths" WHERE "id" = ${pathId} AND "organizationId" = ${organizationId} RETURNING "name", "isBoardPath"`;
      if (!deleted) throw new NotFoundException('Ścieżka nie istnieje.');
      if (deleted.isBoardPath) await recordBoardPath(tx, actor, pathId, { isBoardPath: true, name: deleted.name }, null);
      return { id: pathId };
    });
  }

  assign(organizationId: string, pathId: string, dto: AssignLearningPathDto, now: Date = new Date()): Promise<AssignLearningPathResult> {
    return this.tenantPrisma.runInOrgContext(
      organizationId,
      async (tx) => {
        await lockOrganizationAssignments(tx, organizationId);
        return assignPathToUsers(tx, organizationId, pathId, (t) => this.assignments.resolveAudienceIds(t, organizationId, dto), now, 'PATH');
      },
      ASSIGN_TX_OPTIONS,
    );
  }

  private async ensureCoursesExist(tx: Prisma.TransactionClient, dto: SaveLearningPathDto) {
    const ids = dto.courses.map((item) => item.courseId);
    const found = await tx.course.count({ where: { id: { in: ids } } });
    if (found !== ids.length) throw new BadRequestException('Nieznany kurs w ścieżce.');
  }

  private async writeCourses(tx: Prisma.TransactionClient, organizationId: string, pathId: string, dto: SaveLearningPathDto) {
    await tx.learningPathCourse.createMany({
      data: dto.courses.map((item, position) => ({ organizationId, pathId, courseId: item.courseId, position, dueInDays: item.dueInDays })),
    });
  }
}

/**
 * Przypisanie ścieżki osobom w BIEŻĄCEJ transakcji (kontekst organizacji, blokadę `lockOrganizationAssignments` bierze wołający) - rdzeń
 * `LearningPathsService.assign` i reakcji automatycznej „Nowi pracownicy” (D-244). Każdy kurs = zwykłe przypisanie (`assignCourseToUsers`,
 * obowiązkowe, termin z pozycji ścieżki), potem zapis ścieżki osoby (D-236). Ścieżka spoza organizacji albo nieistniejąca - 404; pusta - 400.
 * `audience` wołane dopiero po sprawdzeniu ścieżki (kolejność błędów jak dotąd).
 */
export async function assignPathToUsers(
  tx: Prisma.TransactionClient,
  organizationId: string,
  pathId: string,
  audience: (tx: Prisma.TransactionClient) => Promise<string[]>,
  now: Date,
  // Źródło nowych przypisań (D-247): PATH - administrator, AUTO_NEW_EMPLOYEES - reakcja „Nowi pracownicy”.
  source: Extract<AssignmentSource, 'PATH' | 'AUTO_NEW_EMPLOYEES'>,
): Promise<AssignLearningPathResult> {
  const path = await tx.learningPath.findFirst({ where: { organizationId, id: pathId }, select: { id: true, name: true } });
  if (!path) throw new NotFoundException('Ścieżka nie istnieje.');
  const items = await tx.learningPathCourse.findMany({
    where: { organizationId, pathId: path.id },
    orderBy: { position: 'asc' },
    select: { courseId: true, dueInDays: true },
  });
  // Pusta ścieżka (np. jej kursy usunięto z katalogu) - błąd zamiast cichego „przypisano 0 kursów”.
  if (items.length === 0) throw new BadRequestException('Ścieżka nie ma kursów - dodaj kursy przed przypisaniem.');
  const userIds = await audience(tx);
  const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
  const timeZone = safeTimeZone(organization?.timezone);
  const result: AssignLearningPathResult = {
    courses: items.length,
    people: userIds.length,
    created: 0,
    updated: 0,
    skippedCompleted: 0,
    invalidatedCertificates: 0,
  };
  for (const item of items) {
    const courseResult = await assignCourseToUsers(tx, organizationId, item.courseId, userIds, true, pathDueDate(now, timeZone, item.dueInDays), source);
    result.created += courseResult.created;
    result.updated += courseResult.updated;
    result.skippedCompleted += courseResult.skippedCompleted;
  }
  // Zapis ścieżki osoby - podstawa certyfikatu ścieżki (D-236).
  const enrollments = await recordPathEnrollments(
    tx,
    organizationId,
    path,
    items.map((item) => item.courseId),
    userIds,
    now,
  );
  result.invalidatedCertificates = enrollments.invalidatedCertificates;
  return result;
}
