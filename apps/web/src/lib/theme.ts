// Motyw panelu po zalogowaniu (D-298): jasny / ciemny / wg systemu. Preferencja w cookie (bez danych osobowych, bez bazy), żeby serwer
// od razu wyrenderował właściwy motyw; brak cookie = wg systemu. Landing, logowanie i odtwarzacz mają własne, stałe motywy.
export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_COOKIE = 'unfooly_theme';
export const THEME_ROOT_ATTRIBUTE = 'data-ui';
export const THEME_ROOT_VALUE = 'saas';
/** Zdarzenie na `window` po zmianie preferencji w menu (ThemeSync w innych kontenerach odświeża swój motyw). */
export const THEME_CHANGE_EVENT = 'unfooly:theme-change';

export function parseThemePreference(value: string | undefined | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Motyw do pierwszego renderu na serwerze: przy „wg systemu” ciemny, a skrypt z nonce poprawia go przed pierwszym malowaniem. */
export function serverTheme(preference: ThemePreference): ResolvedTheme {
  return preference === 'light' ? 'light' : 'dark';
}

/**
 * Skrypt inline (z nonce CSP) wstawiany jako pierwsze dziecko kontenera przy preferencji „wg systemu”: ustawia `data-theme` rodzica wg
 * `prefers-color-scheme`, zanim przeglądarka namaluje treść (bez mignięcia ciemnego motywu u osób z jasnym systemem).
 */
export const SYSTEM_THEME_SCRIPT =
  "(function(){try{var e=document.currentScript&&document.currentScript.parentElement;if(e){e.setAttribute('data-theme',window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}}catch(_){}})();";

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): ResolvedTheme {
  return preference === 'system' ? (prefersDark ? 'dark' : 'light') : preference;
}

/** Zapis preferencji: cookie na rok (system = usunięcie cookie). */
export function themeCookie(preference: ThemePreference): string {
  return preference === 'system'
    ? `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax`
    : `${THEME_COOKIE}=${preference}; path=/; max-age=31536000; samesite=lax`;
}

export const THEME_OPTIONS: Array<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: 'Wg systemu' },
  { value: 'light', label: 'Jasny' },
  { value: 'dark', label: 'Ciemny' },
];
