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
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-12 pt-6 sm:px-6 sm:pt-9 lg:px-10" aria-busy="true" aria-hidden="true">
        <div className="mb-6 h-8 w-56 rounded-lg bg-border motion-safe:animate-pulse" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
            <div key={index} className="aspect-square rounded-card bg-surface motion-safe:animate-pulse" />
          ))}
        </div>
      </div>
    </ThemeScope>
  );
}
