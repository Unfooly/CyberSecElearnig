import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { isSafeId } from '@/lib/safe-id';

// Odłączenie jednego własnego połączenia dodatku Outlook (D-285). Cudzy token = 404 z API.
export async function DELETE(_request: NextRequest, { params }: { params: { id: string } }) {
  if (!isSafeId(params.id)) return NextResponse.json({ message: 'Nieprawidłowy identyfikator.' }, { status: 400 });
  return proxyAuthenticated('DELETE', `/report-tokens/${params.id}`);
}
