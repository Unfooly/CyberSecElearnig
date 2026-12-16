import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrismaService } from '../prisma/tenant-prisma.service';
import { DepartmentOptionDto } from './dto/department-option.dto';
import { BulkDepartmentDto } from './dto/department.dto';

const NOT_FOUND = 'Nie znaleziono działu.';
const NAME_TAKEN = 'Dział o tej nazwie już istnieje.';

/** Lista działów organizacji z liczbą osób - wspólna dla odczytu i odpowiedzi po zapisie trudności (UsersService). */
export async function selectDepartments(tx: Prisma.TransactionClient, organizationId: string): Promise<DepartmentOptionDto[]> {
  const rows = await tx.department.findMany({
    where: { organizationId },
    select: { id: true, name: true, simulationDifficulty: true, _count: { select: { users: { where: { organizationId } } } } },
    orderBy: { name: 'asc' },
  });
  return rows.map(({ _count, ...department }) => ({ ...department, people: _count.users }));
}

const isUniqueViolation = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * Zarządzanie działami (D-351, zakładka „Działy” na stronie Zespół): dodanie, zmiana nazwy, usunięcie pustego działu i dział dla wielu osób
 * naraz. organizationId WYŁĄCZNIE z JWT; każde zapytanie filtruje po nim (RLS to druga linia). Dział albo osoba innej organizacji daje ten
 * sam błąd co nieistniejące.
 */
@Injectable()
export class DepartmentsService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async create(organizationId: string, name: string): Promise<DepartmentOptionDto[]> {
    return this.write(organizationId, async (tx) => {
      await this.assertNameFree(tx, organizationId, name);
      await tx.department.create({ data: { organizationId, name } });
      return selectDepartments(tx, organizationId);
    });
  }

  async rename(organizationId: string, departmentId: string, name: string): Promise<DepartmentOptionDto[]> {
    return this.write(organizationId, async (tx) => {
      await this.assertNameFree(tx, organizationId, name, departmentId);
      const { count } = await tx.department.updateMany({ where: { id: departmentId, organizationId }, data: { name } });
      if (count === 0) throw new NotFoundException(NOT_FOUND);
      return selectDepartments(tx, organizationId);
    });
  }

  /**
   * Tylko pusty dział: klucz obcy po cichu wyczyściłby dział wszystkim osobom. Blokada FOR UPDATE koliduje z FOR KEY SHARE, które bierze
   * przypisanie osoby do działu - nikt nie trafi do działu między policzeniem osób a usunięciem.
   */
  async remove(organizationId: string, departmentId: string): Promise<DepartmentOptionDto[]> {
    return this.write(organizationId, async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "departments" WHERE "id" = ${departmentId} AND "organizationId" = ${organizationId} FOR UPDATE`;
      if (locked.length === 0) throw new NotFoundException(NOT_FOUND);
      const people = await tx.user.count({ where: { organizationId, departmentId } });
      if (people > 0) throw new ConflictException('Dział ma przypisane osoby. Najpierw przenieś je do innego działu.');
      await tx.department.deleteMany({ where: { id: departmentId, organizationId } });
      return selectDepartments(tx, organizationId);
    });
  }

  /** Wszystko albo nic: osoba cudza, nieistniejąca albo usunięta w międzyczasie wycofuje całą zmianę. */
  async assignPeople(organizationId: string, dto: BulkDepartmentDto): Promise<{ updated: number }> {
    return this.tenantPrisma.runInOrgContext(organizationId, async (tx) => {
      if (dto.departmentId !== null) {
        // KEY SHARE: dział nie zniknie między sprawdzeniem a zapisem (równoległe usunięcie poczeka i zobaczy w nim osoby).
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "departments" WHERE "id" = ${dto.departmentId} AND "organizationId" = ${organizationId} FOR KEY SHARE`;
        if (locked.length === 0) throw new NotFoundException(NOT_FOUND);
      }
      const { count } = await tx.user.updateMany({ where: { organizationId, id: { in: dto.userIds } }, data: { departmentId: dto.departmentId } });
      if (count !== dto.userIds.length) throw new NotFoundException('Nie znaleziono części zaznaczonych osób. Odśwież listę i spróbuj ponownie.');
      return { updated: count };
    });
  }

  /** „IT” i „it” to dla człowieka ten sam dział; indeks w bazie rozróżnia wielkość liter, więc sprawdzamy to tutaj. */
  private async assertNameFree(tx: Prisma.TransactionClient, organizationId: string, name: string, exceptId?: string): Promise<void> {
    const departments = await tx.department.findMany({ where: { organizationId }, select: { id: true, name: true } });
    const wanted = name.toLocaleLowerCase('pl');
    if (departments.some((department) => department.id !== exceptId && department.name.toLocaleLowerCase('pl') === wanted)) {
      throw new ConflictException(NAME_TAKEN);
    }
  }

  /** Równoległe dodanie tej samej nazwy: wygrywa unikalny indeks, drugi dostaje ten sam błąd co po sprawdzeniu. */
  private async write<T>(organizationId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await this.tenantPrisma.runInOrgContext(organizationId, work);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(NAME_TAKEN);
      throw error;
    }
  }
}
