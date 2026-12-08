import { NextRequest } from 'next/server';
import { proxyReportAddin } from '@/lib/bff';

// Okienko dodatku Outlook (D-285): „Połączono jako …”. Uwierzytelnia token dodatku z nagłówka, nie sesja.
export async function GET(request: NextRequest) {
  return proxyReportAddin(request, 'GET', '/threat-reports/addin/me');
}
