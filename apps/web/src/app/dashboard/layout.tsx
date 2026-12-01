import type { Viewport } from 'next';

// Pasek przeglądarki na telefonie w kolorze tła ciemnego panelu (Web Interface Guidelines: theme-color = tło strony).
export const viewport: Viewport = { themeColor: '#0E0E10' };

// Ciemny motyw całego panelu administratora (D-237): tokeny kolorów pod [data-theme='dark'] (globals.css) obejmują wszystkie strony
// /dashboard/** razem z Topbarem, modalami i wykresami. Panel pracownika i odtwarzacz zostają jasne. Wydruk raportu - jasny (@media print).
// Jasny motyw wraca po usunięciu atrybutu. Uwaga: okno wstawione przez createPortal(..., document.body) wypada spod tego kontenera
// (dziś panel nie używa portali - Modal renderuje się w drzewie strony). Zakres: wyłącznie /dashboard/**; /reports, /account i
// /onboarding zostają jasne (decyzja właściciela: „/dashboard/** + Topbar admina”).
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="dark" className="min-h-dvh bg-paper text-ink">
      {children}
    </div>
  );
}
