/**
 * Nazwy poziomów (D-340, krok 4; lista zaakceptowana przez właściciela 2026-12-15). Sama nazwa obok numeru poziomu - nie zmienia XP ani
 * progów. Rzeczowniki, nie przymiotniki: pasują do każdej osoby bez względu na płeć. Kolejność od najwyższego progu (pierwszy pasujący
 * wygrywa). Twarda spacja w nazwach dwuwyrazowych: w wąskiej pigułce profilu linia łamie się po „·”, nie w środku nazwy.
 */
const LEVEL_NAMES: readonly { from: number; name: string }[] = [
  { from: 20, name: 'Mistrz Unfooly' },
  { from: 16, name: 'Strażnik' },
  { from: 13, name: 'Analityk' },
  { from: 10, name: 'Tropiciel' },
  { from: 7, name: 'Obserwator' },
  { from: 4, name: 'Czujne Oko' },
  { from: 1, name: 'Nowicjusz' },
];

/** Nazwa poziomu; poniżej 1 (nie powinno się zdarzyć) - pierwsza nazwa. */
export function levelName(level: number): string {
  return (LEVEL_NAMES.find((entry) => level >= entry.from) ?? LEVEL_NAMES[LEVEL_NAMES.length - 1]).name;
}
