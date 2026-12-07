import { AchievementRank, AssignmentStatus } from '@prisma/client';
import { ContentBlockType } from '../content-block.types';

export class CourseProgressResponseDto {
  assignmentId!: string;
  status!: AssignmentStatus;
  currentBlockIndex!: number;
  score!: number | null;
  completedAt!: Date | null;
  lastResult!: {
    blockIndex: number;
    blockId: string;
    // Typ z zapisanej wersji kursu (string: klient obsługuje też typy, których ten kod jeszcze nie zna).
    type: ContentBlockType | string;
    correct?: boolean;
    // 0..1; obecne dla bloków ocenianych.
    points?: number;
    // Wynik po ukończeniu bloku (np. rozstrzygnięcie kryteriów maila, poprawna kolejność).
    detail?: Record<string, unknown>;
    // Reakcja na WYNIK (schemaVersion 4, packages/content: baseShape.reactions.result) - dopiero tutaj, po ocenie. `pose` - przestarzała
    // (D-096), tylko ze starszych wersji treści.
    reaction?: { pose?: string; text: string };
  };
  // Notatki dopisane tym zapisem (blockId, treść, rodzaj, nieprzejrzysty odnośnik do podważeń - D-118); bez kluczy elementów.
  notes!: { blockId: string; text: string; kind?: string; ref?: string }[];
  // Dowody śledztwa po tym zapisie (client-view.ts, evidenceSummary): liczby i id bloków, bez id elementów.
  evidence!: {
    collected: number;
    total: number;
    perBlock: { blockId: string; collected: number; total: number }[];
  };
  // Obecne WYŁĄCZNIE gdy ta odpowiedź ukończyła kurs (isComplete w
  // CoursesService) - ekran zamknięcia sprawy (CaseClosedScreen, D-089) pokazuje ją tylko wtedy, nie przy każdym zapisie postępu.
  // Pełna treść bloku, do którego gracz właśnie dotarł, gdy /start go wstrzymał (omówienie nagrania, D-115 - client-view.ts,
  // projectBlockForStart). Ta sama projekcja co /start (toClientBlock).
  revealedBlock?: { blockIndex: number; block: Record<string, unknown> };
  // Wynik quizu modułu (D-207) - tylko przy zapisie ostatniego pytania quizu w trybie prostym. `passed: false` - kurs zatrzymany na
  // ostatnim pytaniu (currentBlockIndex bez zmian), dalej tylko przez POST /courses/:id/quiz/retry.
  quiz?: { correct: number; total: number; passPercent: number; passed: boolean; attempts: number };
  gamification!: {
    xpGained: number;
    newLevel: number;
    // Poziom SPRZED tego przyznania XP - podpis paska bez awansu (po awansie „Poziom {newLevel}”, B-153).
    previousLevel: number;
    leveledUp: boolean;
    unlockedBadges: { code: string; title: string; icon: string; xpReward: number; rank: AchievementRank | null }[];
    // Pasek poziomu "przed -> po" (CaseClosedScreen) - procent 0..100 w skali poziomu SPRZED tego przyznania XP;
    // przy awansie `After` jest przycięty do 100 (patrz GamificationService.awardCourseCompletion).
    levelProgressBeforePercent: number;
    levelProgressAfterPercent: number;
    // Postęp 0..100 w skali NOWEGO poziomu (B-153) - po awansie pasek „Poziom {newLevel}”; bez awansu = `levelProgressAfterPercent`.
    levelProgressNewPercent: number;
    // XP gracza po tym przyznaniu (B-211) - „razem N XP” na ekranie końca modułu.
    totalXp: number;
  } | null;
}
