import ThemeScope from '@/components/theme/ThemeScope';

// Szkielet strony głównej pracownika na czas pobierania danych z API (B-190): bez niego przejście na /courses zostawiało zamrożoną
// poprzednią stronę bez żadnej informacji. Kształt jak EmployeeHome (D-348: powitanie, hero i kafelki modułów | profil i ciekawostki), bez animacji przy
// prefers-reduced-motion. Bez menu - to renderuje strona (dane sesji), szkielet zajmuje tylko obszar treści (odsunięty jak w AppShell).
export default function CoursesLoading() {
  return (
    // Motyw panelu wg preferencji (D-298) - bez błysku innego tła przy wejściu na /courses.
    <ThemeScope className="min-h-dvh bg-paper lg:pl-[228px]">
      <p className="sr-only" role="status">
        Ładowanie…
      </p>
      <div className="w-full px-4 pb-12 pt-6 sm:px-6 lg:px-8" aria-busy="true" aria-hidden="true">
        <div className="mb-5 h-[60px] w-72 rounded-lg bg-border motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 items-start gap-6 [--r-card:12px] xl:grid-cols-[minmax(0,1fr)_312px]">
          <div className="space-y-6">
            <div className="h-[280px] rounded-2xl bg-surface motion-safe:animate-pulse" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 min-[1680px]:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <div key={index} className="h-[210px] rounded-card bg-surface motion-safe:animate-pulse" />
              ))}
            </div>
          </div>
          <div className="space-y-5">
            <div className="h-[420px] rounded-card bg-surface motion-safe:animate-pulse" />
            <div className="h-[180px] rounded-card bg-surface motion-safe:animate-pulse" />
          </div>
        </div>
      </div>
    </ThemeScope>
  );
}
