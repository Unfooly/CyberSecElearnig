import { describe, it, expect } from 'vitest';
import { plural } from './plural';

describe('plural', () => {
  const osoba = (n: number) => `${n} ${plural(n, 'osoba', 'osoby', 'osób')}`;

  it('1 - forma pojedyncza, 2-4 - mnoga, 0 i 5+ - dopełniacz', () => {
    expect([0, 1, 2, 3, 4, 5, 11].map(osoba)).toEqual(['0 osób', '1 osoba', '2 osoby', '3 osoby', '4 osoby', '5 osób', '11 osób']);
  });

  it('12-14 to zawsze „osób”, a 22-24, 102 znowu „osoby”', () => {
    expect([12, 13, 14, 22, 24, 102, 112].map(osoba)).toEqual(['12 osób', '13 osób', '14 osób', '22 osoby', '24 osoby', '102 osoby', '112 osób']);
  });
});
