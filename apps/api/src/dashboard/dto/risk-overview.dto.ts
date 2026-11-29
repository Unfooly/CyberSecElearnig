import { RiskDriver, RiskLevel } from '../risk-score';

export class RiskRowDto {
  /** DEPARTMENT = jeden dział (albo pracownicy bez działu), OTHER = działy poniżej progu połączone w jeden wiersz. */
  kind!: 'DEPARTMENT' | 'NO_DEPARTMENT' | 'OTHER';
  departmentId!: string | null;
  name!: string;
  /** Liczba pracowników w wierszu (dla wiersza „Pozostałe” - suma). */
  people!: number;
  score!: number | null;
  level!: RiskLevel | null;
  trainingScore!: number | null;
  phishingScore!: number | null;
  drivers!: RiskDriver[];
}

export class RiskRecommendationDto {
  /** Nazwa działu, którego dotyczy podpowiedź (null = cała organizacja). */
  departmentName!: string | null;
  driver!: RiskDriver;
}

/** Punkt trendu (D-229): dzień UTC „YYYY-MM-DD”; null = za mało danych tego dnia. */
export class RiskHistoryPointDto {
  day!: string;
  score!: number | null;
  trainingScore!: number | null;
  phishingScore!: number | null;
}

export class RiskOverviewDto {
  organization!: Omit<RiskRowDto, 'kind' | 'departmentId' | 'name'>;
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
