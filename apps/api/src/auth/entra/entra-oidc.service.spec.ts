import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { FakeEntra, startFakeEntra } from '../../../test/helpers/fake-entra';
import { CONSUMER_TENANT_ID, MICROSOFT_AUTHORITY, readEntraConfig } from './entra-config';
import { newEntraFlow, pkceChallenge } from './entra-flow';
import { EntraFlowError, EntraOidcService } from './entra-oidc.service';

const FRONTEND = 'https://panel.example.test';
const REDIRECT = `${FRONTEND}/auth/microsoft/callback`;

// Generowanie kluczy RSA i lokalny serwer HTTP - przy pełnym, równoległym przebiegu testów domyślne 5 s bywa za mało.
jest.setTimeout(30_000);

const configFrom =(values: Record<string, string | undefined>) => ({ get: (key: string) => values[key] }) as unknown as ConfigService;

describe('EntraOidcService - weryfikacja tokenu Microsoft (D-322)', () => {
  let fake: FakeEntra;
  let service: EntraOidcService;
  const tid = randomUUID();
  const oid = randomUUID();

  beforeAll(async () => {
    fake = await startFakeEntra({ redirectUri: REDIRECT });
    service = new EntraOidcService(
      configFrom({
        ENTRA_CLIENT_ID: fake.clientId,
        ENTRA_CLIENT_SECRET: fake.clientSecret,
        FRONTEND_URL: `${FRONTEND}/`,
        ENTRA_AUTHORITY_URL: fake.authority,
        NODE_ENV: 'test',
      }),
    );
  });

  afterAll(() => fake.close());

  const claims = (nonce: string, extra: Record<string, unknown> = {}) => ({
    tid,
    oid,
    nonce,
    email: 'Anna.Nowak@Firma.example',
    xms_edov: true,
    ...extra,
  });

  it('konfiguracja: brak klucza = wyłączone; produkcja ignoruje ENTRA_AUTHORITY_URL; redirect z FRONTEND_URL', () => {
    expect(readEntraConfig(configFrom({ ENTRA_CLIENT_ID: 'x', FRONTEND_URL: FRONTEND }))).toBeNull();
    const production = readEntraConfig(
      configFrom({ ENTRA_CLIENT_ID: 'x', ENTRA_CLIENT_SECRET: 'y', FRONTEND_URL: FRONTEND, ENTRA_AUTHORITY_URL: 'http://evil.test', NODE_ENV: 'production' }),
    );
    expect(production).toEqual({ clientId: 'x', clientSecret: 'y', authority: MICROSOFT_AUTHORITY, redirectUri: REDIRECT });
    expect(service.config?.redirectUri).toBe(REDIRECT);
  });

  it('adres logowania: punkt „organizations”, kod + PKCE S256, state, nonce, redirect, wybór konta', () => {
    const flow = newEntraFlow('login', Date.now());
    const url = new URL(service.authorizationUrl(flow));

    expect(`${url.origin}${url.pathname}`).toBe(`${fake.authority}/organizations/oauth2/v2.0/authorize`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: fake.clientId,
      response_type: 'code',
      redirect_uri: REDIRECT,
      response_mode: 'query',
      scope: 'openid profile email',
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: pkceChallenge(flow.verifier),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
  });

  it('kod → tożsamość: wymiana z sekretem i verifierem PKCE, e-mail znormalizowany, domena zweryfikowana przez Microsoft', async () => {
    const flow = newEntraFlow('login', Date.now());
    const code = fake.issueCode(await fake.signIdToken(claims(flow.nonce)), pkceChallenge(flow.verifier));

    await expect(service.identify(code, flow)).resolves.toEqual({
      tenantId: tid,
      objectId: oid,
      email: 'anna.nowak@firma.example',
      emailDomainVerified: true,
    });
    // Kod jednorazowy.
    await expect(service.identify(code, flow)).rejects.toBeInstanceOf(EntraFlowError);
  });

  it('wymiana odrzucona, gdy verifier PKCE nie pasuje (kod przechwycony bez biletu)', async () => {
    const flow = newEntraFlow('login', Date.now());
    const other = newEntraFlow('login', Date.now());
    const code = fake.issueCode(await fake.signIdToken(claims(flow.nonce)), pkceChallenge(flow.verifier));

    await expect(service.identify(code, { ...flow, verifier: other.verifier })).rejects.toBeInstanceOf(EntraFlowError);
  });

  it('e-mail bez potwierdzenia domeny przez Microsoft: emailDomainVerified = false (chyba że adres jest w verified_primary_email)', async () => {
    const nonce = 'n-1';
    const unverified = await service.verifyIdToken(await fake.signIdToken(claims(nonce, { xms_edov: false })), nonce);
    expect(unverified.emailDomainVerified).toBe(false);

    const missing = await service.verifyIdToken(await fake.signIdToken(claims(nonce, { xms_edov: undefined })), nonce);
    expect(missing.emailDomainVerified).toBe(false);

    const primary = await service.verifyIdToken(
      await fake.signIdToken(claims(nonce, { xms_edov: undefined, verified_primary_email: ['anna.nowak@firma.example'] })),
      nonce,
    );
    expect(primary.emailDomainVerified).toBe(true);

    const noEmail = await service.verifyIdToken(await fake.signIdToken(claims(nonce, { email: undefined })), nonce);
    expect(noEmail).toMatchObject({ email: null, emailDomainVerified: false });
  });

  it('odrzuca token: wystawca innej dzierżawy niż tid', async () => {
    const nonce = 'n-4';
    const token = await fake.signIdToken({ ...claims(nonce), iss: `${fake.authority}/${randomUUID()}/v2.0` });
    await expect(service.verifyIdToken(token, nonce)).rejects.toBeInstanceOf(EntraFlowError);
  });

  it.each([
    ['obcy klucz podpisu', { rogue: true }, {}],
    ['inna aplikacja (aud)', {}, { aud: randomUUID() }],
    ['inny nonce', {}, { nonce: 'cudzy' }],
    ['wygasły', {}, { exp: Math.floor(Date.now() / 1000) - 3600 }],
    ['konto gościa (idp innej dzierżawy)', {}, { idp: `https://sts.windows.net/${randomUUID()}/` }],
    ['konto prywatne jako gość (idp live.com)', {}, { idp: 'live.com' }],
    ['wspólna dzierżawa kont prywatnych', {}, { tid: CONSUMER_TENANT_ID }],
    ['tid nie jest UUID', {}, { tid: 'common' }],
    ['oid nie jest UUID', {}, { oid: "1' OR 1=1" }],
  ] as const)('odrzuca token: %s', async (_label, signOptions, override) => {
    const nonce = 'n-2';
    const token = await fake.signIdToken({ ...claims(nonce), ...override }, signOptions);
    await expect(service.verifyIdToken(token, nonce)).rejects.toBeInstanceOf(EntraFlowError);
  });

  it('acct rozstrzyga o gościu, gdy jest: 1 = odrzucony (nawet bez idp), 0 = członek (także z idp federacji domeny)', async () => {
    const nonce = 'n-5';
    await expect(service.verifyIdToken(await fake.signIdToken(claims(nonce, { acct: 1 })), nonce)).rejects.toBeInstanceOf(EntraFlowError);
    await expect(
      service.verifyIdToken(await fake.signIdToken(claims(nonce, { acct: 0, idp: 'https://adfs.firma.example/adfs/services/trust' })), nonce),
    ).resolves.toMatchObject({ tenantId: tid });
  });

  it('akceptuje własne idp dzierżawy (konto członka)', async () => {
    const nonce = 'n-3';
    const token = await fake.signIdToken(claims(nonce, { idp: `https://sts.windows.net/${tid}/` }));
    await expect(service.verifyIdToken(token, nonce)).resolves.toMatchObject({ tenantId: tid, objectId: oid });
  });
});
