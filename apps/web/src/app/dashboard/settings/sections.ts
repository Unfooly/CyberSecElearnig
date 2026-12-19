// Sekcje strony ustawień - parametr `?sekcja=` w adresie (D-291; przełącznik w nagłówku od D-304). Kolejność = kolejność w przełączniku.
export const SECTIONS = [
  { id: 'organizacja', label: 'Organizacja' },
  { id: 'pracownicy', label: 'Pracownicy' },
  { id: 'powiadomienia', label: 'Powiadomienia' },
  { id: 'prywatnosc', label: 'Prywatność wyników' },
  // D-356 (makieta): logowanie kontem Microsoft i dodatek Outlooka - wcześniej w „Pracownikach”.
  { id: 'bezpieczenstwo', label: 'Bezpieczeństwo i integracje' },
  { id: 'konto', label: 'Twoje konto' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];

export const DEFAULT_SECTION: SectionId = 'organizacja';

/** Wartość z adresu → sekcja; brak, wartość nieznana albo powtórzony parametr → „organizacja”. */
export function parseSection(value: unknown): SectionId {
  return SECTIONS.find((section) => section.id === value)?.id ?? DEFAULT_SECTION;
}

export function sectionHref(id: SectionId): string {
  return `?sekcja=${id}`;
}

export function sectionLabel(id: SectionId): string {
  return SECTIONS.find((section) => section.id === id)?.label ?? id;
}
