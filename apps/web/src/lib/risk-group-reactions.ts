// Kontrakt GET/PUT /dashboard/risk-groups/reactions i GET /dashboard/risk-groups/reactions/history (D-244) - ręczne odwzorowanie
// apps/api/src/dashboard/reactions/risk-group-reactions.dto.ts (ten sam dług co reszta typów dashboardu).

export const REACTION_GROUPS = ['FIRST_CLICK', 'REPEAT_CLICK', 'OVERDUE_TRAINING', 'NEW_EMPLOYEES'] as const;
export type ReactionGroup = (typeof REACTION_GROUPS)[number];

export function isReactionGroup(value: unknown): value is ReactionGroup {
  return typeof value === 'string' && (REACTION_GROUPS as readonly string[]).includes(value);
}

/** Cel reakcji: kurs (grupy kliknięć), ścieżka (nowi pracownicy), brak (zaległe szkolenia). */
export function reactionTarget(group: ReactionGroup): 'COURSE' | 'PATH' | 'NONE' {
  if (group === 'FIRST_CLICK' || group === 'REPEAT_CLICK') return 'COURSE';
  return group === 'NEW_EMPLOYEES' ? 'PATH' : 'NONE';
}

export interface ReactionView {
  group: ReactionGroup;
  enabled: boolean;
  courseId: string | null;
  pathId: string | null;
  /** Włączona, ale kurs albo ścieżka zniknęły - trzeba wybrać ponownie. */
  needsTarget: boolean;
  updatedAt: string | null;
}

export interface RiskGroupReactions {
  groups: ReactionView[];
  courses: { id: string; title: string; durationMinutes: number }[];
  paths: { id: string; name: string; courses: number }[];
  courseDueDays: number;
  /** Imienne wyniki symulacji włączone - bez nich reakcji na kliknięcia nie da się włączyć i nie działają (decyzja właściciela 2026-12-02). */
  personalResultsEnabled: boolean;
  /** Przypomnienia o szkoleniach włączone w organizacji - bez nich reakcja na zaległe nic nie wysyła. */
  remindersEnabled: boolean;
}

/** Reakcje na kliknięcia w symulację - zależne od imiennych wyników. */
export const isClickGroup = (group: ReactionGroup): boolean => group === 'FIRST_CLICK' || group === 'REPEAT_CLICK';

/** Ustawienia wyników osobowych (bramka reakcji na kliknięcia). */
export const PERSONAL_RESULTS_SETTINGS_HREF = '/dashboard/settings?sekcja=prywatnosc';

export interface ReactionValue {
  enabled: boolean;
  courseId: string | null;
  pathId: string | null;
}

export interface ReactionHistoryEntry {
  id: string;
  actorEmail: string;
  group: string | null;
  oldValue: ReactionValue | null;
  newValue: ReactionValue | null;
  createdAt: string;
}

/** Opis reakcji w oknie ustawień - prostym językiem, co się stanie. */
export const REACTION_COPY: Record<ReactionGroup, { label: string; action: string }> = {
  FIRST_CLICK: {
    label: 'Pierwsze kliknięcie',
    action:
      'Osoba, która pierwszy raz kliknęła w symulację, dostaje wybrany krótki kurs (obowiązkowy, termin 14 dni) - także ponownie, jeśli ukończyła go przed kliknięciem.',
  },
  REPEAT_CLICK: {
    label: 'Powtórne kliknięcie',
    action:
      'Osoba, która kliknęła w kolejną symulację, dostaje wybrany kurs (obowiązkowy, termin 14 dni) - także ponownie, jeśli ukończyła go przed kliknięciem. Administratorzy dostają raz dziennie (po 17) e-mail z samą liczbą osób - bez nazwisk (poniżej 3 osób: „mniej niż 3”).',
  },
  OVERDUE_TRAINING: {
    label: 'Zaległe szkolenia',
    action:
      'Tydzień po terminie, a potem co 7 dni pracownik dostaje jeden e-mail ze wszystkimi zaległymi szkoleniami - każde najwyżej 4 razy. Działa tylko przy włączonych przypomnieniach w Ustawieniach.',
  },
  NEW_EMPLOYEES: {
    label: 'Nowi pracownicy',
    action: 'Nowa osoba (pierwsze 30 dni) dostaje wybraną ścieżkę szkoleń - raz.',
  },
};
