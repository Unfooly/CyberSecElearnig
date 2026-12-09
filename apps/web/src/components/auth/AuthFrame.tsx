import type { ReactNode } from 'react';
import Logo from '@/components/Logo';

// Wspólna rama stron bez logowania (makieta 10, D-265): ciemny motyw, poświata u góry strony (.page-glow), logo nad kartą, karta
// wyróżniona (shadow-glow-card) i opcjonalna stopka pod kartą. Same style - logika formularzy zostaje w stronach.

/** Pole formularza: 48 px wysokości (cel dotyku), tło strony w karcie, obrys akcentu przy fokusie. */
export const AUTH_INPUT =
  'h-12 w-full rounded-btn border border-border-strong bg-paper px-4 text-[15px] font-medium text-ink placeholder:text-muted-2 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40 aria-[invalid=true]:border-danger';

/** Etykieta nad polem: 13 px, kolor wyciszony (makieta 10). */
export const AUTH_LABEL = 'mb-1.5 block text-[13px] font-medium text-muted';

export default function AuthFrame({
  children,
  footer,
  wide = false,
}: {
  children: ReactNode;
  /** Tekst pod kartą (np. „Nie masz konta? …”). */
  footer?: ReactNode;
  /** Szersza karta dla dłuższych formularzy (rejestracja). */
  wide?: boolean;
}) {
  return (
    <div data-theme="dark" className="page-glow min-h-dvh bg-paper text-ink">
      <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
        <div className="mb-8">
          <Logo variant="theme" height={36} />
        </div>
        <div
          className={`w-full ${wide ? 'max-w-[560px]' : 'max-w-[440px]'} rounded-card border border-border bg-surface p-6 shadow-glow-card sm:p-8`}
          data-testid="auth-card"
        >
          {children}
        </div>
        {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
      </main>
    </div>
  );
}
