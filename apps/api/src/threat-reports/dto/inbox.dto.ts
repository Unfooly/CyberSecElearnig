import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const REPORT_STATUSES = ['NEW', 'IN_REVIEW', 'THREAT', 'SAFE'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const NOTE_MAX_LENGTH = 1000;
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export class InboxQueryDto {
  @IsOptional()
  @IsIn(REPORT_STATUSES)
  status?: ReportStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize?: number;
}

export const REPORT_SOURCES = ['WEB', 'OUTLOOK_ADDIN'] as const;
/** Okres listy w dniach albo „all” (domyślnie - zgodność wsteczna: bez parametru lista jak dotąd obejmuje wszystko). */
export const INBOX_PERIODS = ['30', '90', '365', 'all'] as const;
export type InboxPeriod = (typeof INBOX_PERIODS)[number];
/**
 * Sortowanie: data zgłoszenia malejąco (domyślne) / rosnąco, status w kolejności NEW → SAFE / odwrotnie, `triage` (D-355) -
 * najpierw zgłoszenia do weryfikacji (nowe i w analizie), potem rozstrzygnięte; w obu grupach od najnowszych.
 */
export const INBOX_SORTS = ['-createdAt', 'createdAt', 'status', '-status', 'triage'] as const;
export type InboxSort = (typeof INBOX_SORTS)[number];
export const SEARCH_MAX_LENGTH = 100;

/**
 * Lista ORG_ADMIN (D-292): filtr statusu, źródła i okresu, szukanie po temacie i nadawcy, sortowanie, stronicowanie. Szukanie NIE
 * obejmuje zgłaszającego - lista nie ujawnia go nawet pośrednio (tożsamość tylko w audytowanych szczegółach). Widok kierownika
 * działu zostaje przy InboxQueryDto (nowe parametry dają tam 400).
 */
export class AdminInboxQueryDto extends InboxQueryDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(SEARCH_MAX_LENGTH)
  q?: string;

  @IsOptional()
  @IsIn(REPORT_SOURCES)
  source?: (typeof REPORT_SOURCES)[number];

  @IsOptional()
  @IsIn(INBOX_PERIODS)
  period?: InboxPeriod;

  @IsOptional()
  @IsIn(INBOX_SORTS)
  sort?: InboxSort;
}

export class ChangeStatusDto {
  @IsIn(REPORT_STATUSES)
  status!: ReportStatus;
}

export class AddNoteDto {
  // Treść notatki (czysty tekst); serwis sanityzuje ją i maskuje linki śledzące, a puste po sanityzacji odrzuca (400).
  @IsString()
  @MaxLength(NOTE_MAX_LENGTH)
  note!: string;
}
