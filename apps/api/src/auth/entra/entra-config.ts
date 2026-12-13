import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Adres Microsoft identity platform. Zmiana tylko poza produkcją (testy e2e podstawiają lokalnego „Microsofta”). */
export const MICROSOFT_AUTHORITY = 'https://login.microsoftonline.com';

/** Wspólna dzierżawa kont PRYWATNYCH Microsoft (MSA) - nigdy nie przyjmujemy (D-322; CHECK w bazie). */
export const CONSUMER_TENANT_ID = '9188040d-6c67-4c5b-b112-36a304b66dad';

/** Ścieżka strony panelu, na którą Microsoft odsyła przeglądarkę (zarejestrowana w Azure jako Redirect URI). */
export const ENTRA_CALLBACK_PATH = '/auth/microsoft/callback';

export interface EntraConfig {
  clientId: string;
  clientSecret: string;
  /** Bez końcowego ukośnika. */
  authority: string;
  redirectUri: string;
}

/**
 * Konfiguracja logowania kontem Microsoft (D-322): `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` (jedna wielodostępna aplikacja w Azure, typ
 * „organizations”), `FRONTEND_URL` (adres panelu). Brak któregokolwiek = logowanie Microsoft wyłączone (null), reszta aplikacji działa.
 * `ENTRA_AUTHORITY_URL` honorujemy wyłącznie poza produkcją.
 */
export function readEntraConfig(config: ConfigService): EntraConfig | null {
  const clientId = config.get<string>('ENTRA_CLIENT_ID')?.trim();
  const clientSecret = config.get<string>('ENTRA_CLIENT_SECRET')?.trim();
  const frontendUrl = config.get<string>('FRONTEND_URL')?.trim().replace(/\/+$/, '');
  if (!clientId || !clientSecret || !frontendUrl) {
    return null;
  }
  const override = config.get<string>('NODE_ENV') === 'production' ? undefined : config.get<string>('ENTRA_AUTHORITY_URL')?.trim();
  if (override) {
    // Ta zmienna oddaje podpis tożsamości innemu serwerowi - na serwerze z pomyłkowym NODE_ENV musi być widać to w logach.
    new Logger('EntraConfig').warn(`ENTRA_AUTHORITY_URL aktywny (${override}) - logowanie Microsoft ufa temu serwerowi. Tylko testy.`);
  }
  return {
    clientId,
    clientSecret,
    authority: (override || MICROSOFT_AUTHORITY).replace(/\/+$/, ''),
    redirectUri: `${frontendUrl}${ENTRA_CALLBACK_PATH}`,
  };
}
