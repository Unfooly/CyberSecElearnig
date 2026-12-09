import { NextRequest, NextResponse } from 'next/server';
import { proxyAuthenticated } from '@/lib/bff';

// Ustawienia zmieniane z UI: selfJoinEnabled, leaderboardEnabled (ranking organizacji, D-112), mailAnalysisAiEnabled (ocena maila
// przez AI w dodatku Outlooka, D-288) i timezone (strefa IANA, poprawność sprawdza API). Allowlista pól po stronie BFF - inne klucze z
// żądania (np. status, name) nigdy nie docierają do API. Wymagane co najmniej jedno z pól.
export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const hasSelfJoin = typeof body?.selfJoinEnabled === 'boolean';
  const hasLeaderboard = typeof body?.leaderboardEnabled === 'boolean';
  const hasMailAnalysisAi = typeof body?.mailAnalysisAiEnabled === 'boolean';
  const hasTimezone = typeof body?.timezone === 'string' && body.timezone.length <= 64;
  if (!hasSelfJoin && !hasLeaderboard && !hasMailAnalysisAi && !hasTimezone) {
    return NextResponse.json({ message: 'Nieprawidłowe dane.' }, { status: 400 });
  }
  return proxyAuthenticated('PATCH', '/organization/settings', {
    ...(hasSelfJoin ? { selfJoinEnabled: body.selfJoinEnabled } : {}),
    ...(hasLeaderboard ? { leaderboardEnabled: body.leaderboardEnabled } : {}),
    ...(hasMailAnalysisAi ? { mailAnalysisAiEnabled: body.mailAnalysisAiEnabled } : {}),
    ...(hasTimezone ? { timezone: body.timezone } : {}),
  });
}
