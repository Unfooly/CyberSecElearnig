import { Bird, Bot, Cat, Dog, Feather, PawPrint, Shield, Swords, type IconComponent } from '@/components/icons';

// Ręcznie odwzorowane DTO z apps/api/src/gamification/ - ten sam,
// udokumentowany dług techniczny co przy kursach/dashboardzie (patrz
// README, sekcja "Backlog frontendu").

export interface UnlockedBadge {
  code: string;
  title: string;
  description: string;
  icon: string;
  xpReward: number;
  unlockedAt: string;
}

export interface GamificationOverview {
  avatarUrl: string | null;
  xp: number;
  level: number;
  nextLevelXp: number;
  currentLevelProgressPercent: number;
  badges: UnlockedBadge[];
}

export type AchievementRank = 'SECRET' | 'LEGENDARY' | 'MILESTONE' | 'RARE';

/**
 * Etykiety rang w UI - po polsku, jak cały interfejs (poprawki m3, pkt c; wcześniej po angielsku „jak na grafikach”, D-111/D-124 -
 * grafiki trofeów są teraz w języku szkoleń, z kompozytora).
 */
export const RANK_LABELS: Record<AchievementRank, string> = { SECRET: 'Tajne', LEGENDARY: 'Legendarne', MILESTONE: 'Kamień milowy', RARE: 'Rzadkie' };

/**
 * Osiągnięcie na profilu (GET /gamification/badges, D-111). Tajne niezdobyte przychodzi z kodem zastępczym, bez nazwy, opisu i
 * warunku (null), z grafiką zablokowaną w `icon`.
 */
export interface Badge {
  code: string;
  title: string | null;
  description: string | null;
  conditionText: string | null;
  // Nazwa pliku w public/achievements (bez rozszerzenia).
  icon: string;
  lockedIcon: string | null;
  rank: AchievementRank | null;
  hidden: boolean;
  scope: 'MODULE' | 'GLOBAL' | null;
  xpReward: number;
  isUnlocked: boolean;
  unlockedAt: string | null;
  // Pozycja wśród przypiętych (1..3, D-112) albo null.
  pinned: number | null;
}

/** Przypięte osiągnięcie przy nazwisku (ranking, nagłówek profilu; D-112). */
export interface PinnedAchievement {
  code: string;
  title: string;
  icon: string;
  rank: AchievementRank | null;
}

/** Przypięte osiągnięcia z profilu (GET /gamification/badges) w kolejności przypięcia - tylko zdobyte z nazwą (D-112). */
export function pinnedFromBadges(badges: Badge[]): PinnedAchievement[] {
  return badges
    // Tylko liczba to pozycja przypięcia - brak pola (starsza odpowiedź API) nie może dać pinezki.
    .filter((badge) => badge.isUnlocked && badge.title && typeof badge.pinned === 'number')
    .sort((a, b) => (a.pinned ?? 0) - (b.pinned ?? 0))
    .map((badge) => ({ code: badge.code, title: badge.title ?? '', icon: badge.icon, rank: badge.rank }))
    .slice(0, MAX_PINNED);
}

export const MAX_PINNED = 3;
export const PIN_LIMIT_MESSAGE = 'Możesz przypiąć maksymalnie 3 odznaki.';

/**
 * Adres grafiki trofeum z nazwy pliku z API - tylko bezpieczne nazwy (litery, cyfry, myślnik), inaczej brak grafiki. API podaje nazwę
 * z katalogiem języka szkoleń („pl/osiagniecie-…”, poprawki m3 pkt c) - heksagonalne odznaki SVG bez tekstu w public/achievements/<język>/
 * (D-261; ranga po kolorze ramki i w podpisie, zablokowana jawna = ta sama grafika w szarości, D-174). SVG tylko przez <img>.
 */
export function achievementImage(name: string | null | undefined): string | null {
  return name && /^(?:(?:pl|en)\/)?[a-z0-9-]{1,80}$/.test(name) ? `/achievements/${name}.svg` : null;
}

/** Zdarzenie osi czasu „Działania” (GET /gamification/activity, D-307). „Nowy poziom” nie ma daty w systemie - nie występuje. */
export type ActivityType = 'BADGE' | 'MODULE_COMPLETED' | 'SIMULATION_REPORTED';
export interface ActivityItem {
  key: string;
  type: ActivityType;
  at: string;
  title: string | null;
  icon: string | null;
  thumbnail: string | null;
  courseId: string | null;
  xp: number | null;
}
export interface ActivityPage {
  items: ActivityItem[];
  nextCursor: string | null;
}

