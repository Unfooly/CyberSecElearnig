import { BadRequestException } from '@nestjs/common';

/**
 * Oś czasu „Działania” na stronie osiągnięć (D-307). Bez dziennika XP: zdarzenia składamy z dat, które system już zapisuje -
 * zdobyta odznaka (`user_badges.unlockedAt`), ukończony moduł (`course_assignments.completedAt`) i zgłoszona symulacja
 * (`phishing_campaign_recipients.reportedAt`). „Nowy poziom” nie ma zapisanej daty - nie pokazujemy go (specyfikacja: typów,
 * których system nie zbiera, nie pokazuj).
 */
// Porządek przy remisie: klucz `<typ>:<id>` porównywany jako tekst. Typy różnią się już pierwszą literą (B < M < S) i żaden nie jest
// prefiksem innego - nowy typ (np. `BADGE_X` obok `BADGE`) zepsułby zgodność `olderThan` z sortowaniem kluczy. Id to uuid albo cuid
// (małe litery, cyfry, myślniki zawsze w tych samych miejscach): `ORDER BY id`/`id < x` w domyślnej kolacji bazy daje ten sam porządek
// co porównanie w JS. Inny format id wymaga `COLLATE "C"`.
export const ACTIVITY_TYPES = ['BADGE', 'MODULE_COMPLETED', 'SIMULATION_REPORTED'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const ACTIVITY_PAGE_SIZE = 20;

export interface ActivityItem {
  /** Klucz zdarzenia i kursor: `<typ>:<id rekordu>` - jednoznaczny porządek przy tej samej chwili. */
  key: string;
  type: ActivityType;
  at: Date;
  title: string | null;
  /** Odznaka: nazwa grafiki (jak w /gamification/badges); moduł: okładka kursu; symulacja: null. */
  icon: string | null;
  thumbnail: string | null;
  /** Moduł: id kursu (link do podsumowania); pozostałe: null. */
  courseId: string | null;
  xp: number | null;
}

export interface ActivityCursor {
  at: Date;
  key: string;
}

const ID = '[A-Za-z0-9_-]{1,64}';
const CURSOR = new RegExp(`^(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z)\\|((?:${ACTIVITY_TYPES.join('|')}):${ID})$`);

export function encodeActivityCursor(item: Pick<ActivityItem, 'at' | 'key'>): string {
  return `${item.at.toISOString()}|${item.key}`;
}

/** Kursor z zapytania; błędny - 400 (bez szczegółów). Brak - pierwsza strona. */
export function parseActivityCursor(raw: string | undefined): ActivityCursor | null {
  if (raw === undefined) return null;
  const match = CURSOR.exec(raw);
  const at = match ? new Date(match[1]) : null;
  // `toISOString() === tekst`: odrzuca też daty „przeskakujące” (30 lutego → 2 marca), nie tylko nieparsowalne.
  if (!match || !at || Number.isNaN(at.getTime()) || at.toISOString() !== match[1]) throw new BadRequestException('Nieprawidłowy kursor.');
  return { at, key: match[2] };
}

/**
 * Warunek „starsze niż kursor” dla jednego źródła (porządek malejąco po (chwila, klucz)). Przy tej samej chwili o kolejności
 * decyduje klucz `<typ>:<id>`: źródło o „mniejszym” typie bierze całą chwilę, „większym” - nic, ten sam typ - id mniejsze od kursora.
 */
export type ActivityTimeField = 'unlockedAt' | 'completedAt' | 'reportedAt';

export function olderThan(type: ActivityType, field: ActivityTimeField, cursor: ActivityCursor | null): Record<string, unknown> {
  if (!cursor) return {};
  const [cursorType, cursorId] = [cursor.key.slice(0, cursor.key.indexOf(':')), cursor.key.slice(cursor.key.indexOf(':') + 1)];
  const sameMoment: Record<string, unknown>[] = [];
  if (type < cursorType) sameMoment.push({ [field]: cursor.at });
  else if (type === cursorType) sameMoment.push({ [field]: cursor.at, id: { lt: cursorId } });
  return { OR: [{ [field]: { lt: cursor.at } }, ...sameMoment] };
}

/** Scala strony źródeł (każde już po (chwila, id) malejąco, po PAGE+1 pozycji) w jedną stronę i kursor następnej. */
export function mergeActivity(sources: ActivityItem[][], pageSize = ACTIVITY_PAGE_SIZE): { items: ActivityItem[]; nextCursor: string | null } {
  const all = sources.flat().sort((a, b) => b.at.getTime() - a.at.getTime() || (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
  const items = all.slice(0, pageSize);
  return { items, nextCursor: all.length > pageSize ? encodeActivityCursor(items[items.length - 1]) : null };
}
