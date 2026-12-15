import ThemeScope from '@/components/theme/ThemeScope';

// Szkielet strony głównej pracownika na czas pobierania danych z API (B-190): bez niego przejście na /courses zostawiało zamrożoną
// poprzednią stronę bez żadnej informacji. Kształt jak EmployeeHome (D-340: powitanie z awatarem, hero i karty modułów 9/12 | profil i ciekawostki 3/12), bez animacji przy
// prefers-reduced-motion. Bez menu - to renderuje strona (dane sesji), szkielet zajmuje tylko obszar treści (odsunięty jak w AppShell).
export default function CoursesLoading() {
  return (
    // Motyw panelu wg preferencji (D-298) - bez błysku innego tła przy wejściu na /courses.
    <ThemeScope className="min-h-dvh bg-paper lg:pl-[228px]">
      <p className="sr-only" role="status">
        Ładowanie…
      </p>
      <div className="w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-8" aria-busy="true" aria-hidden="true">
        {/* Kształt jak układ D-340: powitanie, lewa kolumna 9/12 (hero, siatka kart), prawa 3/12 (profil, ciekawostki). */}
        <div className="mb-6 h-12 w-72 rounded-lg bg-border motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
          <div className="space-y-6 xl:col-span-9">
            <div className="h-[250px] rounded-card bg-surface motion-safe:animate-pulse" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="h-[248px] rounded-card bg-surface motion-safe:animate-pulse" />
              ))}
            </div>
          </div>
          <div className="space-y-5 xl:col-span-3">
            <div className="h-[420px] rounded-card bg-surface motion-safe:animate-pulse" />
            <div className="h-[180px] rounded-card bg-surface motion-safe:animate-pulse" />
          </div>
        </div>
      </div>
    </ThemeScope>
  );
}
