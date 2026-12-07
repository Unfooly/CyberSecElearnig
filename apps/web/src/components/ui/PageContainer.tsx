import type { ReactNode } from 'react';

const SIZES = {
  760: 'max-w-[760px]',
  900: 'max-w-[900px]',
  1080: 'max-w-[1080px]',
  1280: 'max-w-[1280px]',
  // Pełna szerokość okna (dashboard, decyzja właściciela 2026-12-02) - tylko gutter, bez górnej granicy.
  full: 'max-w-none',
} as const;

// Wspólny kontener stron zalogowanych (feat/mobile-app-shell): gutter 16 px na telefonie (px-4), rosnący do 40 px od
// lg (px-10) - dokładnie tak jak każda z 12 stron miała dziś na desktopie, tylko bez sztywnego px-10 na wąskich
// ekranach, które wypychało stronę w bok (poziome przewijanie przy 360 px). `size` = max-w-[Npx] z dawnego className
// tej konkretnej strony - podmieniamy WYŁĄCZNIE gutter, nie układ wewnątrz stron.
// `tightBottom` - dashboard (przebudowa 2026-12-07): mniejszy dolny margines od lg, żeby Przegląd mieścił się na jednym ekranie.
export default function PageContainer({ size, children, tightBottom = false }: { size: keyof typeof SIZES; children: ReactNode; tightBottom?: boolean }) {
  return <main className={`mx-auto w-full ${SIZES[size]} px-4 pb-12 pt-6 sm:px-6 sm:pt-9 lg:px-10 ${tightBottom ? 'lg:pb-6' : ''}`}>{children}</main>;
}
