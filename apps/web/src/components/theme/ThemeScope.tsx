import { cookies, headers } from 'next/headers';
import type { ReactNode } from 'react';
import { parseThemePreference, serverTheme, SYSTEM_THEME_SCRIPT, THEME_COOKIE, type ThemePreference } from '@/lib/theme';
import ThemeSync from './ThemeSync';

function readRequest(): { preference: ThemePreference; nonce: string | undefined } {
  // Poza żądaniem (testy komponentów) cookies()/headers() rzucają - wtedy wg systemu, bez skryptu.
  try {
    return { preference: parseThemePreference(cookies().get(THEME_COOKIE)?.value), nonce: headers().get('x-nonce') ?? undefined };
  } catch {
    return { preference: 'system', nonce: undefined };
  }
}

/**
 * Kontener motywu panelu po zalogowaniu (D-298): `data-ui="saas"` + `data-theme` (jasny/ciemny). Preferencja z cookie; przy „wg systemu”
 * skrypt z nonce ustawia motyw przed pierwszym malowaniem, a ThemeSync pilnuje go po nawigacji po stronie klienta i zmianie systemu.
 * suppressHydrationWarning: skrypt mógł zmienić `data-theme` przed hydracją.
 */
export default function ThemeScope({ className = '', children, ...rest }: { className?: string; children: ReactNode } & Record<`data-${string}`, string>) {
  const { preference, nonce } = readRequest();
  return (
    <div data-ui="saas" data-theme={serverTheme(preference)} data-theme-pref={preference} suppressHydrationWarning className={className} {...rest}>
      {/* suppressHydrationWarning: przeglądarka ukrywa wartość `nonce` po zastosowaniu CSP (getAttribute = ""). */}
      {preference === 'system' && nonce && <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SYSTEM_THEME_SCRIPT }} />}
      <ThemeSync preference={preference} />
      {children}
    </div>
  );
}
