import { NextRequest } from 'next/server';
import { proxyReportAddin } from '@/lib/bff';

// „Rozłącz” w dodatku Outlook (D-285): token odwołuje sam siebie.
export async function DELETE(request: NextRequest) {
  return proxyReportAddin(request, 'DELETE', '/threat-reports/addin/session');
}
