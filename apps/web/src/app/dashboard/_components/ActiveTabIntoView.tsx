'use client';

import { useEffect } from 'react';

// Po zmianie zakładki (B-215): (1) na telefonie aktywna pigułka wjeżdża w widok przewijanego paska - inaczej „Dowody dla audytora” zostają
// za prawą krawędzią; (2) linki mają scroll={false} (bez skoku na górę strony), więc gdy pasek zakładek jest nad ekranem, przewijamy do
// niego - nowa zakładka nie zaczyna się w połowie poprzedniej pozycji przewinięcia.
export default function ActiveTabIntoView({ navId, active }: { navId: string; active: string }) {
  useEffect(() => {
    const nav = document.getElementById(navId);
    if (!nav) return;
    const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (current && nav.scrollWidth > nav.clientWidth) {
      // Przewijamy tylko pasek (poziomo), nie stronę.
      const left = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
      nav.scrollTo({ left: Math.max(0, left) });
    }
    // Adres z kotwicą (np. #status-pracownikow): przewija FocusOnHash - nie cofamy strony do zakładek.
    if (!window.location.hash && nav.getBoundingClientRect().top < 0) nav.scrollIntoView({ block: 'start' });
  }, [navId, active]);
  return null;
}
