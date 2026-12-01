import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { pickFields } from '@/lib/pick-fields';

// Ścieżki szkoleń (D-235): lista i utworzenie. Stała ścieżka, ciało z allowlisty pól (proxyAuthenticated pilnuje same-origin przy POST).
// Uprawnienia (ORG_ADMIN) i filtr po organizacji egzekwuje apps/api.
export async function GET() {
  const response = await proxyAuthenticated('GET', '/learning-paths');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export async function POST(request: NextRequest) {
  const body = pickFields(await request.json().catch(() => null), ['name', 'description', 'courses', 'isBoardPath']);
  if (!body) return NextResponse.json({ message: 'Nieprawidłowe żądanie.' }, { status: 400 });
  return proxyAuthenticated('POST', '/learning-paths', body);
}
