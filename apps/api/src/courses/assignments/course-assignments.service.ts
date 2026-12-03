import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AssignmentSource, Prisma } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { removeCourseFromEnrollments } from '../paths/path-enrollments';
import {
  ASSIGNMENT_LIMITS,
  AssignCourseDto,
  AssignCourseResult,
  CourseAssignmentOverviewDto,
  CourseAssignmentRowDto,
  UpdateCourseAssignmentDto,
  visibleAssignmentSource,
} from './course-assignment.dto';

const INVALID_AUDIENCE = 'Nieprawidłowa lista odbiorców.';
const INVALID_DUE_DATE = 'Termin musi być w przyszłości (najpóźniej za 2 lata).';
const TOO_MANY = `Jednorazowo można przypisać kurs najwyżej ${ASSIGNMENT_LIMITS.maxUsers} osobom.`;

/**
 * Jedno przypisanie (kursu albo ścieżki) naraz na organizację (D-235, security review): blokada doradcza na czas transakcji, BEZ czekania.
 * Równoległe przypisania tej samej organizacji czekałyby na blokady wierszy i każde trzymałoby połączenie z puli (wspólnej dla wszystkich
 * organizacji) - przy dużych przypisaniach jedna organizacja mogłaby zająć całą pulę. Druga próba dostaje od razu 409. Przy okazji
 * znika ryzyko zakleszczenia dwóch ścieżek z tymi samymi kursami w innej kolejności.
 */
