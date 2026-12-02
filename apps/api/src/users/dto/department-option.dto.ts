import { SimulationDifficulty } from '@prisma/client';

export class DepartmentOptionDto {
  id!: string;
  name!: string;
  /** Trudność symulacji działu (D-242) - etykieta przy wyborze szablonu kampanii. */
  simulationDifficulty!: SimulationDifficulty;
}
