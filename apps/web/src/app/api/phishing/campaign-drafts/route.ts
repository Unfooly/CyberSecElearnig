import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { buildDraftBody } from '@/lib/campaign-body';

// Szkice kampanii (D-357). Tylko ORG_ADMIN - egzekwuje apps/api.
export async function GET() {
  return proxyAuthenticated('GET', '/phishing/campaign-drafts');
}

// Nowy szkic z kreatora. Ciało z jawnej allowlisty; identyfikatory sprawdza apps/api w organizacji z tokenu.
export async function POST(request: NextRequest) {
  const body = buildDraftBody(await request.json().catch(() => null));
  if (!body) {
    return NextResponse.json({ message: 'Nieprawidłowe dane szkicu kampanii.' }, { status: 400 });
  }
  return proxyAuthenticated('POST', '/phishing/campaign-drafts', body);
}
