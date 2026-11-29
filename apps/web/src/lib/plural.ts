// Polska odmiana liczebnika (przegląd UI 2026-11-29, B-190): 1 osoba, 2-4 osoby (bez 12-14), 0 i 5+ osób.
// Zwraca samą formę słowa - wołający skleja liczbę, żeby mógł ją sformatować po swojemu.
export function plural(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(count);
  if (n === 1) return one;
  const lastDigit = n % 10;
  const lastTwo = n % 100;
  if (lastDigit >= 2 && lastDigit <= 4 && !(lastTwo >= 12 && lastTwo <= 14)) return few;
  return many;
}
