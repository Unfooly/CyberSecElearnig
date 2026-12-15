import ThemeScope from '@/components/theme/ThemeScope';

// Szkielet osiągnięć (D-225): bez niego przejście na /courses/achievements pokazywałoby szkielet strony głównej (/courses/loading.tsx),
// który nie pasuje do siatki odznak.
export default function AchievementsLoading() {
  return (
    // Motyw panelu wg preferencji (D-298) - bez błysku innego tła.
    <ThemeScope className="min-h-dvh bg-paper lg:pl-[228px]">
      <p className="sr-only" role="status">
        Ładowanie…
      </p>
      <div className="w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-8" aria-busy="true" aria-hidden="true">
        {/* Kształt jak układ D-341: ścieżka i tytuł, ciemny baner, „Działania” 7/12 | „Doświadczenie” i „Odznaki” 5/12. */}
        <div className="mb-6 h-14 w-56 rounded-lg bg-border motion-safe:animate-pulse" />
        <div className="mb-6 h-[200px] rounded-card bg-[#0F1219] motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className="h-[520px] rounded-card bg-surface motion-safe:animate-pulse xl:col-span-7" />
          <div className="space-y-6 xl:col-span-5">
            <div className="h-[380px] rounded-card bg-surface motion-safe:animate-pulse" />
            <div className="h-[320px] rounded-card bg-surface motion-safe:animate-pulse" />
          </div>
        </div>
      </div>
    </ThemeScope>
  );
}
