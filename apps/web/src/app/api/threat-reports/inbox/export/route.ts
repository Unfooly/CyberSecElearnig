import { NextRequest } from 'next/server';
import { threatReportRoutes } from '@/lib/threat-report-routes';

// Eksport listy zgłoszeń (D-355; tylko ORG_ADMIN - egzekwuje apps/api). Bez treści i zgłaszającego - jak lista.
export async function GET(request: NextRequest) {
  return threatReportRoutes.export(request);
}
