import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify, JWTVerifyGetKey } from 'jose';
import { normalizeEmailValue } from '../../common/transforms/normalize-email';
import { CONSUMER_TENANT_ID, EntraConfig, readEntraConfig } from './entra-config';
import { EntraFlow, pkceChallenge } from './entra-flow';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_REQUEST_TIMEOUT_MS = 10_000;

/** Tożsamość z ZWERYFIKOWANEGO tokenu Microsoft (D-322). */
export interface EntraIdentity {
  /** `tid` - dzierżawa (małe litery). */
  tenantId: string;
  /** `oid` - stały identyfikator osoby w dzierżawie (małe litery). */
  objectId: string;
  /** Znormalizowany `email` albo null. */
  email: string | null;
  /**
   * Czy domenę adresu zweryfikował SAM Microsoft dla tej dzierżawy (`xms_edov` albo adres w `verified_primary_email`). Claim `email`
   * ustawia administrator dzierżawy i Microsoft go nie sprawdza - bez tej flagi e-mailowi nie wolno ufać (nOAuth).
   */
  emailDomainVerified: boolean;
}

/** Każda porażka przepływu (sieć, odpowiedź Microsoft, podpis, claimy) - wołający zamienia ją na jedną, ogólną odpowiedź. */
export class EntraFlowError extends Error {}

const truthy = (value: unknown) => value === true || value === 1 || value === '1' || value === 'true';

/**
 * Klient OIDC Microsoft Entra ID (D-322): adres logowania (kod autoryzacyjny + PKCE S256), wymiana kodu na token (z sekretem aplikacji,
 * serwer-serwer) i PEŁNA weryfikacja id_token: podpis kluczami Microsoft (JWKS, RS256), `aud` = nasza aplikacja, czas, `iss` dokładnie
 * `<authority>/<tid>/v2.0`, `nonce` z biletu, `tid`/`oid` w formacie UUID, bez wspólnej dzierżawy kont prywatnych i bez kont gości.
 * Tokenów Microsoft nie zapisujemy ani nie logujemy.
 */
@Injectable()
export class EntraOidcService {
  readonly config: EntraConfig | null;
  private readonly jwks: JWTVerifyGetKey | null;

  constructor(configService: ConfigService) {
    this.config = readEntraConfig(configService);
    this.jwks = this.config ? createRemoteJWKSet(new URL(`${this.config.authority}/common/discovery/v2.0/keys`)) : null;
  }

  get enabled(): boolean {
    return this.config !== null;
  }

  private required(): EntraConfig {
    if (!this.config) {
      throw new EntraFlowError('Logowanie Microsoft nie jest skonfigurowane.');
    }
    return this.config;
  }

  authorizationUrl(flow: EntraFlow): string {
    const config = this.required();
    const url = new URL(`${config.authority}/organizations/oauth2/v2.0/authorize`);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      response_type: 'code',
      redirect_uri: config.redirectUri,
      response_mode: 'query',
      scope: 'openid profile email',
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: pkceChallenge(flow.verifier),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return url.toString();
  }

  /** Kod autoryzacyjny → zweryfikowana tożsamość. Rzuca EntraFlowError przy każdej porażce. */
  async identify(code: string, flow: EntraFlow): Promise<EntraIdentity> {
    const config = this.required();
    let idToken: unknown;
    try {
      const response = await fetch(`${config.authority}/organizations/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: 'authorization_code',
          code,
          redirect_uri: config.redirectUri,
          code_verifier: flow.verifier,
          scope: 'openid profile email',
        }).toString(),
        signal: AbortSignal.timeout(TOKEN_REQUEST_TIMEOUT_MS),
        // POST z sekretem aplikacji nie idzie za przekierowaniem.
        redirect: 'error',
      });
      if (!response.ok) {
        // Bez treści odpowiedzi w komunikacie (może zawierać szczegóły żądania).
        throw new EntraFlowError(`Wymiana kodu odrzucona (${response.status}).`);
      }
      idToken = ((await response.json()) as { id_token?: unknown })?.id_token;
    } catch (error) {
      throw error instanceof EntraFlowError ? error : new EntraFlowError('Wymiana kodu nie powiodła się.');
    }
    if (typeof idToken !== 'string') {
      throw new EntraFlowError('Brak id_token w odpowiedzi.');
    }
    return this.verifyIdToken(idToken, flow.nonce);
  }

  async verifyIdToken(idToken: string, expectedNonce: string): Promise<EntraIdentity> {
    const config = this.required();
    let payload: Record<string, unknown>;
    try {
      ({ payload } = await jwtVerify(idToken, this.jwks!, {
        audience: config.clientId,
        algorithms: ['RS256'],
        clockTolerance: 60,
        requiredClaims: ['exp', 'iat', 'tid', 'oid', 'nonce'],
      }));
    } catch {
      throw new EntraFlowError('Nieprawidłowy id_token.');
    }

    const tenantId = typeof payload.tid === 'string' ? payload.tid.toLowerCase() : '';
    const objectId = typeof payload.oid === 'string' ? payload.oid.toLowerCase() : '';
    if (!UUID.test(tenantId) || !UUID.test(objectId) || tenantId === CONSUMER_TENANT_ID) {
      throw new EntraFlowError('Nieprawidłowa dzierżawa albo osoba.');
    }
    // `iss` z punktu „organizations” to szablon z {tenantid} - porównujemy z konkretnym `tid` (token podpisany przez Microsoft dla innej
    // dzierżawy niż deklarowana nie przejdzie).
    if (payload.iss !== `${config.authority}/${tenantId}/v2.0`) {
      throw new EntraFlowError('Nieprawidłowy wystawca.');
    }
    if (typeof payload.nonce !== 'string' || payload.nonce !== expectedNonce) {
      throw new EntraFlowError('Nieprawidłowy nonce.');
    }
    // Konto gościa (B2B). `acct` (optional claim: 0 = członek, 1 = gość) rozstrzyga, gdy jest - wtedy członek domeny federacyjnej
    // (ADFS/Okta) z własnym `idp` nie jest odrzucany. Bez `acct`: `idp` innej dzierżawy niż wydająca token = gość (fail-closed).
    if (payload.acct !== undefined) {
      if (Number(payload.acct) !== 0) {
        throw new EntraFlowError('Konto gościa.');
      }
    } else if (payload.idp !== undefined && payload.idp !== `https://sts.windows.net/${tenantId}/`) {
      throw new EntraFlowError('Konto gościa.');
    }

    const email = typeof payload.email === 'string' && payload.email.includes('@') ? normalizeEmailValue(payload.email) : null;
    const verifiedPrimary = Array.isArray(payload.verified_primary_email)
      ? payload.verified_primary_email.filter((value): value is string => typeof value === 'string').map(normalizeEmailValue)
      : [];
    const emailDomainVerified = email !== null && (truthy(payload.xms_edov) || verifiedPrimary.includes(email));
    return { tenantId, objectId, email, emailDomainVerified };
  }
}
