import { AchievementRank } from '@prisma/client';

/** Przypięte osiągnięcie przy nazwisku w rankingu i na profilu (X, część 3) - tylko zdobyte, niewycofane. */
export class PinnedAchievementDto {
  code!: string;
  title!: string;
  // Plik w apps/web/public/achievements (bez rozszerzenia).
  icon!: string;
  rank!: AchievementRank | null;
}

/**
 * Wpis rankingu organizacji (D-112, D-309, D-346): miejsce (remis = to samo miejsce), imię i PEŁNE nazwisko (decyzja właściciela
 * 2026-12-15, zastępuje sam inicjał z D-112; bez e-maila - ranking widzą wszyscy pracownicy organizacji), nazwa działu (bez id),
 * poziom, XP, liczba ukończonych modułów, przypięte osiągnięcia.
 */
export class LeaderboardEntryDto {
  rank!: number;
  userId!: string;
  firstName!: string;
  /** Pełne nazwisko; null - konto bez nazwiska (wtedy klient pokazuje inicjał). */
  lastName!: string | null;
  lastInitial!: string;
  department!: string | null;
  avatarUrl!: string | null;
  level!: number;
  /** XP w wybranym okresie (`all` - łączne). */
  xp!: number;
  /**
   * Ukończone moduły katalogu z liczby wszystkich (dla każdego ta sama), zawsze za cały czas, bez wyników. Nigdy liczba przypisań:
   * przypisanie po kliknięciu w symulację zdradzałoby współpracownikom, kto kliknął (D-247).
   */
  modules!: { completed: number; total: number };
  pinned!: PinnedAchievementDto[];
}

/** Dział do filtra rankingu - tylko działy od LEADERBOARD_MIN_PEOPLE aktywnych osób. */
export class LeaderboardDepartmentDto {
  id!: string;
  name!: string;
}

/** Ranking: pierwsze LEADERBOARD_LIMIT osób + pozycja pytającego (także spoza listy); wyłączony przez admina - bez wpisów. */
export class LeaderboardDto {
  enabled!: boolean;
  /**
   * false: ranking wyłączony, organizacja (przy scope=department - dział pytającego) poniżej LEADERBOARD_MIN_PEOPLE aktywnych osób
   * (D-309) albo filtr `departmentId` spoza listy `departments` - bez wpisów. true z pustym `top`: pytający nie ma działu
   * (scope=department) albo nikt nie zdobył XP w okresie.
   */
  available!: boolean;
  /** Liczba aktywnych osób w zakresie rankingu („#1 z 42”). */
  total!: number;
  departments!: LeaderboardDepartmentDto[];
  top!: LeaderboardEntryDto[];
  /** Pytający; null - spoza zakresu (inny dział) albo bez XP w wybranym okresie. */
  me!: LeaderboardEntryDto | null;
}
