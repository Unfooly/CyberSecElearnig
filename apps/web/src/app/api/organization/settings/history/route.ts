import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';

// Kursor = id wpisu (cuid) - wąska allowlista znaków, zanim trafi do ścieżki zapytania API (API sprawdza go jeszcze raz).
const CURSOR = /^[A-Za-z0-9_-]{1,64}$/;

// „Historia zmian” ustawień organizacji (B-199, D-246; tylko ORG_ADMIN - egzekwuje apps/api). Zawiera e-maile administratorów - bez cache.
export async function GET(request: NextRequest) {
  const cursor = request.nextUrl.searchParams.get('cursor');
  if (cursor !== null && !CURSOR.test(cursor)) {
    return NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });
  }
  const response = await proxyAuthenticated('GET', `/organization/settings/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
