import { proxyAuthenticated } from '@/lib/bff';

// Odłączenie dodatku Outlook u wszystkich w organizacji (D-285): tylko ORG_ADMIN (RolesGuard w API).
export async function POST() {
  return proxyAuthenticated('POST', '/report-tokens/revoke-organization');
}