const ACTIVITY_TYPES: readonly string[] = ['BADGE', 'MODULE_COMPLETED', 'SIMULATION_REPORTED'];

/** Strona osi czasu z odpowiedzi API - tylko poprawne wpisy (nieznany typ albo zła data - pomijane), inaczej null. */
export function activityPageOf(data: unknown): ActivityPage | null {
  const record = (data ?? {}) as { items?: unknown; nextCursor?: unknown };
  if (!Array.isArray(record.items)) return null;
  const items = record.items.filter(
    (item): item is ActivityItem =>
      !!item &&
      typeof item.key === 'string' &&
      ACTIVITY_TYPES.includes(item.type) &&
      typeof item.at === 'string' &&
      !Number.isNaN(new Date(item.at).getTime()),
  );
  return { items, nextCursor: typeof record.nextCursor === 'string' ? record.nextCursor : null };
}

/** Wpis rankingu organizacji (D-112, D-346). */
export interface LeaderboardEntry {
  rank: number;
  userId: string;
  firstName: string;
  /** Pełne nazwisko (D-346); null - konto bez nazwiska (wtedy inicjał). */
  lastName: string | null;
  lastInitial: string;
  avatarUrl: string | null;
  level: number;
  /** XP w wybranym okresie (`all` - łączne). */
  xp: number;
  /** Ukończone moduły z całego katalogu (mianownik ten sam dla wszystkich) - zawsze za cały czas. */
  modules: { completed: number; total: number };
  pinned: PinnedAchievement[];
  /** Nazwa działu (D-309) - tylko dla działu od 5 aktywnych osób, inaczej null. */
  department: string | null;
}

/** Okres rankingu osób (D-346): cały czas, bieżący miesiąc, bieżący tydzień od poniedziałku (strefa organizacji). */
export type LeaderboardPeriod = 'all' | 'month' | 'week';

/**
 * Ranking: pierwsza dwudziestka + pozycja pytającego; `enabled: false` - admin organizacji wyłączył ranking; `available: false` -
 * organizacja (albo wybrany dział) poniżej 5 aktywnych osób (D-309). Remis XP = to samo miejsce. W miesiącu i tygodniu są tylko osoby,
 * które zdobyły XP (`me: null` - pytający nie zdobył).
 */
export interface Leaderboard {
  enabled: boolean;
  available: boolean;
  /** Aktywne osoby w zakresie rankingu („#1 z 42”). */
  total: number;
  /** Działy do filtra - tylko od 5 aktywnych osób. */
  departments: { id: string; name: string }[];
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

/** Dni nauki z rzędu pytającego (GET /gamification/streak, D-345). */
export interface LearningStreak {
  current: number;
  longest: number;
  learnedToday: boolean;
}

export type DepartmentPeriod = 'quarter' | 'all';

/** Wiersz ligi działów (GET /gamification/departments, D-309): bez id działu. */
export interface DepartmentStanding {
  name: string;
  people: number;
  pointsPerPerson: number;
  mine: boolean;
}

export interface DepartmentLeaderboard {
  enabled: boolean;
  period: DepartmentPeriod;
  quarter: { label: string; year: number };
  departments: DepartmentStanding[];
}

export type LeaderboardScope = 'organization' | 'department';

// Startowa lista presetów awatarów - klucze (slugi) muszą być zgodne z
// apps/api/src/users/avatar-presets.ts (AVATAR_PRESETS). Backend dziś nie
// wystawia endpointu z metadanymi presetów (patrz README, backlog modułu
// grywalizacji), więc mapowanie slug -> ikona żyje tu, po stronie frontendu.
// Ikony z `@/components/icons` zamiast emoji (BRAND.md); do bazy trafia wyłącznie slug.
export const AVATAR_PRESETS: Record<string, IconComponent> = {
  fox: Cat,
  owl: Bird,
  wolf: Dog,
  eagle: Feather,
  bear: PawPrint,
  shield: Shield,
  robot: Bot,
  ninja: Swords,
};

/** Polskie nazwy presetów zgodne z IKONĄ (D-225: czytnik czytał angielskie slugi, a „fox” to ikona kota). Te same klucze co wyżej - test. */
export const AVATAR_LABELS: Record<string, string> = {
  fox: 'Kot',
  owl: 'Ptak',
  wolf: 'Pies',
  eagle: 'Pióro',
  bear: 'Łapa',
  shield: 'Tarcza',
  robot: 'Robot',
  ninja: 'Miecze',
};
