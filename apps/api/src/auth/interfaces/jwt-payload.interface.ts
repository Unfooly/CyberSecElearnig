import { Role } from '@cyberszkolo/shared';

export interface JwtPayload {
  sub: string;
  organizationId: string;
  role: Role;
  email: string;
  // Access token: chwila wydania w ms (iat ma tylko sekundy) - porównywana z
  // sessionsRevokedAt ("wyloguj wszędzie"). Tokeny sprzed tego pola: iat * 1000.
  iatMs?: number;
  // Refresh token: rodzina sesji i unikalny identyfikator tokenu.
  fid?: string;
  jti?: string;
  // Standardowe (dodawane przez jsonwebtoken).
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  userId: string;
  organizationId: string;
  role: Role;
  email: string;
  /** Chwila wydania access tokenu (ms) - tylko z JWT; porównywana z users.sessionsRevokedAt tam, gdzie decyzja idzie do bazy (D-285). */
  issuedAtMs?: number;
  /**
   * Użytkownik uwierzytelniony tokenem dodatku „Zgłoś phishing” (D-285), nie sesją. RolesGuard takiego użytkownika NIGDY nie
   * przepuszcza - token z roli ORG_ADMIN nie może otworzyć tras admina, nawet gdyby ktoś dopisał je do kontrolera dodatku.
   */
  via?: 'report-addin';
  /** Id tokenu dodatku (tylko gdy via = 'report-addin') - do odłączenia własnego połączenia. */
  reportTokenId?: string;
}
