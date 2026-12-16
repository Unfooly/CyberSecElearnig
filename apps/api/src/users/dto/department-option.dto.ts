import { SimulationDifficulty } from '@prisma/client';

export class DepartmentOptionDto {
  id!: string;
  name!: string;
  /** Trudność symulacji działu (D-242) - etykieta przy wyborze szablonu kampanii. */
  simulationDifficulty!: SimulationDifficulty;
  /** Liczba osób w dziale, także zaproszonych (D-351). */
  people!: number;
}
