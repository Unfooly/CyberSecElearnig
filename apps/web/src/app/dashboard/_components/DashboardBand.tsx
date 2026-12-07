import type { ReactNode } from 'react';

// Pas sekcji dashboardu (D-243): grupa kart na pełną szerokość okna. Ujemny margines = gutter PageContainer (px-4 / sm:px-6 / lg:px-10),
// więc tło pasa sięga krawędzi okna, a karty zostają w tej samej kolumnie. `tone="alt"` - co druga grupa ma odrobinę jaśniejszy ton
// (`.dash-band-alt` w globals.css, tylko ciemny motyw na ekranie); na wydruku pasów nie ma, a odstęp między grupami jest jak dawny gap.
export default function DashboardBand({ tone = 'base', children }: { tone?: 'base' | 'alt'; children: ReactNode }) {
  return (
    <div
      className={`-mx-4 px-4 py-4 first:pt-0 sm:-mx-6 sm:px-6 sm:py-6 sm:first:pt-0 lg:-mx-10 lg:px-10 print:py-2 ${tone === 'alt' ? 'dash-band-alt' : ''}`}
    >
      {children}
    </div>
  );
}
