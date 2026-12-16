import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';
import { pickFields } from '@/lib/pick-fields';

// Przypomnienie o zaległych szkoleniach na żądanie (D-352). Bez `courseIds` = wszystkie kursy; uprawnienia, limit i odbiorców ustala API.
export async function POST(request: NextRequest) {
  const body = pickFields(await request.json().catch(() => null), ['courseIds']);
  if (!body) return NextResponse.json({ message: 'Nieprawidłowe żądanie.' }, { status: 400 });
  return proxyAuthenticated('POST', '/course-assignments/reminders', body);
}
