import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { USERS_STATUS_SORT_FIELDS, type UsersStatusSortField } from '../dashboard-metrics';

export const USERS_STATUS_DEFAULT_PAGE_SIZE = 20;
export const USERS_STATUS_MAX_PAGE_SIZE = 100;

export class UsersStatusQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(USERS_STATUS_MAX_PAGE_SIZE)
  pageSize?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  departmentId?: string;

  /** Tylko te osoby, np. bieżąca strona listy Zespół (D-351): `userIds=a,b,c`. Ochrona i dziennik jak bez filtra. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.split(',') : value))
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(USERS_STATUS_MAX_PAGE_SIZE)
  @IsString({ each: true })
  @Matches(/^[A-Za-z0-9_-]{1,64}$/, { each: true, message: 'Nieprawidłowy identyfikator osoby.' })
  userIds?: string[];

  // Whitelist pól sortowania - wartość od klienta nigdy nie trafia do zapytania.
  @IsOptional()
  @IsIn(USERS_STATUS_SORT_FIELDS)
  sortBy?: UsersStatusSortField;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDir?: 'asc' | 'desc';
}
