import { describe, it, expect } from 'vitest';
import { parseSection, sectionHref, SECTIONS } from './sections';

describe('?sekcja= (ustawienia v3, D-291)', () => {
  it.each(['organizacja', 'pracownicy', 'powiadomienia', 'prywatnosc', 'bezpieczenstwo', 'konto'])('%s → ta sekcja', (id) => {
    expect(parseSection(id)).toBe(id);
    expect(sectionHref(parseSection(id))).toBe(`?sekcja=${id}`);
  });

  it.each([undefined, '', 'xyz', 'Organizacja', ['pracownicy', 'konto'], null])('%s → organizacja (domyślna)', (value) => {
    expect(parseSection(value)).toBe('organizacja');
  });

  it('sześć sekcji w stałej kolejności (D-356: „Bezpieczeństwo i integracje” przed „Twoje konto”)', () => {
    expect(SECTIONS.map((section) => section.id)).toEqual(['organizacja', 'pracownicy', 'powiadomienia', 'prywatnosc', 'bezpieczenstwo', 'konto']);
  });
});
