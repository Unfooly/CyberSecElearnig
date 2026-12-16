import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsNotEmpty, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { DEPARTMENT_NAME_PATTERN, MAX_DEPARTMENT_LENGTH } from '../department-name';

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Najwyżej tyle osób w jednej zmianie działu (tyle co największa strona listy Zespół). */
export const MAX_BULK_USERS = 100;

/** POST /users/departments i PATCH /users/departments/:id (D-351). Reguły nazwy jak w imporcie CSV. */
export class DepartmentNameDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value))
  @IsString()
  @IsNotEmpty({ message: 'Podaj nazwę działu.' })
  @MaxLength(MAX_DEPARTMENT_LENGTH, { message: `Nazwa działu może mieć najwyżej ${MAX_DEPARTMENT_LENGTH} znaków.` })
  @Matches(DEPARTMENT_NAME_PATTERN, { message: 'Nazwa działu nie może zaczynać się od = + - @ | ani zawierać znaków sterujących.' })
  name!: string;
}

/** PATCH /users/bulk/department (D-351): dział zaznaczonych osób; `departmentId: null` = bez działu. */
export class BulkDepartmentDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BULK_USERS, { message: `Najwyżej ${MAX_BULK_USERS} osób w jednej zmianie.` })
  @ArrayUnique({ message: 'Osoba może wystąpić tylko raz.' })
  @IsString({ each: true })
  @Matches(SAFE_ID, { each: true, message: 'Nieprawidłowy identyfikator osoby.' })
  userIds!: string[];

  // Pole wymagane: brak (undefined) to błąd, a nie „bez działu”.
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @Matches(SAFE_ID, { message: 'Nieprawidłowy identyfikator działu.' })
  departmentId!: string | null;
}
