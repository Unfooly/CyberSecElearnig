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
 * Wpis rankingu organizacji (D-112, D-309): miejsce (remis = to samo miejsce), imię i inicjał nazwiska (bez pełnego nazwiska i e-maila -
 * ranking widzą wszyscy pracownicy organizacji), nazwa działu (kolumna makiety „ranking”, bez id), poziom, XP, przypięte osiągnięcia.
 */
export class LeaderboardEntryDto {
  rank!: number;
  userId!: string;
  firstName!: string;
  lastInitial!: string;
  department!: string | null;
  avatarUrl!: string | null;
  level!: number;
  xp!: number;
  pinned!: PinnedAchievementDto[];
}

/** Ranking: pierwsza dziesiątka + pozycja pytającego (także spoza dziesiątki); wyłączony przez admina - bez wpisów. */
export class LeaderboardDto {
  enabled!: boolean;
  /**
   * false: ranking wyłączony albo organizacja (przy scope=department - dział pytającego) poniżej LEADERBOARD_MIN_PEOPLE aktywnych osób
   * (D-309) - bez wpisów. true z pustym `top` przy scope=department: pytający nie ma działu.
   */
  available!: boolean;
  top!: LeaderboardEntryDto[];
  me!: LeaderboardEntryDto | null;
}
