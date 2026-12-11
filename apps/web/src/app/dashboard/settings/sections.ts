// Sekcje strony ustawień v3 - parametr `?sekcja=` w adresie (D-291). Kolejność = kolejność w nawigacji.
export const SECTIONS = [
  { id: 'organizacja', label: 'Organizacja', dot: 'bg-accent' },
  // Kropki to ozdoba w barwach marki - nie kolory stanu (zieleń/pomarańcz/czerwień znaczą ocenę, D-299; czerwona „Prywatność” sugerowałaby błąd).
  { id: 'pracownicy', label: 'Pracownicy', dot: 'bg-accent-deep' },
  { id: 'powiadomienia', label: 'Powiadomienia', dot: 'bg-lilac' },
  { id: 'prywatnosc', label: 'Prywatność wyników', dot: 'bg-ink' },
  { id: 'konto', label: 'Twoje konto', dot: 'bg-info' },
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
