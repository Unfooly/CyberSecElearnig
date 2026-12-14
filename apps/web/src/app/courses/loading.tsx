import ThemeScope from '@/components/theme/ThemeScope';

// Szkielet strony głównej pracownika na czas pobierania danych z API (B-190): bez niego przejście na /courses zostawiało zamrożoną
// poprzednią stronę bez żadnej informacji. Kształt jak EmployeeHome (karta modułu + karta poziomu, lista), bez animacji przy
// prefers-reduced-motion. Bez menu - to renderuje strona (dane sesji), szkielet zajmuje tylko obszar treści (odsunięty jak w AppShell).
export default function CoursesLoading() {
  return (
    // Motyw panelu wg preferencji (D-298) - bez błysku innego tła przy wejściu na /courses.
    <ThemeScope className="min-h-dvh bg-paper lg:pl-[228px]">
      <p className="sr-only" role="status">
        Ładowanie…
      </p>
      <div className="w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-8" aria-busy="true" aria-hidden="true">
        {/* Kształt jak układ D-339: powitanie, karty 8/4, siatka okładek do 4 w rzędzie. */}
        <div className="mb-6 h-8 w-48 rounded-lg bg-border motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-[260px] rounded-2xl bg-surface motion-safe:animate-pulse lg:col-span-8" />
          <div className="h-[260px] rounded-card bg-surface motion-safe:animate-pulse lg:col-span-4" />
        </div>
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="aspect-[16/10] min-h-[200px] rounded-2xl bg-surface motion-safe:animate-pulse" />
          ))}
        </div>
      </div>
    </ThemeScope>
  );
}
