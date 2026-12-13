import type { ReactNode } from 'react';

const SIZES = {
  760: 'max-w-[760px]',
  900: 'max-w-[900px]',
  1080: 'max-w-[1080px]',
  // Widoki formularzowe (Ustawienia, D-316; D-318 - dwie kolumny „opis | karta” potrzebują 5xl).
  form: 'max-w-5xl',
  // Widoki z tabelami i dashboard (D-316, zastępuje dawne 1280 px i pełną szerokość dashboardu z 2026-12-02).
  wide: 'max-w-[1440px]',
} as const;

// Wspólny kontener stron zalogowanych (feat/mobile-app-shell): gutter 16 px na telefonie (px-4), 24 px od sm, 32 px od lg; górny odstęp 24 px.
// D-316: treść wyrównana do lewej (bez `mx-auto`) - na szerokim ekranie pusta przestrzeń zostaje po prawej, a nie między paskiem bocznym
// a treścią. `size` to wyłącznie górna granica szerokości, nie układ wewnątrz stron.
export default function PageContainer({ size, children }: { size: keyof typeof SIZES; children: ReactNode }) {
  return <main className={`w-full ${SIZES[size]} px-4 pb-12 pt-6 sm:px-6 lg:px-8`}>{children}</main>;
}
