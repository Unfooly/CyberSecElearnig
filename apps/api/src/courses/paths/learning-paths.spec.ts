import { pathDueDate } from './learning-paths.service';

// Termin kursu ze ścieżki (D-235): koniec dnia N dni po dniu przypisania w strefie organizacji.
describe('pathDueDate', () => {
  it('lato w Warszawie: +7 dni od 1.06 12:00 => 8.06 23:59:59.999 (UTC+2)', () => {
    expect(pathDueDate(new Date('2030-06-01T10:00:00Z'), 'Europe/Warsaw', 7).toISOString()).toBe('2030-06-08T21:59:59.999Z');
  });

  it('dzień liczony w strefie, nie w UTC: 00:30 2.06 w Warszawie to jeszcze 1.06 w UTC', () => {
    expect(pathDueDate(new Date('2030-06-01T22:30:00Z'), 'Europe/Warsaw', 7).toISOString()).toBe('2030-06-09T21:59:59.999Z');
  });

  it('przez zmianę czasu (koniec października => CET) i (koniec marca => CEST)', () => {
    expect(pathDueDate(new Date('2030-10-20T10:00:00Z'), 'Europe/Warsaw', 7).toISOString()).toBe('2030-10-27T22:59:59.999Z');
    expect(pathDueDate(new Date('2030-03-30T10:00:00Z'), 'Europe/Warsaw', 1).toISOString()).toBe('2030-03-31T21:59:59.999Z');
  });

  it('inna strefa organizacji (Londyn, UTC+1 latem)', () => {
    expect(pathDueDate(new Date('2030-06-01T10:00:00Z'), 'Europe/London', 7).toISOString()).toBe('2030-06-08T22:59:59.999Z');
  });
});
