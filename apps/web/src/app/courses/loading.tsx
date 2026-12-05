// Szkielet strony głównej pracownika na czas pobierania danych z API (B-190): bez niego przejście na /courses zostawiało zamrożoną
// poprzednią stronę bez żadnej informacji. Kształt jak EmployeeHome (karta sprawy + karta gracza, lista), bez animacji przy
// prefers-reduced-motion. Bez Topbara - ten renderuje strona (dane sesji), szkielet zajmuje tylko obszar treści.
export default function CoursesLoading() {
  return (
    // Ciemny motyw jak strona (D-257) - bez błysku jasnego tła przy wejściu na /courses.
    <div data-theme="dark" className="min-h-dvh bg-paper" aria-busy="true">
      <p className="sr-only" role="status">
        Ładowanie…
      </p>
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-12 pt-6 sm:px-6 sm:pt-9 lg:px-10" aria-hidden="true">
        <div className="mb-5 h-8 w-48 rounded-lg bg-border motion-safe:animate-pulse" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="h-[300px] rounded-[20px] bg-[#23232A] motion-safe:animate-pulse" />
          <div className="h-[300px] rounded-card border border-border bg-surface motion-safe:animate-pulse" />
        </div>
        <div className="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-[300px] rounded-card border border-border bg-surface motion-safe:animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
