'use client';

import Link from 'next/link';
import Button from '@/components/ui/Button';

// Nieoczekiwany błąd na stronach kursów (B-190): zamiast domyślnej strony Next.js komunikat w stylu aplikacji z ponowieniem i drogą
// powrotu. Bez szczegółów błędu na ekranie (mogą zawierać dane techniczne) - tylko w konsoli przeglądarki przez Next.
export default function CoursesError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-paper p-4">
      <div role="alert" className="w-full max-w-sm rounded-card border border-border bg-surface p-8 shadow-card">
        <h1 className="mb-2 text-[24px] font-extrabold leading-tight tracking-[-0.02em]">Coś poszło nie tak</h1>
        <p className="mb-6 text-muted">Nie udało się wyświetlić tej strony. Spróbuj ponownie za chwilę.</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={reset}>Spróbuj ponownie</Button>
          <Link href="/courses" className="font-semibold text-accent-ink hover:underline">
            Wróć do szkoleń
          </Link>
        </div>
      </div>
    </main>
  );
}
