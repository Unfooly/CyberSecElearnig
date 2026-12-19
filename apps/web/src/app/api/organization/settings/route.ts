import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';

// Ustawienia zmieniane z UI: name (nazwa wyświetlana, D-358; długość i znaki sprawdza API), selfJoinEnabled, leaderboardEnabled
// (ranking organizacji, D-112), mailAnalysisAiEnabled (ocena maila przez AI w dodatku Outlooka, D-288) i timezone (strefa IANA,
// poprawność sprawdza API). Allowlista pól po stronie BFF - inne klucze z żądania (np. status, plan) nigdy nie docierają do API.
// Wymagane co najmniej jedno z pól.
export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const hasName = typeof body?.name === 'string' && body.name.length <= 255;
  // Nazwa podana, ale nieprawidłowa: odmowa całego żądania - inaczej reszta pól zapisałaby się, a klient uznałby nazwę za zapisaną.
  if (body?.name !== undefined && !hasName) {
    return NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });
  }
  const hasSelfJoin = typeof body?.selfJoinEnabled === 'boolean';
  const hasLeaderboard = typeof body?.leaderboardEnabled === 'boolean';
  const hasMailAnalysisAi = typeof body?.mailAnalysisAiEnabled === 'boolean';
  const hasTimezone = typeof body?.timezone === 'string' && body.timezone.length <= 64;
  if (!hasName && !hasSelfJoin && !hasLeaderboard && !hasMailAnalysisAi && !hasTimezone) {
    return NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });
  }
  return proxyAuthenticated('PATCH', '/organization/settings', {
    ...(hasName ? { name: body.name } : {}),
    ...(hasSelfJoin ? { selfJoinEnabled: body.selfJoinEnabled } : {}),
    ...(hasLeaderboard ? { leaderboardEnabled: body.leaderboardEnabled } : {}),
    ...(hasMailAnalysisAi ? { mailAnalysisAiEnabled: body.mailAnalysisAiEnabled } : {}),
    ...(hasTimezone ? { timezone: body.timezone } : {}),
  });
}
