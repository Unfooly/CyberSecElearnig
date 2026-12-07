'use client';

import { useEffect } from 'react';

// Po wejściu na stronę z `#<id>` w adresie (np. „Zobacz zaległe” z Przeglądu do zakładki Działy i ludzie) przenosi fokus na element `id`
// (musi mieć tabIndex=-1). Nawigacja klienta w Next przewija do kotwicy, ale fokusu nie przenosi - bez tego czytnik i Tab zostają na górze.
export default function FocusOnHash({ id }: { id: string }) {
  useEffect(() => {
    if (window.location.hash !== `#${id}`) return;
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }, [id]);
  return null;
}
