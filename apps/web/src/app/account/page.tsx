import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { decodeJwtPayload } from '@/lib/jwt';
import AppShell from '@/components/shell/AppShell';
import PageHeader from '@/components/ui/PageHeader';
import PageContainer from '@/components/ui/PageContainer';
import AvatarSettings from './_components/AvatarSettings';
import AccessibilitySettings from './_components/AccessibilitySettings';
import LanguageSettings from './_components/LanguageSettings';
import { isContentLocale } from '@cyberszkolo/content';
import { Role } from '@cyberszkolo/shared';
import OutlookConnections, { type OutlookConnection } from './_components/OutlookConnections';

// Ustawienia KONTA (każda zalogowana rola - middleware.ts), w odróżnieniu od
// /dashboard/settings, czyli ustawień ORGANIZACJI dla ORG_ADMIN-a. Sekcje: avatar (D-066) i dostępność (D-124); kolejne dokładamy tutaj.
export default async function AccountPage() {
  // middleware.ts już przekierował niezalogowanego - to dodatkowe
  // zabezpieczenie, nie główna linia obrony (patrz middleware.ts).
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }

  const payload = decodeJwtPayload(accessToken);
  const avatarResult = await fetchJson<{ avatarUrl: string | null }>(`${API_URL}/users/me/avatar`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });

  if (!avatarResult.ok && avatarResult.status === 401) {
    redirect('/login');
  }
  // Dostępność (D-124). Błąd odczytu nie blokuje ekranu: przełącznik startuje wyłączony (domyślne ustawienie konta).
  const preferencesResult = await fetchJson<{ noTimeLimits?: boolean; contentLocale?: string | null }>(`${API_URL}/users/me/preferences`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });

  // Połączenia dodatku Outlook (D-285) - role klienta (API odmawia SUPER_ADMIN-owi). Błąd odczytu ukrywa tylko tę kartę.
  const outlookResult =
    payload && payload.role !== Role.SUPER_ADMIN
      ? await fetchJson<OutlookConnection[]>(`${API_URL}/report-tokens`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        })
      : null;

  return (
    <AppShell userEmail={payload?.email ?? null} role={payload?.role}>
      {/* Wspólny kontener (B-190): ten sam margines na telefonie co reszta aplikacji (wcześniej 24 px zamiast 16 px). */}
      <PageContainer size={760}>
        <PageHeader title="Ustawienia konta" subtitle="Ustawienia Twojego konta w Unfooly." />
        {/* Błąd pobrania (5xx, awaria sieci) nie blokuje ekranu: sekcja startuje bez
            zaznaczonego presetu, a zapis i tak przechodzi przez API. */}
        <AvatarSettings initialAvatarUrl={avatarResult.ok ? avatarResult.data.avatarUrl : null} />
        <AccessibilitySettings initialNoTimeLimits={preferencesResult.ok && preferencesResult.data.noTimeLimits === true} />
        {/* Język szkoleń (D-133); błąd odczytu - „Automatycznie”. */}
        <LanguageSettings
          initialLocale={preferencesResult.ok && isContentLocale(preferencesResult.data.contentLocale) ? preferencesResult.data.contentLocale : null}
        />
        {outlookResult?.ok && Array.isArray(outlookResult.data) && <OutlookConnections initial={outlookResult.data} />}
      </PageContainer>
    </AppShell>
  );
}
