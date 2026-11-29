import { phishingScore, riskDrivers, riskLevel, riskScore, trainingScore } from './risk-score';

const noPhishing = { clickRate: null, submitRate: null, reportRate: null };

describe('risk-score (D-228)', () => {
  describe('trainingScore', () => {
    it('brak przypisań obowiązkowych => null (za mało danych, nie „zero ryzyka”)', () => {
      expect(trainingScore({ mandatoryTotal: 0, mandatoryCompleted: 0, overdue: 0 })).toBeNull();
    });

    it('wszystko ukończone => 0; nic nie ukończone => 100', () => {
      expect(trainingScore({ mandatoryTotal: 10, mandatoryCompleted: 10, overdue: 0 })).toBe(0);
      expect(trainingScore({ mandatoryTotal: 10, mandatoryCompleted: 0, overdue: 0 })).toBe(100);
    });

    it('zaległe liczą się 1,5 raza i wynik nie przekracza 100', () => {
      // 4 nieukończone, w tym 2 zaległe: 100 × (4 + 1) / 10 = 50
      expect(trainingScore({ mandatoryTotal: 10, mandatoryCompleted: 6, overdue: 2 })).toBe(50);
      expect(trainingScore({ mandatoryTotal: 2, mandatoryCompleted: 0, overdue: 2 })).toBe(100);
    });
  });

  describe('phishingScore', () => {
    it('bez kampanii albo poniżej progu liczebności => null', () => {
      expect(phishingScore(noPhishing)).toBeNull();
    });

    it('kliknięcia i wysłane dane podnoszą, zgłoszenia obniżają; zakres 0-100', () => {
      // 1,5 × 30 + 1,5 × 10 − 0,5 × 20 = 50
      expect(phishingScore({ clickRate: 30, submitRate: 10, reportRate: 20 })).toBe(50);
      expect(phishingScore({ clickRate: 0, submitRate: 0, reportRate: 90 })).toBe(0);
      expect(phishingScore({ clickRate: 80, submitRate: 60, reportRate: 0 })).toBe(100);
    });
  });

  describe('riskScore', () => {
    it('obie składowe: 0,4 × szkolenia + 0,6 × phishing, z poziomem', () => {
      const result = riskScore({ mandatoryTotal: 10, mandatoryCompleted: 6, overdue: 2 }, { clickRate: 30, submitRate: 10, reportRate: 20 });
      expect(result).toMatchObject({ score: 50, level: 'MEDIUM', trainingScore: 50, phishingScore: 50 });
    });

    it('jedna składowa => wynik z niej; żadnej => null bez poziomu', () => {
      expect(riskScore({ mandatoryTotal: 4, mandatoryCompleted: 4, overdue: 0 }, noPhishing)).toMatchObject({ score: 0, level: 'LOW', phishingScore: null });
      expect(riskScore({ mandatoryTotal: 0, mandatoryCompleted: 0, overdue: 0 }, { clickRate: 50, submitRate: 20, reportRate: 0 })).toMatchObject({ score: 100, level: 'HIGH', trainingScore: null });
      expect(riskScore({ mandatoryTotal: 0, mandatoryCompleted: 0, overdue: 0 }, noPhishing)).toEqual({ score: null, level: null, trainingScore: null, phishingScore: null, drivers: [] });
    });
  });

  it('riskLevel: granice 34 i 67', () => {
    expect([0, 33, 34, 66, 67, 100].map(riskLevel)).toEqual(['LOW', 'LOW', 'MEDIUM', 'MEDIUM', 'HIGH', 'HIGH']);
  });

  describe('riskDrivers', () => {
    it('kolejność wg wagi: wysłane dane, kliknięcia, zaległości, nieukończone, słabe zgłaszanie', () => {
      const drivers = riskDrivers({ mandatoryTotal: 10, mandatoryCompleted: 5, overdue: 3 }, { clickRate: 25, submitRate: 8, reportRate: 10 });
      expect(drivers.map((driver) => driver.code)).toEqual(['SUBMITS', 'CLICKS', 'OVERDUE', 'INCOMPLETE', 'LOW_REPORTING']);
      expect(drivers.find((driver) => driver.code === 'OVERDUE')?.value).toBe(3);
      expect(drivers.find((driver) => driver.code === 'INCOMPLETE')?.value).toBe(50);
    });

    it('wartości poniżej progów nie są czynnikami (bez szumu)', () => {
      expect(riskDrivers({ mandatoryTotal: 10, mandatoryCompleted: 9, overdue: 0 }, { clickRate: 5, submitRate: 0, reportRate: 60 })).toEqual([]);
    });
  });
});
