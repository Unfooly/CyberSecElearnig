import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { LEADERBOARD_PERIODS, LeaderboardPeriod, LeaderboardScope } from '../gamification.constants';

export class LeaderboardQueryDto {
  // organizationId/userId NIGDY nie przyjmujemy z query - wyłącznie scope, okres i dział,
  // reszta kontekstu (kto pyta, z jakiej organizacji) pochodzi z JWT
  // (@CurrentUser() w kontrolerze). Nawet gdyby klient dosłał tu dodatkowe
  // pola, ValidationPipe (forbidNonWhitelisted: true, main.ts) je odrzuci.
  @IsOptional()
  @IsIn(['organization', 'department'])
  scope?: LeaderboardScope;

  /** Okres (D-346): cały czas (suma XP), bieżący miesiąc albo tydzień w strefie organizacji. */
  @IsOptional()
  @IsIn(LEADERBOARD_PERIODS)
  period?: LeaderboardPeriod;

  /**
   * Filtr działu (D-346). Id z listy `departments` odpowiedzi; serwis sprawdza je wobec działów organizacji z JWT od 5 aktywnych osób -
   * cudzy, nieistniejący i zbyt mały dział dają tę samą odpowiedź (`available: false`). Przy
   * `scope=department` nie ma znaczenia: liczy się wyłącznie dział pytającego.
   */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  departmentId?: string;
}
