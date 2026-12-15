import { describe, expect, it } from 'vitest';
import { levelName } from './level-names';

describe('levelName (D-340, krok 4)', () => {
  it.each([
    [1, 'Nowicjusz'],
    [3, 'Nowicjusz'],
    [4, 'Czujne Oko'],
    [6, 'Czujne Oko'],
    [7, 'Obserwator'],
    [9, 'Obserwator'],
    [10, 'Tropiciel'],
    [12, 'Tropiciel'],
    [13, 'Analityk'],
    [15, 'Analityk'],
    [16, 'Strażnik'],
    [19, 'Strażnik'],
    [20, 'Mistrz Unfooly'],
    [250, 'Mistrz Unfooly'],
  ])('poziom %i - %s', (level, name) => {
    expect(levelName(level)).toBe(name);
  });

  it('poziom poniżej 1 - pierwsza nazwa, bez wyjątku', () => {
    expect(levelName(0)).toBe('Nowicjusz');
  });
});
