// Kontrakt `GET /organization/sso` (apps/api, D-322). Osobny moduł (nie plik z 'use client'): walidator woła też strona serwerowa
// ustawień, a funkcja z modułu klienckiego jest po stronie serwera tylko referencją - wywołanie wywraca render.

export interface SsoStatus {
  available: boolean;
  connected: boolean;
  requireSso: boolean;
  connectedAt: string | null;
}

export const isSsoStatus = (value: unknown): value is SsoStatus => {
  const candidate = value as SsoStatus | null;
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    typeof candidate.available === 'boolean' &&
    typeof candidate.connected === 'boolean' &&
    typeof candidate.requireSso === 'boolean' &&
    (candidate.connectedAt === null || typeof candidate.connectedAt === 'string')
  );
};
