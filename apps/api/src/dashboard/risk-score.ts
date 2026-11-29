/**
 * Wskaźnik ryzyka ludzkiego 0-100 (D-228): im wyżej, tym bardziej organizacja/dział jest podatny na atak przez ludzi.
 * CZYSTE funkcje - bez bazy i bez danych osobowych; wejście to liczby zagregowane na dział (szkolenia) i wiersze wyników
 * symulacji PO progu minimalnej liczebności (results-aggregation: dział poniżej progu nie ma liczb phishingu).
 *
 * Wzór (świadomie prosty, żeby dało się go wytłumaczyć audytorowi):
 *   szkolenia  T = 100 × (nieukończone + 0,5 × zaległe) / obowiązkowe          (zaległe liczą się 1,5 raza; max 100)
 *   phishing   P = 1,5 × % kliknęło + 1,5 × % wysłało dane − 0,5 × % zgłosiło   (obcięte do 0-100)
 *   wynik      = 0,4 × T + 0,6 × P; brak jednej składowej => druga sama; brak obu => null (za mało danych)
 *   poziom     < 34 niskie, < 67 średnie, reszta wysokie
 * Phishing waży więcej, bo to zachowanie wobec realistycznego ataku, a nie deklaracja ukończenia kursu.
 */

export const TRAINING_WEIGHT = 0.4;
export const PHISHING_WEIGHT = 0.6;
export const OVERDUE_EXTRA = 0.5;
export const CLICK_FACTOR = 1.5;
export const SUBMIT_FACTOR = 1.5;
export const REPORT_FACTOR = 0.5;

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface TrainingFacts {
  /** Aktywne przypisania obowiązkowe. */
  mandatoryTotal: number;
  mandatoryCompleted: number;
  /** Nieukończone po terminie (status OVERDUE albo dueDate w przeszłości). */
  overdue: number;
}

/** Procenty z wierszy wyników symulacji (null = brak kampanii albo grupa poniżej progu). */
export interface PhishingFacts {
  clickRate: number | null;
  submitRate: number | null;
  reportRate: number | null;
}

export type RiskDriverCode = 'OVERDUE' | 'INCOMPLETE' | 'CLICKS' | 'SUBMITS' | 'LOW_REPORTING';

export interface RiskDriver {
  code: RiskDriverCode;
  /** Wartość, którą pokazujemy obok opisu: procent (CLICKS, SUBMITS, LOW_REPORTING, INCOMPLETE) albo liczba (OVERDUE). */
  value: number;
}

export interface RiskScore {
  score: number | null;
  level: RiskLevel | null;
  trainingScore: number | null;
  phishingScore: number | null;
  drivers: RiskDriver[];
}

const clamp = (value: number) => Math.min(100, Math.max(0, value));

export function trainingScore(facts: TrainingFacts): number | null {
  if (facts.mandatoryTotal <= 0) return null;
  const incomplete = facts.mandatoryTotal - facts.mandatoryCompleted;
  return Math.round(clamp((100 * (incomplete + OVERDUE_EXTRA * facts.overdue)) / facts.mandatoryTotal));
}

export function phishingScore(facts: PhishingFacts): number | null {
  if (facts.clickRate === null) return null;
  return Math.round(clamp(CLICK_FACTOR * facts.clickRate + SUBMIT_FACTOR * (facts.submitRate ?? 0) - REPORT_FACTOR * (facts.reportRate ?? 0)));
}

export function riskLevel(score: number): RiskLevel {
  if (score < 34) return 'LOW';
  if (score < 67) return 'MEDIUM';
  return 'HIGH';
}

/** Progi, od których czynnik trafia na listę „co podbija ryzyko” (żeby nie pokazywać szumu typu 2% kliknięć). */
const DRIVER_THRESHOLDS = { incompleteRate: 20, clickRate: 10, submitRate: 5, reportRateBelow: 30 } as const;

export function riskDrivers(training: TrainingFacts, phishing: PhishingFacts): RiskDriver[] {
  const drivers: { driver: RiskDriver; weight: number }[] = [];
  if (training.overdue > 0) drivers.push({ driver: { code: 'OVERDUE', value: training.overdue }, weight: 100 + training.overdue });
  if (training.mandatoryTotal > 0) {
    const incompleteRate = Math.round((100 * (training.mandatoryTotal - training.mandatoryCompleted)) / training.mandatoryTotal);
    if (incompleteRate >= DRIVER_THRESHOLDS.incompleteRate) drivers.push({ driver: { code: 'INCOMPLETE', value: incompleteRate }, weight: incompleteRate });
  }
  if (phishing.submitRate !== null && phishing.submitRate >= DRIVER_THRESHOLDS.submitRate) {
    drivers.push({ driver: { code: 'SUBMITS', value: phishing.submitRate }, weight: 200 + phishing.submitRate });
  }
  if (phishing.clickRate !== null && phishing.clickRate >= DRIVER_THRESHOLDS.clickRate) {
    drivers.push({ driver: { code: 'CLICKS', value: phishing.clickRate }, weight: 150 + phishing.clickRate });
  }
  if (phishing.reportRate !== null && phishing.reportRate < DRIVER_THRESHOLDS.reportRateBelow) {
    drivers.push({ driver: { code: 'LOW_REPORTING', value: phishing.reportRate }, weight: 50 - phishing.reportRate });
  }
  return drivers.sort((a, b) => b.weight - a.weight).map(({ driver }) => driver);
}

export function riskScore(training: TrainingFacts, phishing: PhishingFacts): RiskScore {
  const t = trainingScore(training);
  const p = phishingScore(phishing);
  let score: number | null = null;
  if (t !== null && p !== null) score = Math.round(TRAINING_WEIGHT * t + PHISHING_WEIGHT * p);
  else score = t ?? p;
  return {
    score,
    level: score === null ? null : riskLevel(score),
    trainingScore: t,
    phishingScore: p,
    drivers: riskDrivers(training, phishing),
  };
}
