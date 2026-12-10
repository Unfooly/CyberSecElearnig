'use client';

import { useLayoutEffect, useRef } from 'react';
import { parseThemePreference, resolveTheme, THEME_CHANGE_EVENT } from '@/lib/theme';

/**
 * Pilnuje `data-theme` swojego kontenera (ThemeScope) w przeglądarce: po nawigacji po stronie klienta (skrypt inline wtedy się nie
 * wykonuje), po zmianie motywu systemu przy preferencji „wg systemu” i po zmianie preferencji w menu użytkownika. Nic nie renderuje.
 */
// `preference` (z serwera) w zależnościach: po router.refresh() React nadpisuje `data-theme` wartością z serwera (dla „wg systemu”
// zawsze „dark”), więc po każdej zmianie propa motyw liczymy od nowa przed malowaniem.
export default function ThemeSync({ preference }: { preference: string }) {
  const markerRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const root = markerRef.current?.parentElement;
    if (!root) return;
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const apply = () => {
      const preference = parseThemePreference(root.getAttribute('data-theme-pref'));
      root.setAttribute('data-theme', resolveTheme(preference, media?.matches ?? true));
    };
    apply();
    media?.addEventListener?.('change', apply);
    window.addEventListener(THEME_CHANGE_EVENT, apply);
    return () => {
      media?.removeEventListener?.('change', apply);
      window.removeEventListener(THEME_CHANGE_EVENT, apply);
    };
  }, [preference]);

  return <span ref={markerRef} hidden />;
}
