'use client';

// Link „Przejdź do treści”: pierwszy przystanek Tab, omija menu; fokus na <main> strony (każda strona w szkielecie ma jeden <main>).
export default function SkipLink() {
  return (
    <a
      href="#main"
      onClick={(event) => {
        const main = document.querySelector('main');
        if (!main) return;
        event.preventDefault();
        if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
        main.focus();
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-btn focus:bg-accent-solid focus:px-4 focus:py-2.5 focus:font-bold focus:text-white"
    >
      Przejdź do treści
    </a>
  );
}
