import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ASSIGNABLE_ROLES, UserStatus } from '@cyberszkolo/shared';

export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];
const USER_STATUSES = Object.values(UserStatus);

export const DEFAULT_PAGE_SIZE = 20;
/** Sortowanie listy Zespół (redesign saas, wspólny wzór listy): kolumna rosnąco albo z „-” malejąco. Bez parametru - kolejność dodania. */
export const USER_SORTS = ['name', '-name', 'email', '-email', 'department', '-department', 'role', '-role', 'status', '-status'] as const;
export type UserSort = (typeof USER_SORTS)[number];
export const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 100000;

export class ListUsersQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  departmentId?: string;

  /** Filtr roli listy Zespół - tylko role nadawane w organizacji (bez SUPER_ADMIN). */
  @IsOptional()
  @IsIn(ASSIGNABLE_ROLES)
  role?: AssignableRole;

  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: UserStatus;

  @IsOptional()
  @IsIn(USER_SORTS)
  sort?: UserSort;
}
