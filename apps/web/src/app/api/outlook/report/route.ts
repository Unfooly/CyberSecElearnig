import { NextRequest, NextResponse } from 'next/server';
import { proxyReportAddin } from '@/lib/bff';

// Zgłoszenie wiadomości z dodatku Outlook (D-285). Ciało z tej samej allowlisty pól co formularz w panelu (/api/threat-reports);
// limity, sanityzację, dopasowanie do symulacji i limity per osoba egzekwuje apps/api.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const optional = (value: unknown) => value === undefined || typeof value === 'string';
  if (
    !body ||
    typeof body.sender !== 'string' ||
    typeof body.subject !== 'string' ||
    !optional(body.body) ||
    !optional(body.headers) ||
    !optional(body.comment) ||
    (body.afterAnalysis !== undefined && typeof body.afterAnalysis !== 'boolean')
  ) {
    return NextResponse.json({ message: 'Nieprawidłowe dane zgłoszenia.' }, { status: 400 });
  }
  return proxyReportAddin(request, 'POST', '/threat-reports/addin', {
    sender: body.sender,
    subject: body.subject,
    ...(body.body ? { body: body.body } : {}),
    ...(body.headers ? { headers: body.headers } : {}),
    ...(body.comment ? { comment: body.comment } : {}),
    // Zgłoszenie z okienka „Sprawdź maila” (D-288) - w wynikach kampanii osobno.
    ...(body.afterAnalysis === true ? { afterAnalysis: true } : {}),
  });
}
