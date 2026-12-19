// Własne logo organizacji (B-242, D-358) - stałe i adres obrazu wspólne dla stron serwerowych, komponentów klienckich i tras BFF
// (bez importów serwerowych).

/** Ten sam limit co w apps/api - za duży plik odrzucamy, zanim pójdzie dalej. */
export const MAX_LOGO_UPLOAD_BYTES = 2 * 1024 * 1024;

/** Typy przyjmowane przez API (rozpoznaje je po treści pliku; SVG nigdy). */
export const LOGO_ACCEPT = 'image/png,image/jpeg,image/webp';

/** Adres obrazu logo z naszego originu (CSP `img-src 'self'`); skrót treści w adresie unieważnia cache po zmianie. */
export const organizationLogoSrc = (hash: string) => `/api/organization/logo?v=${encodeURIComponent(hash)}`;

/** Inicjały organizacji z nazwy wyświetlanej (do dwóch liter: pierwsze litery dwóch pierwszych słów) - zastępują logo, gdy go nie ma. */
export function organizationInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? `${[...words[0]][0]}${[...words[1]][0]}` : [...(words[0] ?? '')].slice(0, 2).join('');
  return letters.toLocaleUpperCase('pl');
}
