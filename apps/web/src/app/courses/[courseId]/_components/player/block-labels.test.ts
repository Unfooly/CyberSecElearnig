import { describe, expect, it } from 'vitest';
import { BLOCK_LABEL } from './block-labels';

describe('BLOCK_LABEL (D-273)', () => {
  it('każdy typ bloku ma niepustą etykietę z małego zestawu rodzajów', () => {
    const allowed = new Set(['Historia', 'Śledztwo', 'Rozmowa', 'Quiz', 'Decyzja', 'Ćwiczenie', 'Podsumowanie']);
    for (const [type, label] of Object.entries(BLOCK_LABEL)) {
      expect(allowed.has(label), `${type}: ${label}`).toBe(true);
    }
  });
});
