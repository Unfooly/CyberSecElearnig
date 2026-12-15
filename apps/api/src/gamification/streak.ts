/**
 * Licznik „dni nauki z rzędu” (D-345). Dzień nauki = dzień kalendarzowy (w strefie organizacji), w którym pracownik zapisał postęp
 * bloku modułu (`user_learning_days`). Szkolenia odbywają się w pracy, więc serię przerywa wyłącznie DZIEŃ ROBOCZY (pon.-pt.) bez
 * nauki: sobota i niedziela bez nauki jej nie przerywają, a nauka w weekend liczy się jak każdy inny dzień. Święta traktujemy jak
 * zwykłe dni robocze (kalendarza świąt nie prowadzimy). Dzisiejszy dzień bez nauki nie przerywa serii - jeszcze trwa.
 *
 * Czyste funkcje na kluczach „YYYY-MM-DD” (bez stref i zegara) - strefę rozstrzyga wołający (`zonedDateKey`).
 */

export interface LearningStreak {
  /** Bieżąca seria: liczba dni nauki w ciągu sięgającym dziś (albo ostatniego dnia roboczego). 0 = seria przerwana albo brak nauki. */
  current: number;
  /** Najdłuższa seria w historii konta (co najmniej `current`). */
  longest: number;
  /** Czy dziś (w strefie organizacji) jest już dzień nauki. */
  learnedToday: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Numer dnia (dni od epoki) klucza „YYYY-MM-DD”; liczony w UTC, więc zmiana czasu go nie rusza. */
function dayNumber(key: string): number {
  return Math.round(Date.parse(`${key}T00:00:00.000Z`) / DAY_MS);
}

/** Sobota albo niedziela. 1970-01-01 (dzień 0) to czwartek. */
function isWeekend(day: number): boolean {
  const weekday = (((day + 4) % 7) + 7) % 7; // 0 = niedziela ... 6 = sobota
  return weekday === 0 || weekday === 6;
}

/** Czy między dwoma dniami nauki (wcześniejszy, późniejszy) nie ma dnia roboczego bez nauki - czyli należą do jednej serii. */
function sameRun(earlier: number, later: number): boolean {
  for (let day = earlier + 1; day < later; day += 1) {
    if (!isWeekend(day)) return false;
  }
  return true;
}

/**
 * Seria z dni nauki (dowolna kolejność, duplikaty i śmieci pomijane) względem dzisiejszego dnia. Dni późniejsze niż „dziś” (zegar
 * serwera cofnięty, zmiana strefy organizacji) pomijamy - seria nigdy nie sięga w przyszłość.
 */
export function computeLearningStreak(dayKeys: readonly string[], todayKey: string): LearningStreak {
  const today = dayNumber(todayKey);
  const days = [...new Set(dayKeys.filter((key) => KEY.test(key)).map(dayNumber))].filter((day) => Number.isFinite(day) && day <= today).sort((a, b) => a - b);
  if (days.length === 0) return { current: 0, longest: 0, learnedToday: false };

  let longest = 1;
  let run = 1;
  for (let index = 1; index < days.length; index += 1) {
    run = sameRun(days[index - 1], days[index]) ? run + 1 : 1;
    if (run > longest) longest = run;
  }

  // `run` to teraz długość serii kończącej się ostatnim dniem nauki. Jest bieżąca, jeśli między tym dniem a dzisiejszym nie minął
  // żaden dzień roboczy bez nauki; sam dzisiejszy dzień nie jest sprawdzany (jeszcze trwa).
  const last = days[days.length - 1];
  return { current: sameRun(last, today) ? run : 0, longest, learnedToday: last === today };
}
