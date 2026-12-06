'use client';

import { Suspense, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AuthFrame from '@/components/auth/AuthFrame';
import Button from '@/components/ui/Button';

type State =
  | { kind: 'ready' }
  | { kind: 'loading' }
  | { kind: 'success'; message: string }
  | { kind: 'error'; message: string };

// Potwierdzenie rejestracji firmy na adres, który wcześniej ktoś zaprosił do innej organizacji: kliknięcie przejmuje adres (KASUJE
// cudze zaproszenie) i tworzy administratora, a hasło ustawia się linkiem z kolejnego maila.
// To akcja niszcząca, więc NIE wykonuje się sama po wejściu na stronę (skaner poczty albo podgląd linku wykonujący JS nie może jej
// uruchomić) - wymaga świadomego kliknięcia "Potwierdzam". (verify-email zostaje automatyczne: niczego nie niszczy.)
function ClaimRegistration() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const [state, setState] = useState<State>({ kind: 'ready' });
  // Link jest jednorazowy - podwójne kliknięcie nie może wysłać dwóch żądań.
  const startedRef = useRef(false);

  function confirm() {
    if (!token || startedRef.current) {
      return;
    }
    startedRef.current = true;
    setState({ kind: 'loading' });

    fetch('/api/auth/claim-registration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (response.ok) {
          setState({ kind: 'success', message: data?.message ?? 'Adres potwierdzony.' });
        } else {
          setState({ kind: 'error', message: data?.message ?? 'Nie udało się potwierdzić rejestracji.' });
        }
      })
      .catch(() => setState({ kind: 'error', message: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' }));
  }

  if (!token) {
    return (
      <>
        <h1 className="mb-2 text-[28px] font-extrabold leading-tight tracking-[-0.02em]">Nieprawidłowy link</h1>
        <p className="mb-6 text-muted">Ten link jest niekompletny.</p>
        <Link href="/login" className="font-semibold text-accent-ink hover:underline">
          Przejdź do logowania
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="mb-2 text-[28px] font-extrabold leading-tight tracking-[-0.02em]">Potwierdzenie rejestracji</h1>
      {state.kind === 'ready' && (
        <>
          <p className="mb-4 text-muted">
            Potwierdź, że to Ty rejestrujesz organizację na ten adres e-mail. <strong>Kliknięcie unieważni zaproszenie do innej firmy, jeśli takie masz.</strong> Jeśli to nie Ty, po prostu zamknij tę stronę.
          </p>
          <Button type="button" size="lg" onClick={confirm} className="mb-2 w-full">
            Potwierdzam
          </Button>
        </>
      )}
      {state.kind === 'loading' && <p className="text-muted">Potwierdzanie…</p>}
      {state.kind === 'success' && (
        <p role="status" className="mb-6 rounded-btn bg-success-soft px-3 py-2 text-sm font-semibold text-success">
          {state.message}
        </p>
      )}
      {state.kind === 'error' && (
        <p role="alert" className="mb-6 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          {state.message}
        </p>
      )}
      {/* Link tylko po błędzie (B-190): przed potwierdzeniem kusił obok „Potwierdzam”, a po sukcesie hasła jeszcze nie ma - ustawia się
          je linkiem z maila (komunikat API to mówi), więc „Przejdź do logowania” prowadziło donikąd. */}
      {state.kind === 'error' && (
        <Link href="/register" className="font-semibold text-accent-ink hover:underline">
          Zarejestruj firmę ponownie
        </Link>
      )}
    </>
  );
}

export default function ClaimRegistrationPage() {
  return (
    <AuthFrame>
      <Suspense fallback={<p className="text-muted">Ładowanie…</p>}>
        <ClaimRegistration />
      </Suspense>
    </AuthFrame>
  );
}
