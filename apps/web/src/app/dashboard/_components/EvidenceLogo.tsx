'use client';

import { useEffect, useRef, useState } from 'react';
import { organizationLogoSrc } from '@/lib/organization-logo';

/**
 * Logo organizacji w pakiecie dowodów (D-358). Komponent kliencki tylko po to, żeby obraz, który się nie wczytał (chwilowa awaria,
 * limit żądań), zniknął zamiast zostawić na wydruku ikonę zepsutego obrazka - nazwa organizacji stoi obok, więc nic nie ginie.
 */
export default function EvidenceLogo({ hash }: { hash: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState(false);
  // Obraz z HTML-a serwera mógł się nie wczytać, zanim React podpiął `onError` - sprawdzamy stan po hydratacji.
  useEffect(() => {
    const image = ref.current;
    if (image && image.complete && image.naturalWidth === 0) setBroken(true);
  }, []);
  if (broken) return null;
  return (
    // Białe tło pod przezroczystym znakiem: tak samo w ciemnym panelu i na jasnym wydruku. Pusty alt - nazwa stoi obok.
    // eslint-disable-next-line @next/next/no-img-element -- obraz z własnego API (BFF), adres ze skrótem treści
    <img
      ref={ref}
      src={organizationLogoSrc(hash)}
      alt=""
      onError={() => setBroken(true)}
      className="h-12 w-auto max-w-[180px] shrink-0 rounded bg-white object-contain p-1 print:p-0"
    />
  );
}
