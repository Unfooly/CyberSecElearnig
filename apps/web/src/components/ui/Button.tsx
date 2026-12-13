import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'soft' | 'outline' | 'subtle' | 'danger' | 'dangerOutline';

// Hierarchia koloru (D-314, styl „Linear/Vercel”): pełny fiolet (`primary`) najwyżej RAZ na ekran - tylko główna akcja. Każda inna akcja
// (drugorzędna, w wierszu tabeli, „Anuluj”, „Eksport CSV”) jest neutralna: grafitowe tło z ramką 1 px.
const NEUTRAL = 'border-border bg-surface text-ink hover:bg-hover';

const VARIANTS: Record<ButtonVariant, string> = {
  // shadow-glow: poświata przycisku głównego tylko w ciemnym panelu (D-257; w jasnym motywie i na wydruku `none`).
  primary: 'border-transparent bg-accent-solid text-white shadow-glow hover:bg-accent-hover disabled:shadow-none',
  secondary: NEUTRAL,
  // Akcja tekstowa bez tła (np. „Anuluj” w oknie): neutralna, bez fioletu (D-314).
  ghost: 'border-transparent bg-transparent text-muted hover:bg-hover hover:text-ink',
  // Akcja w wierszu listy („Edytuj”, „Osoby”, „Przypisz”): do D-314 fiolet na miękkim fiolecie, teraz neutralna jak `secondary`.
  soft: NEUTRAL,
  // Wyraźna akcja neutralna na karcie, gdy główny fiolet jest gdzie indziej na ekranie (karty modułów pod kartą „Aktualnie realizujesz”,
  // D-317): mocniejsza ramka niż `secondary` (ink 20% ~ zinc-300 w jasnym motywie), żeby przycisk nie zlewał się z kartą.
  outline: 'border-ink/20 bg-surface text-ink hover:bg-hover',
  // Akcja stonowana (np. „Zobacz podsumowanie” ukończonego modułu, D-317): szare tło, tekst pomocniczy. Pod kursorem pełny tekst i ramka
  // jak `outline` - w ciemnym panelu `raised` i `hover` to ten sam kolor, więc samo tło nie dałoby widocznej zmiany.
  subtle: 'border-border bg-raised text-muted hover:border-ink/20 hover:bg-hover hover:text-ink',
  // Akcja nieodwracalna (anulowanie kampanii, usunięcie): ciemniejszy odcień czerwieni marki, biały tekst >= 4.5:1 (#B83A2F ~5.6:1).
  danger: 'border-transparent bg-danger-fill text-white hover:bg-danger-fill-hover',
  // Akcja ryzykowna, ale nie główna (np. „Wyloguj wszędzie”, strefa niebezpieczna w ustawieniach): czerwony obrys i tekst (`danger-ink`,
  // >= 4,5:1 na tle panelu i na `danger-soft`), tło panelu, czerwone wypełnienie po najechaniu (widoczne także w czerwonej strefie
  // niebezpiecznej); potwierdzenie i tak idzie w oknie z przyciskiem `danger`.
  // D-320: jaśniejsza ramka (~red-200), przycisk rozpoznaje czerwony tekst (>= 4,5:1), nie sama ramka.
  dangerOutline: 'border-danger/30 bg-surface text-danger hover:bg-danger-soft',
};

// Widoczny fokus z klawiatury (przegląd UI 2026-11-29): domyślny obrys przeglądarki bywał niewidoczny na fiolecie.
export const FOCUS_RING = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';

// `sm` na ekranie dotykowym ma 44 px wysokości (cel dotyku WCAG 2.5.5), z myszą zostaje zwarty (32 px). `md` = h-btn: 40 px w jasnym
// motywie, pigułka 44 px w ciemnym panelu (D-257). `lg` 48 px i `xl` 56 px - duże przyciski kart pracownika (D-260). Rozmiar zmieniaj
// TYLKO tym parametrem: dopisanie `h-12`/`text-base` w className nie działa (projekt nie ma tailwind-merge, a `.h-btn` i `.text-sm`
// stoją w CSS po `.h-12`/`.text-base`, więc wygrywają).
const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] [@media(pointer:coarse)]:h-11',
  md: 'h-btn px-4 text-sm',
  lg: 'h-12 px-6 text-base',
  xl: 'h-14 px-8 text-base',
};

export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md'): string {
  const sizing = SIZES[size];
  return `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-pill border font-semibold transition-colors disabled:cursor-default disabled:opacity-50 ${FOCUS_RING} ${sizing} ${VARIANTS[variant]}`;
}

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
}

export default function Button({
  variant = 'primary',
  size = 'md',
  icon,
  className = '',
  type = 'button',
  children,
  ...rest
}: CommonProps & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={`${buttonClasses(variant, size)} ${className}`} {...rest}>
      {icon}
      {children}
    </button>
  );
}

// Link wyglądający jak przycisk (nawigacja / pobranie pliku).
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  icon,
  className = '',
  href,
  children,
  ...rest
}: CommonProps & { href: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const classes = `${buttonClasses(variant, size)} ${className}`;
  // Ścieżki API / pliki nie mogą iść przez router Next.
  if (href.startsWith('/api/')) {
    return (
      <a href={href} className={classes} {...rest}>
        {icon}
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={classes} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
