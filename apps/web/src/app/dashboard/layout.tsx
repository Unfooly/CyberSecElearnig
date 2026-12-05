import type { Viewport } from 'next';

// Pasek przeglądarki na telefonie w kolorze tła ciemnego panelu (Web Interface Guidelines: theme-color = tło strony).
export const viewport: Viewport = { themeColor: '#0B0810' };

// Ciemny motyw całego panelu administratora (D-237, paleta „fiolet” D-257). Strony /dashboard/** i tak owijają treść w AppShell (ten sam
// atrybut); ten kontener obejmuje stany bez szkieletu (organizacja PENDING w ustawieniach, loading/error). Wydruk raportu - jasny
// (@media print). Uwaga: okno wstawione przez createPortal(..., document.body) wypada spod tego kontenera (dziś panel nie używa portali -
// Modal renderuje się w drzewie strony).
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="dark" className="min-h-dvh bg-paper text-ink">
      {children}
    </div>
  );
}
