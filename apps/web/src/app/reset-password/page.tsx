'use client';

import { Suspense, useRef, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AuthFrame, { AUTH_INPUT, AUTH_LABEL } from '@/components/auth/AuthFrame';
import Button from '@/components/ui/Button';

const MIN_PASSWORD_LENGTH = 8;

interface FieldErrors {
  newPassword?: string;
  confirmPassword?: string;
}

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [linkUnusable, setLinkUnusable] = useState(false);
  const newPasswordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);

  function validate(): boolean {
    const errors: FieldErrors = {};
    if (!newPassword) {
      errors.newPassword = 'Podaj nowe hasło.';
    } else if (newPassword.length < MIN_PASSWORD_LENGTH) {
      errors.newPassword = `Hasło musi mieć min. ${MIN_PASSWORD_LENGTH} znaków.`;
    }
    if (!confirmPassword) {
      errors.confirmPassword = 'Powtórz nowe hasło.';
    } else if (newPassword && confirmPassword !== newPassword) {
      errors.confirmPassword = 'Hasła nie są identyczne.';
    }
    setFieldErrors(errors);
    // Fokus na pierwsze błędne pole (jak w rejestracji) - czytnik od razu czyta błąd.
    if (errors.newPassword) newPasswordRef.current?.focus();
    else if (errors.confirmPassword) confirmPasswordRef.current?.focus();
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      });

      if (!response.ok) {
        // Komunikat przychodzi 1:1 z apps/api - już rozróżnia "już użyty" od
        // "nieprawidłowy/wygasł" (auth.service.ts), front go nie interpretuje.
        const data = await response.json().catch(() => null);
        setFormError(data?.message ?? 'Nie udało się zapisać hasła.');
        // 400 = link wygasł albo był użyty; przy 429/5xx link z maila nadal działa (a nowe żądanie by go unieważniło).
        setLinkUnusable(response.status === 400);
        return;
      }

      router.push('/login?reset=success');
    } catch {
      setLinkUnusable(false);
      setFormError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!token) {
    return (
      <>
        <h1 className="mb-2 text-[28px] font-extrabold leading-tight tracking-[-0.02em]">Nieprawidłowy link</h1>
        <p className="mb-6 text-muted">
          Ten link do ustawienia hasła jest niekompletny. Poproś o nowy.
        </p>
        <Link href="/forgot-password" className="font-semibold text-accent-ink hover:underline">
          Poproś o nowy link
        </Link>
      </>
    );
  }

  return (
    <>
      {/* Ten sam ekran aktywuje konto (link z maila rejestracji i zaproszenia) i resetuje hasło (B-190): teksty pasują do obu. */}
      <h1 className="mb-2 text-[28px] font-extrabold leading-tight tracking-[-0.02em]">Ustaw hasło</h1>
      <p className="mb-6 text-muted">Wpisz hasło do swojego konta Unfooly.</p>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="newPassword" className={AUTH_LABEL}>
            Nowe hasło
          </label>
          <input
            ref={newPasswordRef}
            id="newPassword"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className={AUTH_INPUT}
            aria-invalid={Boolean(fieldErrors.newPassword)}
            aria-describedby={fieldErrors.newPassword ? 'new-password-hint new-password-error' : 'new-password-hint'}
          />
          <p id="new-password-hint" className="mt-1 text-xs text-muted">
            Co najmniej {MIN_PASSWORD_LENGTH} znaków.
          </p>
          {fieldErrors.newPassword && (
            <p id="new-password-error" className="mt-1 text-sm font-semibold text-danger">
              {fieldErrors.newPassword}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="confirmPassword" className={AUTH_LABEL}>
            Powtórz nowe hasło
          </label>
          <input
            ref={confirmPasswordRef}
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className={AUTH_INPUT}
            aria-invalid={Boolean(fieldErrors.confirmPassword)}
            aria-describedby={fieldErrors.confirmPassword ? 'confirm-password-error' : undefined}
          />
          {fieldErrors.confirmPassword && (
            <p id="confirm-password-error" className="mt-1 text-sm font-semibold text-danger">
              {fieldErrors.confirmPassword}
            </p>
          )}
        </div>

        {formError && (
          <div role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
            <p>{formError}</p>
            {/* Link wygasł albo był już użyty: bez tego zostaje formularz, którego nie da się wysłać. */}
            {linkUnusable && (
              <Link href="/forgot-password" className="mt-1 inline-block underline">
                Poproś o nowy link
              </Link>
            )}
          </div>
        )}

        <Button type="submit" size="lg" disabled={isSubmitting} className="w-full">
          {isSubmitting ? 'Zapisywanie…' : 'Zapisz hasło'}
        </Button>
      </form>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthFrame>
      <Suspense fallback={<p className="text-muted">Ładowanie…</p>}>
        <ResetPasswordForm />
      </Suspense>
    </AuthFrame>
  );
}
