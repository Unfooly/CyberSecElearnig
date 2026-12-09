import { NextRequest, NextResponse } from 'next/server';
import { proxyReportAddin } from '@/lib/bff';

// Ocena maila przez AI z okienka „Sprawdź maila” w Outlooku (D-288). Uwierzytelnia token dodatku z nagłówka, nie sesja. Allowlista pól
// i kształtu (inne klucze z żądania nie docierają do API); limity długości, przełącznik organizacji i limity ocen egzekwuje apps/api.
const MAX_LINKS = 30;

const optionalString = (value: unknown) => value === undefined || typeof value === 'string';

function validLinks(value: unknown): value is Array<{ href: string; text: string }> {
  return (
    Array.isArray(value) &&
    value.length <= MAX_LINKS &&
    value.every((link) => typeof link === 'object' && link !== null && typeof link.href === 'string' && typeof link.text === 'string')
  );
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.sender !== 'string' ||
    typeof body.subject !== 'string' ||
    !optionalString(body.body) ||
    !optionalString(body.headers) ||
    (body.links !== undefined && !validLinks(body.links))
  ) {
    return NextResponse.json({ message: 'Nieprawidłowe dane wiadomości.' }, { status: 400 });
  }
  return proxyReportAddin(request, 'POST', '/threat-reports/addin/analyze', {
    sender: body.sender,
    subject: body.subject,
    ...(body.body ? { body: body.body } : {}),
    ...(body.headers ? { headers: body.headers } : {}),
    ...(body.links?.length ? { links: body.links.map((link: { href: string; text: string }) => ({ href: link.href, text: link.text })) } : {}),
  });
}
