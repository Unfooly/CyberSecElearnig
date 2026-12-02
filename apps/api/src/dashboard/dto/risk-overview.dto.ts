import { SimulationDifficulty } from '@prisma/client';
import { RiskDriver, RiskLevel } from '../risk-score';

export class RiskRowDto {
  /** DEPARTMENT = jeden dział (albo pracownicy bez działu), OTHER = działy poniżej progu połączone w jeden wiersz. */
  kind!: 'DEPARTMENT' | 'NO_DEPARTMENT' | 'OTHER';
  departmentId!: string | null;
  name!: string;
  /** Liczba pracowników w wierszu (dla wiersza „Pozostałe” - suma). */
  people!: number;
  /** Trudność symulacji ustawiona dla działu (D-242); null dla wierszy „Bez działu” i „Pozostałe działy”. */
  simulationDifficulty!: SimulationDifficulty | null;
  score!: number | null;
  level!: RiskLevel | null;
  trainingScore!: number | null;
  phishingScore!: number | null;
  drivers!: RiskDriver[];
  /** % ukończonych aktywnych przypisań obowiązkowych (null = brak przypisań). */
  completionRate!: number | null;
  /** % kliknęło / % zgłosiło z wyników symulacji po progu liczebności (null = poniżej progu, brak kampanii, wiersz OTHER). */
  clickRate!: number | null;
  reportRate!: number | null;
}

export class RiskRecommendationDto {
  /** Nazwa działu, którego dotyczy podpowiedź (null = cała organizacja). */
  departmentName!: string | null;
  driver!: RiskDriver;
}

/** Osoba w rankingu ryzyka (D-230) - WYŁĄCZNIE przy włączonych wynikach osobowych, każdy odczyt w dzienniku. */
export class RiskPersonDto {
  userId!: string;
  name!: string | null;
  /** Tylko gdy brak imienia i nazwiska (minimalizacja danych). */
  email!: string | null;
  departmentName!: string | null;
  score!: number | null;
  level!: RiskLevel | null;
  trainingScore!: number | null;
  phishingScore!: number | null;
  drivers!: RiskDriver[];
  /** Symulacje z okna wyników (dostarczone / kliknięte / wysłane dane / zgłoszone). */
  simulations!: { delivered: number; clicked: number; submitted: number; reported: number };
}

export class RiskPeopleDto {
  /** Najbardziej narażone osoby (malejąco wg wyniku), najwyżej `limit`. */
  people!: RiskPersonDto[];
  /** Ile osób w organizacji ma jakikolwiek wynik (przed obcięciem do `limit`). */
  totalScored!: number;
  limit!: number;
  phishingWindowDays!: number;
}

/** Punkt trendu (D-229): dzień UTC „YYYY-MM-DD”; null = za mało danych tego dnia. */
export class RiskHistoryPointDto {
  day!: string;
  score!: number | null;
  trainingScore!: number | null;
  phishingScore!: number | null;
}

export class RiskOverviewDto {
  organization!: Omit<RiskRowDto, 'kind' | 'departmentId' | 'name' | 'simulationDifficulty'>;
  /** Malejąco wg wyniku (najbardziej narażone pierwsze); wiersze bez wyniku na końcu. */
  departments!: RiskRowDto[];
  recommendations!: RiskRecommendationDto[];
  /** Ostatnie dni (rosnąco), ostatni punkt to dziś (bieżący wynik). */
  history!: RiskHistoryPointDto[];
  /** Minimalna liczba osób w dziale, żeby dział miał własny wiersz. */
  minDepartmentSize!: number;
  /** Okno wyników symulacji (dni). */
  phishingWindowDays!: number;
}
