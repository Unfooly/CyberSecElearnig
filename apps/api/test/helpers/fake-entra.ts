import { createHash, randomUUID } from 'crypto';
import { createServer, IncomingMessage, Server } from 'http';
import { AddressInfo } from 'net';
import { exportJWK, generateKeyPair, KeyLike, SignJWT } from 'jose';

/**
 * Lokalny „Microsoft identity platform” do testów logowania Entra ID (D-322): klucze podpisu (JWKS) i wymiana kodu na id_token z
 * kontrolą sekretu aplikacji, redirect_uri i PKCE (S256). Kody są jednorazowe. Tylko do testów - nigdy w kodzie aplikacji.
 */
export interface FakeEntra {
  authority: string;
  clientId: string;
  clientSecret: string;
  /** Podpisany id_token: domyślne claimy (aud, iss dla `tid`, iat/exp) + nadpisania. `rogue` = obcy klucz (spoza JWKS). */
  signIdToken(claims: Record<string, unknown>, options?: { rogue?: boolean }): Promise<string>;
  /** Rejestruje jednorazowy kod: wymiana przejdzie tylko z verifierem pasującym do `codeChallenge`. */
  issueCode(idToken: string, codeChallenge: string): string;
  tokenRequests: number;
  close(): Promise<void>;
}

const readBody = (request: IncomingMessage) =>
  new Promise<string>((resolve) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => resolve(body));
  });

export async function startFakeEntra(options: { clientId?: string; clientSecret?: string; redirectUri: string }): Promise<FakeEntra> {
  const clientId = options.clientId ?? randomUUID();
  const clientSecret = options.clientSecret ?? `secret-${randomUUID()}`;
  const keys = await generateKeyPair('RS256');
  const rogue = await generateKeyPair('RS256');
  const kid = 'fake-entra-key';
  const jwk = { ...(await exportJWK(keys.publicKey)), kid, alg: 'RS256', use: 'sig' };
  const codes = new Map<string, { idToken: string; codeChallenge: string }>();

  let authority = '';
  const fake: FakeEntra = {
    authority: '',
    clientId,
    clientSecret,
    tokenRequests: 0,
    async signIdToken(claims, signOptions) {
      const tid = String(claims.tid ?? '');
      const now = Math.floor(Date.now() / 1000);
      const key: KeyLike = signOptions?.rogue ? rogue.privateKey : keys.privateKey;
      return new SignJWT({ ver: '2.0', aud: clientId, iss: `${authority}/${tid}/v2.0`, iat: now, nbf: now, exp: now + 3600, ...claims })
        .setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
        .sign(key);
    },
    issueCode(idToken, codeChallenge) {
      const code = `code-${randomUUID()}`;
      codes.set(code, { idToken, codeChallenge });
      return code;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };

  const server: Server = createServer(async (request, response) => {
    const json = (status: number, body: unknown) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    if (request.method === 'GET' && request.url === '/common/discovery/v2.0/keys') {
      return json(200, { keys: [jwk] });
    }
    if (request.method === 'POST' && request.url === '/organizations/oauth2/v2.0/token') {
      fake.tokenRequests += 1;
      const form = new URLSearchParams(await readBody(request));
      const entry = codes.get(form.get('code') ?? '');
      codes.delete(form.get('code') ?? '');
      const verifier = form.get('code_verifier') ?? '';
      const valid =
        entry &&
        form.get('grant_type') === 'authorization_code' &&
        form.get('client_id') === clientId &&
        form.get('client_secret') === clientSecret &&
        form.get('redirect_uri') === options.redirectUri &&
        createHash('sha256').update(verifier).digest('base64url') === entry.codeChallenge;
      return valid ? json(200, { token_type: 'Bearer', id_token: entry.idToken }) : json(400, { error: 'invalid_grant' });
    }
    json(404, { error: 'not_found' });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  authority = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  fake.authority = authority;
  return fake;
}
