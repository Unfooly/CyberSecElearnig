import { computeLearningStreak } from './streak';

// 2026-12-14 to poniedziałek, 2026-12-11 piątek, 2026-12-12/13 weekend.
describe('computeLearningStreak (D-345)', () => {
  it('brak dni nauki - zera', () => {
    expect(computeLearningStreak([], '2026-12-15')).toEqual({ current: 0, longest: 0, learnedToday: false });
  });

  it('nauka dziś i w poprzednie dni robocze - seria rośnie, learnedToday', () => {
    expect(computeLearningStreak(['2026-12-14', '2026-12-15', '2026-12-16'], '2026-12-16')).toEqual({ current: 3, longest: 3, learnedToday: true });
  });

  it('dzisiejszy dzień bez nauki nie przerywa serii (jeszcze trwa)', () => {
    expect(computeLearningStreak(['2026-12-14', '2026-12-15'], '2026-12-16')).toEqual({ current: 2, longest: 2, learnedToday: false });
  });

  it('dzień roboczy bez nauki przerywa serię; najdłuższa zostaje', () => {
    // wt., śr. nauka; czw. przerwa; dziś piątek bez nauki.
    expect(computeLearningStreak(['2026-12-15', '2026-12-16'], '2026-12-18')).toEqual({ current: 0, longest: 2, learnedToday: false });
    // Po przerwie nowa seria od zera.
    expect(computeLearningStreak(['2026-12-15', '2026-12-16', '2026-12-18'], '2026-12-18')).toEqual({ current: 1, longest: 2, learnedToday: true });
  });

  it('weekend bez nauki nie przerywa serii: piątek -> poniedziałek', () => {
    expect(computeLearningStreak(['2026-12-10', '2026-12-11', '2026-12-14'], '2026-12-14')).toEqual({ current: 3, longest: 3, learnedToday: true });
    // Poniedziałek rano, jeszcze bez nauki - seria z piątku żyje; w sobotę i niedzielę też.
    expect(computeLearningStreak(['2026-12-10', '2026-12-11'], '2026-12-14').current).toBe(2);
    expect(computeLearningStreak(['2026-12-10', '2026-12-11'], '2026-12-12').current).toBe(2);
    expect(computeLearningStreak(['2026-12-10', '2026-12-11'], '2026-12-13').current).toBe(2);
    // Wtorek: poniedziałek minął bez nauki - przerwana.
    expect(computeLearningStreak(['2026-12-10', '2026-12-11'], '2026-12-15').current).toBe(0);
  });

  it('nauka w weekend liczy się jak każdy dzień', () => {
    expect(computeLearningStreak(['2026-12-11', '2026-12-12', '2026-12-14'], '2026-12-14')).toEqual({ current: 3, longest: 3, learnedToday: true });
    expect(computeLearningStreak(['2026-12-13'], '2026-12-13')).toEqual({ current: 1, longest: 1, learnedToday: true });
  });

  it('piątek bez nauki przerywa serię mimo weekendu po nim', () => {
    // czw. nauka, pt. przerwa, pon. nauka.
    expect(computeLearningStreak(['2026-12-10', '2026-12-14'], '2026-12-14')).toEqual({ current: 1, longest: 1, learnedToday: true });
  });

  it('najdłuższa seria z historii, gdy bieżąca jest krótsza', () => {
    const days = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-09', '2026-12-15'];
    expect(computeLearningStreak(days, '2026-12-15')).toEqual({ current: 1, longest: 6, learnedToday: true });
  });

  it('kolejność, duplikaty i śmieci nie mają znaczenia; dni z przyszłości pomijane', () => {
    expect(computeLearningStreak(['2026-12-15', 'x', '2026-12-14', '2026-12-15', '2026-13-45', '2026-12-17'], '2026-12-15')).toEqual({
      current: 2,
      longest: 2,
      learnedToday: true,
    });
  });

  it('przełom roku i zmiana czasu nie psują ciągłości', () => {
    // 2026-12-31 czw., 2027-01-01 pt. (święto traktowane jak dzień roboczy), 2027-01-04 pon.
    expect(computeLearningStreak(['2026-12-31', '2027-01-01', '2027-01-04'], '2027-01-04').current).toBe(3);
    // Zmiana czasu w nocy 28/29.03.2026 (weekend): pt. 27.03 -> pon. 30.03.
    expect(computeLearningStreak(['2026-03-27', '2026-03-30'], '2026-03-30').current).toBe(2);
  });
});
