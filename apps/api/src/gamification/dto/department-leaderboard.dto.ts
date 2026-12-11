import { IsIn, IsOptional } from 'class-validator';

export const DEPARTMENT_PERIODS = ['quarter', 'all'] as const;
export type DepartmentPeriod = (typeof DEPARTMENT_PERIODS)[number];

/** Zapytanie rankingu działów (D-309): wyłącznie okres; organizacja i pytający z JWT (forbidNonWhitelisted odrzuca resztę). */
export class DepartmentLeaderboardQueryDto {
  @IsOptional()
  @IsIn(DEPARTMENT_PERIODS)
  period?: DepartmentPeriod;
}

/** Dział w rankingu pracownika - bez id działu i osób (tylko pola widoczne na ekranie). */
export class DepartmentLeaderboardRowDto {
  name!: string;
  /** Liczba aktywnych osób działu (mianownik punktów). */
  people!: number;
  /** 100 pkt za ukończone szkolenie, na osobę (D-240). */
  pointsPerPerson!: number;
  /** Dział pytającego („Twój dział”). */
  mine!: boolean;
}

export class DepartmentLeaderboardDto {
  enabled!: boolean;
  period!: DepartmentPeriod;
  /** Bieżący kwartał w strefie organizacji - etykieta przełącznika („Q4 2026”). */
  quarter!: { label: string; year: number };
  /** Działy od 5 aktywnych osób, posortowane po punktach; mniej niż 2 takie działy - pusto (jak liga admina). */
  departments!: DepartmentLeaderboardRowDto[];
}
