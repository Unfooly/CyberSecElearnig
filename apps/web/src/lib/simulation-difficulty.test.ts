import { describe, it, expect } from 'vitest';
import { difficultyHint, difficultyLevel, isSimulationDifficulty } from './simulation-difficulty';

describe('trudność symulacji (D-242)', () => {
  it('poziom = liczba wypełnionych segmentów; walidacja wartości', () => {
    expect(['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'].map((value) => difficultyLevel(value as never))).toEqual([1, 2, 3, 4]);
    expect(isSimulationDifficulty('HARD')).toBe(true);
    expect(isSimulationDifficulty('EXTREME')).toBe(false);
    expect(isSimulationDifficulty(undefined)).toBe(false);
  });

  it('podpowiedź: najwyżej 8 działów, reszta odmieniona; bez trudności - null', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ name: `D${i}`, simulationDifficulty: 'EASY' as const }));
    expect(difficultyHint(many, 'Trudność')).toMatch(/D7 - Łagodna i 2 inne\.$/);
    expect(difficultyHint([...many, ...many.slice(0, 3)], 'Trudność')).toMatch(/i 5 innych\.$/);
    expect(difficultyHint(many.slice(0, 9), 'Trudność')).toMatch(/i 1 inny\.$/);
    expect(difficultyHint([{ name: 'IT' }], 'Trudność')).toBeNull();
    expect(difficultyHint([], 'Trudność')).toBeNull();
  });
});
