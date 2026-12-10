import type { NavSummary } from '@/lib/nav-summary';

// Jedna fikcyjna organizacja demo dla wszystkich podglądów /dev (zrzuty): ta sama osoba w menu i na stronie, domena `.test`, żadnych
// danych z makiet ani prawdziwych domen. Tylko podglądy - produkcja bierze dane z sesji i GET /users/me/nav.
export const HARNESS_DOMAIN = 'firma-demo.test';

export const HARNESS_ADMIN = {
  email: `anna.kowalska@${HARNESS_DOMAIN}`,
  nav: { firstName: 'Anna', lastInitial: 'K', level: 1, newReports: 3, rankingEnabled: true } satisfies NavSummary,
};

export const HARNESS_EMPLOYEE = {
  email: `ola.wisniewska@${HARNESS_DOMAIN}`,
  firstName: 'Ola',
  lastInitial: 'W',
  level: 3,
  xp: 340,
  nav: { firstName: 'Ola', lastInitial: 'W', level: 3, newReports: null, rankingEnabled: true } satisfies NavSummary,
};
