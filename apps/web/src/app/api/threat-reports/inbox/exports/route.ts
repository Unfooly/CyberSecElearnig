import { threatReportRoutes } from '@/lib/threat-report-routes';

// Dziennik eksportów listy zgłoszeń (B-241, D-359; tylko ORG_ADMIN - egzekwuje apps/api): kto, kiedy, z jakimi filtrami, ile wierszy.
export async function GET() {
  return threatReportRoutes.exports();
}
