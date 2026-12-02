import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsString, Matches, ValidateNested } from 'class-validator';
import { SimulationDifficulty } from '@prisma/client';

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Kolejność od najłagodniejszej - ta sama w API, panelu i liczbie wypełnionych segmentów miernika. */
export const SIMULATION_DIFFICULTIES = [
  SimulationDifficulty.EASY,
  SimulationDifficulty.MEDIUM,
  SimulationDifficulty.HARD,
  SimulationDifficulty.VERY_HARD,
] as const;

/** Najwyżej tyle działów w jednym zapisie (jak limit działów kampanii i przypisań). */
export const MAX_DIFFICULTY_ITEMS = 200;

export class DepartmentDifficultyItemDto {
  @IsString()
  @Matches(SAFE_ID, { message: 'Nieprawidłowy identyfikator działu.' })
  departmentId!: string;

  @IsIn(SIMULATION_DIFFICULTIES, { message: 'Nieprawidłowa trudność symulacji.' })
  difficulty!: SimulationDifficulty;
}

/** PUT /users/departments/simulation-difficulty (D-242): trudność kilku działów naraz, w jednej transakcji. */
export class SetDepartmentDifficultyDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_DIFFICULTY_ITEMS, { message: `Najwyżej ${MAX_DIFFICULTY_ITEMS} działów w jednym zapisie.` })
  @ArrayUnique((item: DepartmentDifficultyItemDto) => item?.departmentId, { message: 'Dział może wystąpić tylko raz.' })
  @ValidateNested({ each: true })
  @Type(() => DepartmentDifficultyItemDto)
  items!: DepartmentDifficultyItemDto[];
}
