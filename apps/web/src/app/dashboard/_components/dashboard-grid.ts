// Siatka rzędów kart dashboardu (D-342) - wspólna dla dashboardu i jego podglądu na stronie głównej (D-258 pkt 6: podgląd zmienia się
// razem z dashboardem). Nie nazywaj pliku `layout.ts` - Next traktuje go jak układ trasy.
// 12 kolumn, karty w rzędzie równej wysokości; komórka to siatka, więc karta rozciąga się na jej wysokość. Rząd 7/5 od xl.
export const ROW = 'grid items-stretch gap-6 xl:grid-cols-12';
export const SPAN_7 = 'grid min-w-0 xl:col-span-7';
export const SPAN_5 = 'grid min-w-0 xl:col-span-5';

// Dolny rząd przeglądu 6/3/3 dopiero od 2xl: przy xl i menu bocznym 228 px kolumna 3/12 ma ~230 px (za wąsko na grupy ryzyka
// z przyciskami); między md a 2xl działy na całą szerokość, grupy i liga obok siebie.
export const BOTTOM_ROW = 'grid items-stretch gap-6 md:grid-cols-2 2xl:grid-cols-12';
export const SPAN_6_WIDE = 'grid min-w-0 md:col-span-2 2xl:col-span-6';
export const SPAN_3 = 'grid min-w-0 2xl:col-span-3';
