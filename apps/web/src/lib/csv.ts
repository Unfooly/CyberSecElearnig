// CSV składany w przeglądarce (np. zaznaczone kampanie, D-353) - te same zasady co `apps/api/src/phishing/results/results-csv.ts`: pola
// z przecinkiem, średnikiem, cudzysłowem albo nową linią w cudzysłowie, ochrona przed wstrzyknięciem formuł, BOM dla Excela.
const BOM = String.fromCharCode(0xfeff);
const FORMULA_START = /^\s*[=+\-@|]|^[\t\r]/;

type CsvValue = string | number | null | undefined;

export function escapeCsvField(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Nazwy wpisują użytkownicy - komórka „=…” nie może wykonać się w arkuszu jako formuła.
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  return `${BOM}${[header, ...rows].map((line) => line.map(escapeCsvField).join(',')).join('\r\n')}\r\n`;
}

/** Zapis pliku CSV z przeglądarki (bez zapytania do serwera). */
export function downloadCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Zwolnienie po kliknięciu - część przeglądarek zaczyna pobieranie dopiero po zakończeniu bieżącego zadania.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