export async function lockOrganizationAssignments(tx: Prisma.TransactionClient, organizationId: string): Promise<void> {
  const [row] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${`course-assign:${organizationId}`})) AS locked`;
  if (!row?.locked) {
    throw new ConflictException({ message: 'Trwa inne przypisanie w Twojej organizacji - spróbuj za chwilę.', code: 'ASSIGNMENT_IN_PROGRESS' });
  }
}
const MAX_DUE_AHEAD_MS = 2 * 366 * 24 * 60 * 60 * 1000;

// Kto może dostać przypisanie: konta organizacji poza operatorem platformy (SUPER_ADMIN nie przechodzi szkoleń - D-065). Także INVITED:
// nowa osoba zobaczy kurs po aktywacji konta (onboarding).
const ASSIGNABLE_USER = { role: { not: 'SUPER_ADMIN' as const }, status: { in: ['ACTIVE' as const, 'INVITED' as const] } };

/**
 * Przypisywanie kursów przez ORG_ADMIN (D-232). Wszystko pod RLS organizacji wywołującego (`runInOrgContext`) i z jawnym filtrem po
 * `organizationId` - bez wyjątków od Zasady nr 1. Przypisanie nigdy nie rusza postępu: istniejące aktywne przypisanie (np. kurs zaczęty
 * samodzielnie) dostaje tylko termin i obowiązkowość; ukończone zostaje bez zmian.
 */
@Injectable()
export class CourseAssignmentsService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async overview(organizationId: string, now: Date = new Date()): Promise<CourseAssignmentOverviewDto[]> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const courses = await tx.course.findMany({
        orderBy: { createdAt: 'asc' },
        select: { id: true, title: true, category: true, durationMinutes: true, thumbnail: true },
      });
      const active = { organizationId, archivedAt: null };
      const [byStatus, byMandatory, overdue] = await Promise.all([
        tx.courseAssignment.groupBy({ by: ['courseId', 'status'], where: active, _count: { _all: true } }),
        tx.courseAssignment.groupBy({ by: ['courseId'], where: { ...active, mandatory: true }, _count: { _all: true } }),
        tx.courseAssignment.groupBy({
          by: ['courseId'],
          where: { ...active, status: { not: 'COMPLETED' }, dueDate: { lt: now } },
          _count: { _all: true },
        }),
      ]);
      const countOf = (rows: { courseId: string; _count: { _all: number } }[], courseId: string) =>
        rows.find((row) => row.courseId === courseId)?._count._all ?? 0;

      return courses.map((course) => {
        const statuses = byStatus.filter((row) => row.courseId === course.id);
        const ofStatus = (status: string) => statuses.find((row) => row.status === status)?._count._all ?? 0;
        return {
          courseId: course.id,
          title: course.title,
          category: course.category,
          durationMinutes: course.durationMinutes,
          thumbnail: course.thumbnail,
          assigned: statuses.reduce((sum, row) => sum + row._count._all, 0),
          mandatory: countOf(byMandatory, course.id),
          completed: ofStatus('COMPLETED'),
          inProgress: ofStatus('IN_PROGRESS'),
          overdue: countOf(overdue, course.id),
        };
      });
    });
  }

  async listForCourse(organizationId: string, courseId: string): Promise<CourseAssignmentRowDto[]> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      // Bramka wyników imiennych (D-247): przy wyłączonych - źródła automatyczne scalone (brak wiersza = wyłączone, fail-closed).
      const settings = await tx.phishingResultSettings.findUnique({ where: { organizationId }, select: { personalResultsEnabled: true } });
      const personalResultsEnabled = settings?.personalResultsEnabled === true;
      const rows = await tx.courseAssignment.findMany({
        where: { organizationId, courseId, archivedAt: null },
        select: {
          id: true,
          status: true,
          mandatory: true,
          dueDate: true,
          completedAt: true,
          source: true,
          user: {
            select: { id: true, firstName: true, lastName: true, email: true, department: { select: { name: true } } },
          },
        },
        orderBy: [{ user: { lastName: 'asc' } }, { user: { email: 'asc' } }],
        take: ASSIGNMENT_LIMITS.maxUsers,
      });
      return rows.map((row) => ({
        assignmentId: row.id,
        userId: row.user.id,
        firstName: row.user.firstName,
        lastName: row.user.lastName,
        email: row.user.email,
        departmentName: row.user.department?.name ?? null,
        status: row.status,
        mandatory: row.mandatory,
        dueDate: row.dueDate,
        completedAt: row.completedAt,
        source: visibleAssignmentSource(row.source, personalResultsEnabled),
      }));
    });
  }

  async assign(organizationId: string, dto: AssignCourseDto, now: Date = new Date()): Promise<AssignCourseResult> {
    const dueDate = dto.dueDate === undefined ? null : parseDueDate(dto.dueDate, now);
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      await lockOrganizationAssignments(tx, organizationId);
      const course = await tx.course.findUnique({ where: { id: dto.courseId }, select: { id: true } });
      if (!course) {
        throw new NotFoundException('Kurs nie istnieje.');
      }
      const userIds = await this.resolveAudience(tx, organizationId, dto);
      return assignCourseToUsers(tx, organizationId, course.id, userIds, dto.mandatory, dueDate, 'ADMIN');
    });
  }

  /** Odbiorcy (id) z organizacji wywołującego - wspólne dla przypisania kursu i ścieżki (D-235). */
  resolveAudienceIds(tx: Prisma.TransactionClient, organizationId: string, audience: Pick<AssignCourseDto, 'audience' | 'departmentIds' | 'userIds'>) {
    return this.resolveAudience(tx, organizationId, audience);
  }

  async update(organizationId: string, assignmentId: string, dto: UpdateCourseAssignmentDto, now: Date = new Date()) {
    if (dto.dueDate === undefined && dto.mandatory === undefined) {
      throw new BadRequestException('Brak zmian.');
    }
    const data: Prisma.CourseAssignmentUpdateManyMutationInput = {};
    if (dto.dueDate !== undefined) {
      data.dueDate = dto.dueDate === null ? null : parseDueDate(dto.dueDate, now);
    }
    if (dto.mandatory !== undefined) {
      data.mandatory = dto.mandatory;
    }
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const assignment = await this.findActive(tx, organizationId, assignmentId);
      if (assignment.status === 'COMPLETED') {
        throw new ConflictException('Kurs jest już ukończony - terminu nie zmienisz.');
      }
      const result = await tx.courseAssignment.updateMany({
        where: { organizationId, id: assignment.id, archivedAt: null, status: { not: 'COMPLETED' } },
        data,
      });
      if (result.count === 0) {
        throw new ConflictException('Kurs jest już ukończony - terminu nie zmienisz.');
      }
      return { assignmentId: assignment.id };
    });
  }

  /**
   * Cofnięcie przypisania. Nierozpoczęte (bez przypiętej wersji i postępu) znika; rozpoczęte zostaje jako dobrowolne (bez terminu i
   * obowiązku), żeby nie skasować czyjejś pracy. Ukończonego nie cofamy (to wynik do raportu zgodności).
   */
  async withdraw(organizationId: string, assignmentId: string): Promise<{ result: 'deleted' | 'released' }> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      const assignment = await this.findActive(tx, organizationId, assignmentId);
      if (assignment.status === 'COMPLETED') {
        throw new ConflictException('Ukończonego kursu nie można cofnąć.');
      }
      // Kurs wybrany przez pracownika samodzielnie (bez obowiązku i terminu) to jego decyzja - administrator nie usuwa go z listy.
      if (!assignment.mandatory && assignment.dueDate === null) {
        throw new ConflictException('To przypisanie jest dobrowolne - nie ma czego cofnąć.');
      }
      const deleted = await tx.courseAssignment.deleteMany({
        where: {
          organizationId,
          id: assignment.id,
          archivedAt: null,
          status: 'NOT_STARTED',
          courseVersionId: null,
          progress: { equals: Prisma.DbNull },
        },
      });
      if (deleted.count > 0) {
        await removeCourseFromEnrollments(tx, organizationId, assignment.userId, assignment.courseId);
        return { result: 'deleted' as const };
      }
      const released = await tx.courseAssignment.updateMany({
        where: { organizationId, id: assignment.id, archivedAt: null, status: { not: 'COMPLETED' } },
        data: { mandatory: false, dueDate: null },
      });
      if (released.count === 0) {
        throw new ConflictException('Ukończonego kursu nie można cofnąć.');
      }
      // Cofnięty kurs znika z zapisów ścieżek tej osoby - bez tego certyfikatu ścieżki nie dałoby się zdobyć (D-236).
      await removeCourseFromEnrollments(tx, organizationId, assignment.userId, assignment.courseId);
      return { result: 'released' as const };
    });
  }

  private async findActive(tx: Prisma.TransactionClient, organizationId: string, assignmentId: string) {
    const assignment = await tx.courseAssignment.findFirst({
      where: { organizationId, id: assignmentId, archivedAt: null },
      select: { id: true, userId: true, courseId: true, status: true, mandatory: true, dueDate: true },
    });
    if (!assignment) {
      throw new NotFoundException('Przypisanie nie istnieje.');
    }
    return assignment;
  }

  /** Odbiorcy z organizacji wywołującego; obce lub nieistniejące id => ten sam błąd (bez ujawniania, co istnieje gdzie indziej). */
  private async resolveAudience(
    tx: Prisma.TransactionClient,
    organizationId: string,
    dto: Pick<AssignCourseDto, 'audience' | 'departmentIds' | 'userIds'>,
  ): Promise<string[]> {
    const select = { id: true } as const;
    const take = ASSIGNMENT_LIMITS.maxUsers + 1;
    let users: { id: string }[];
    if (dto.audience === 'ALL') {
      if (dto.departmentIds?.length || dto.userIds?.length) {
        throw new BadRequestException(INVALID_AUDIENCE);
      }
      users = await tx.user.findMany({ where: { organizationId, ...ASSIGNABLE_USER }, select, take });
    } else if (dto.audience === 'DEPARTMENTS') {
      const ids = dto.departmentIds ?? [];
      if (ids.length === 0 || dto.userIds?.length) {
        throw new BadRequestException(INVALID_AUDIENCE);
      }
      const found = await tx.department.count({ where: { organizationId, id: { in: ids } } });
      if (found !== ids.length) {
        throw new BadRequestException(INVALID_AUDIENCE);
      }
      users = await tx.user.findMany({ where: { organizationId, ...ASSIGNABLE_USER, departmentId: { in: ids } }, select, take });
    } else {
      const ids = dto.userIds ?? [];
      if (ids.length === 0 || dto.departmentIds?.length) {
        throw new BadRequestException(INVALID_AUDIENCE);
      }
      users = await tx.user.findMany({ where: { organizationId, ...ASSIGNABLE_USER, id: { in: ids } }, select });
      if (users.length !== ids.length) {
        throw new BadRequestException(INVALID_AUDIENCE);
      }
    }
    if (users.length > ASSIGNMENT_LIMITS.maxUsers) {
      throw new BadRequestException(TOO_MANY);
    }
    return users.map((user) => user.id);
  }
}

/**
 * Przypisanie JEDNEGO kursu podanym osobom w bieżącej transakcji (kontekst organizacji) - rdzeń `assign` i przypisania ścieżki (D-235).
 * Postępu nie rusza; istniejące przypisania tylko ZAOSTRZA (obowiązek włącza, termin skraca), ukończone dostają najwyżej obowiązek.
 */
export async function assignCourseToUsers(
  tx: Prisma.TransactionClient,
  organizationId: string,
  courseId: string,
  userIds: string[],
  mandatory: boolean,
  dueDate: Date | null,
  // Kto tworzy przypisanie (D-247) - zapisywane tylko w NOWYCH wierszach; istniejące zaostrzane przypisania zachowują swoje źródło.
  source: AssignmentSource,
): Promise<AssignCourseResult> {
  if (userIds.length === 0) {
    return { created: 0, updated: 0, skippedCompleted: 0 };
  }
  const existing = await tx.courseAssignment.findMany({
    where: { organizationId, courseId, archivedAt: null, userId: { in: userIds } },
    select: { id: true, userId: true, status: true },
  });
  const completed = existing.filter((row) => row.status === 'COMPLETED');
  const open = existing.filter((row) => row.status !== 'COMPLETED');

  const taken = new Set(existing.map((row) => row.userId));
  const fresh = userIds.filter((id) => !taken.has(id));
  // skipDuplicates: równoległe samodzielne rozpoczęcie tego kursu (częściowy unikalny indeks aktywnego przypisania) nie wywraca całości;
  // taki wiersz dostaje obowiązek i termin w zaostrzeniu niżej (obejmuje wszystkich odbiorców, nie tylko `open`).
  const created = fresh.length
    ? await tx.courseAssignment.createMany({
        data: fresh.map((userId) => ({ organizationId, userId, courseId, mandatory, dueDate, source })),
        skipDuplicates: true,
      })
    : { count: 0 };

  // Istniejące przypisania tylko ZAOSTRZAMY, nigdy nie luzujemy (luzowanie wyłącznie świadomie przez PATCH /:id): obowiązek tylko
  // włączamy, termin tylko skracamy (wcześniejszy z dwóch - np. kurs po symulacji phishingowej ma już swój). Warunek statusu w zapisie:
  // ukończenie w międzyczasie nie dostaje terminu.
  const openScope = { organizationId, courseId, userId: { in: userIds }, archivedAt: null, status: { not: 'COMPLETED' as const } };
  if (mandatory) {
    await tx.courseAssignment.updateMany({ where: { ...openScope, mandatory: false }, data: { mandatory: true } });
    // Ukończony dobrowolnie przed przypisaniem obowiązkowym wlicza się do zgodności (bez terminu - jest już zrobiony).
    await tx.courseAssignment.updateMany({
      where: { organizationId, courseId, userId: { in: userIds }, archivedAt: null, status: 'COMPLETED', mandatory: false },
      data: { mandatory: true },
    });
  }
  if (dueDate) {
    await tx.courseAssignment.updateMany({
      where: { ...openScope, OR: [{ dueDate: null }, { dueDate: { gt: dueDate } }] },
      data: { dueDate },
    });
  }
  return { created: created.count, updated: open.length, skippedCompleted: completed.length };
}

function parseDueDate(value: string, now: Date): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() <= now.getTime() || date.getTime() - now.getTime() > MAX_DUE_AHEAD_MS) {
    throw new BadRequestException(INVALID_DUE_DATE);
  }
  return date;
}
