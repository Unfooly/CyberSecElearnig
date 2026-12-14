'use client';

import { contentAssetUrl, withStaticFragment } from '@/lib/content-assets';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';

// Miniatura kursu 16:9 na karcie katalogu i "moich kursów" (D-084): zasób modułu z magazynu treści (CONTENT_BASE_URL), SVG tylko przez
// <img> (D-051). Przy prefers-reduced-motion z #static - zatrzymuje animacje CSS w SVG, jak obrazy scen. Brak albo niepoprawna ścieżka =
// nic (karta pokazuje wtedy dotychczasową ikonę kategorii - wołający sprawdza to tym samym contentAssetUrl).
// alt="": tytuł kursu stoi tuż obok (nagłówek karty) - czytnik nie powtarza go dwa razy (B-190); `title` zostaje jako data-title.
// `loading="eager"` dla grafiki na pierwszym ekranie (karta „Następna sprawa”, D-222), na listach leniwie.
export default function CourseThumbnail({
  contentBase,
  thumbnail,
  title,
  loading = 'lazy',
  className = 'block aspect-video w-full rounded-card border border-border bg-paper object-cover',
}: {
  contentBase: string;
  thumbnail: string | null | undefined;
  title: string;
  loading?: 'lazy' | 'eager';
  /** Klasy obrazka; domyślnie kafelek 16:9 z ramką (katalog). Okładki na całą kartę (D-339) podają własne. */
  className?: string;
}) {
  const src = withStaticFragment(contentAssetUrl(contentBase, thumbnail, 'image'), usePrefersReducedMotion());
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- zasób z CONTENT_BASE_URL (CSP img-src), SVG wyłącznie przez <img> (D-051)
    <img src={src} alt="" data-title={title || undefined} referrerPolicy="no-referrer" loading={loading} className={className} />
  );
}
