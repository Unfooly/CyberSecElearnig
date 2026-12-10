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
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-12 pt-6 sm:px-6 sm:pt-9 lg:px-10" aria-busy="true" aria-hidden="true">
        <div className="mb-5 h-8 w-48 rounded-lg bg-border motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="h-[300px] rounded-card bg-surface motion-safe:animate-pulse" />
          <div className="h-[300px] rounded-card bg-surface motion-safe:animate-pulse" />
        </div>
        <div className="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-[300px] rounded-card bg-surface motion-safe:animate-pulse" />
          ))}
        </div>
      </div>
    </ThemeScope>
  );
}
