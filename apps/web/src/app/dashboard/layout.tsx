import type { Viewport } from 'next';
import ThemeScope from '@/components/theme/ThemeScope';

// Pasek przeglądarki na telefonie w kolorze tła panelu (Web Interface Guidelines: theme-color = tło strony), wg motywu systemu.
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0B0810' },
    { media: '(prefers-color-scheme: light)', color: '#F8F7FB' },
  ],
};

// Motyw panelu administratora (D-298, styl „dashboard-saas”: jasny/ciemny wg preferencji). Strony /dashboard/** i tak owijają treść
// w AppShell (ten sam kontener motywu); ten obejmuje stany bez szkieletu (organizacja PENDING w ustawieniach, loading/error). Wydruk
// raportu - jasny (@media print). Uwaga: okno wstawione przez createPortal(..., document.body) wypada spod tego kontenera.
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <ThemeScope className="min-h-dvh bg-paper text-ink">{children}</ThemeScope>;
}
