import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { isSafeId } from '@/lib/safe-id';
import { INBOX_PERIODS, INBOX_SEARCH_MAX, INBOX_SORTS, REPORT_SOURCES, REPORT_STATUSES, type ReportStatus } from '@/lib/threat-report-types';

const badId = () => NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400 });
const badBody = () => NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });

/** Zapytanie listy tylko z allowlisty (status z enumu, page/pageSize jako cyfry); reszta jest pomijana. */
export function inboxQuery(request: NextRequest): string {
  const params = request.nextUrl.searchParams;
  const parts: string[] = [];
  const status = params.get('status');
  if (status && (REPORT_STATUSES as readonly string[]).includes(status)) {
    parts.push(`status=${status as ReportStatus}`);
  }
  for (const name of ['page', 'pageSize'] as const) {
    const value = params.get(name);
    if (value && /^\d{1,5}$/.test(value)) {
      parts.push(`${name}=${value}`);
    }
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

/**
 * Zapytanie listy ORG_ADMIN (D-292): to co inboxQuery + szukanie (przycięte, bez znaków sterujących, max INBOX_SEARCH_MAX znaków,
 * zakodowane), źródło, okres i sortowanie z enumów. Widok kierownika zostaje przy inboxQuery (API odrzuca tam nowe parametry).
 */
export function adminInboxQuery(request: NextRequest): string {
  const params = request.nextUrl.searchParams;
  const parts = inboxQuery(request).replace(/^\?/, '').split('&').filter(Boolean);
  const q = (params.get('q') ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim();
  if (q && q.length <= INBOX_SEARCH_MAX) parts.push(`q=${encodeURIComponent(q)}`);
  const allowed: [string, readonly string[]][] = [
    ['source', REPORT_SOURCES],
    ['period', INBOX_PERIODS],
    ['sort', INBOX_SORTS],
  ];
  for (const [name, values] of allowed) {
    const value = params.get(name);
    if (value && values.includes(value)) parts.push(`${name}=${encodeURIComponent(value)}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

// Wszystkie ścieżki API są STAŁE; identyfikator zgłoszenia przechodzi przez isSafeId, ciała z jawnej allowlisty. Uprawnienia
// (ORG_ADMIN, DEPARTMENT_MANAGER i jego ograniczony zakres) egzekwuje apps/api - BFF niczego nie filtruje ani nie cache'uje.
export const threatReportRoutes = {
  list: (request: NextRequest) => proxyAuthenticated('GET', `/threat-reports/inbox${adminInboxQuery(request)}`),
  /** Eksport listy (D-355): te same filtry z allowlisty; stronicowanie pomijane (API zwraca wszystko do swojego limitu). */
  export: (request: NextRequest) => {
    const query = adminInboxQuery(request)
      .replace(/^\?/, '')
      .split('&')
      .filter((part) => part && !part.startsWith('page=') && !part.startsWith('pageSize='));
    return proxyAuthenticated('GET', `/threat-reports/inbox/export${query.length ? `?${query.join('&')}` : ''}`);
  },
  /** Dziennik eksportów listy (B-241, D-359): stała ścieżka, bez parametrów. */
  exports: () => proxyAuthenticated('GET', '/threat-reports/inbox/exports'),
  department: (request: NextRequest) => proxyAuthenticated('GET', `/threat-reports/department${inboxQuery(request)}`),
  detail: (id: string) => (isSafeId(id) ? proxyAuthenticated('GET', `/threat-reports/inbox/${id}`) : badId()),
  status: async (id: string, request: NextRequest) => {
    if (!isSafeId(id)) return badId();
    const body = await request.json().catch(() => null);
    if (!body || typeof body.status !== 'string' || !(REPORT_STATUSES as readonly string[]).includes(body.status)) return badBody();
    return proxyAuthenticated('POST', `/threat-reports/inbox/${id}/status`, { status: body.status });
  },
  note: async (id: string, request: NextRequest) => {
    if (!isSafeId(id)) return badId();
    const body = await request.json().catch(() => null);
    if (!body || typeof body.note !== 'string') return badBody();
    return proxyAuthenticated('POST', `/threat-reports/inbox/${id}/notes`, { note: body.note });
  },
};
