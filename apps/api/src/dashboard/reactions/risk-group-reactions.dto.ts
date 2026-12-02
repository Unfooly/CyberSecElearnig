import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsOptional, IsString, Matches, ValidateNested } from 'class-validator';
import { RiskGroupReactionGroup } from '@prisma/client';
import { REACTION_GROUPS } from './risk-group-reactions';

// Kontrakt GET/PUT /dashboard/risk-groups/reactions i GET /dashboard/risk-groups/reactions/history (D-244). Ręcznie odwzorowany w
// apps/web/src/lib/risk-group-reactions.ts - zmiana tutaj wymaga zmiany tam.

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export class RiskGroupReactionItemDto {
  @IsIn(REACTION_GROUPS, { message: 'Nieznana grupa ryzyka.' })
  group!: RiskGroupReactionGroup;

  @IsBoolean()
  enabled!: boolean;

  /** Kurs (grupy kliknięć). Pominięte - bez zmiany; null - wyczyszczenie. */
  @IsOptional()
  @IsString()
  @Matches(SAFE_ID, { message: 'Nieprawidłowy identyfikator kursu.' })
  courseId?: string | null;

  /** Ścieżka (nowi pracownicy). Pominięte - bez zmiany; null - wyczyszczenie. */
  @IsOptional()
  @IsString()
  @Matches(SAFE_ID, { message: 'Nieprawidłowy identyfikator ścieżki.' })
  pathId?: string | null;
}

/** PUT /dashboard/risk-groups/reactions: od 1 do 4 grup naraz (każda najwyżej raz), jedna transakcja. */
export class SetRiskGroupReactionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(REACTION_GROUPS.length)
  @ArrayUnique((item: RiskGroupReactionItemDto) => item?.group, { message: 'Grupa może wystąpić tylko raz.' })
  @ValidateNested({ each: true })
  @Type(() => RiskGroupReactionItemDto)
  items!: RiskGroupReactionItemDto[];
}

export interface RiskGroupReactionView {
  group: RiskGroupReactionGroup;
  enabled: boolean;
  courseId: string | null;
  pathId: string | null;
  /** Włączona, ale kurs albo ścieżka zniknęły (SET NULL) - reakcja nic nie robi, trzeba wybrać ponownie. */
  needsTarget: boolean;
  updatedAt: string | null;
}

export interface RiskGroupReactionsDto {
  groups: RiskGroupReactionView[];
  /** Kursy, które organizacja może przypisać (katalog - jak przy przypisaniu przez administratora). */
  courses: { id: string; title: string; durationMinutes: number }[];
  /** Ścieżki organizacji (z liczbą kursów - pustej nie da się wybrać). */
  paths: { id: string; name: string; courses: number }[];
  /** Termin kursu przypisanego automatycznie (dni). */
  courseDueDays: number;
  /** Imienne wyniki symulacji włączone - bez nich reakcje na kliknięcia nie działają i nie da się ich włączyć (decyzja właściciela 2026-12-02). */
  personalResultsEnabled: boolean;
  /** Przypomnienia o szkoleniach włączone w organizacji - bez nich reakcja na zaległe szkolenia nic nie wysyła. */
  remindersEnabled: boolean;
}

export interface RiskGroupReactionHistoryEntry {
  id: string;
  actorEmail: string;
  group: string | null;
  oldValue: unknown;
  newValue: unknown;
  createdAt: string;
}
