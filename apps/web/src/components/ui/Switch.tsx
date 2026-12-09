import type { InputHTMLAttributes } from 'react';

/**
 * Przełącznik w wyglądzie „fiolet” (makieta 09, D-263): natywny `<input type="checkbox" role="switch">` (klawiatura, czytniki, etykieta
 * przez `<label>`/`htmlFor` jak dotąd) z narysowanym torem i gałką. Pole jest przezroczyste na całym torze - klik w tor przełącza.
 * Włączony: tor w kolorze przycisku głównego, gałka biała po prawej. Wyłączony: tor z obrysem, gałka w kolorze `muted` po lewej -
 * stan widać też bez koloru (położenie gałki). `aria-disabled` (zapis w toku, pole zachowuje fokus) - przygaszony i kursor „w toku”.
 */
export default function Switch({ className = '', ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'>) {
  return (
    <span className={`relative inline-flex h-6 w-11 shrink-0 ${className}`}>
      <input
        type="checkbox"
        role="switch"
        className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer appearance-none rounded-full opacity-0 disabled:cursor-not-allowed aria-disabled:cursor-progress"
        {...rest}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none h-6 w-11 rounded-full border border-border-strong bg-raised transition-colors motion-reduce:transition-none peer-checked:border-accent-solid peer-checked:bg-accent-solid peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:opacity-50 peer-aria-disabled:opacity-60"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full bg-muted transition-transform peer-checked:translate-x-5 peer-checked:bg-white peer-disabled:opacity-50 motion-reduce:transition-none"
      />
    </span>
  );
}
