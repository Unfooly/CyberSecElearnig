import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { buildDraftBody } from '@/lib/campaign-body';
import { isSafeId } from '@/lib/safe-id';

const BAD_ID = () => NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400 });

// Zapis zmian w szkicu kampanii (D-357) - tylko pola z allowlisty.
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) {
    return BAD_ID();
  }
  const body = buildDraftBody(await request.json().catch(() => null));
  if (!body) {
    return NextResponse.json({ message: 'Nieprawidłowe dane szkicu kampanii.' }, { status: 400 });
  }
  return proxyAuthenticated('PUT', `/phishing/campaign-drafts/${params.id}`, body);
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) {
    return BAD_ID();
  }
  return proxyAuthenticated('DELETE', `/phishing/campaign-drafts/${params.id}`);
}
