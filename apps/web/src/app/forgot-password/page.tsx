'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import AuthFrame, { AUTH_INPUT, AUTH_LABEL } from '@/components/auth/AuthFrame';
import Button from '@/components/ui/Button';
import { EMAIL_REGEX } from '@/lib/email';


// Zawsze ten sam komunikat po wysłaniu formularza, niezależnie od treści
// odpowiedzi backendu - front NIE interpretuje data.message dla sukcesu,
// żeby wzorzec anty-enumeracyjny (auth.service.ts) obowiązywał też wtedy,
// gdyby backendowy tekst kiedyś się zmienił bez zmiany na froncie.
const SUCCESS_MESSAGE =
  'Jeśli podany adres e-mail istnieje w systemie, wysłaliśmy na niego link do zresetowania hasła.';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setEmailError('Podaj adres e-mail.');
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setEmailError('Podaj poprawny adres e-mail.');
      return;
    }
    setEmailError(null);

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail }),
      });

      if (!response.ok) {
        // Błędy infrastrukturalne (rate limit, brak połączenia) NIE są
        // enumeracją - dotyczą każdego żądania niezależnie od tego, czy
        // e-mail istnieje, więc bezpiecznie pokazujemy realną treść.
        const data = await response.json().catch(() => null);
        setFormError(data?.message ?? 'Nie udało się wysłać żądania. Spróbuj ponownie później.');
        return;
      }

      setSuccessMessage(SUCCESS_MESSAGE);
    } catch {
      setFormError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthFrame
      footer={
        <Link href="/login" className="font-semibold text-ink hover:underline">
          Wróć do logowania
        </Link>
      }
    >
        <h1 className="mb-2 text-[28px] font-extrabold leading-tight tracking-[-0.02em]">Nie pamiętasz hasła?</h1>
        <p className="mb-6 text-muted">
          Podaj adres e-mail, na który wyślemy link do zresetowania hasła.
        </p>

        {successMessage ? (
          <p role="status" className="rounded-btn bg-success-soft px-3 py-2 text-sm font-semibold text-success">
            {successMessage}
          </p>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label htmlFor="email" className={AUTH_LABEL}>
                E-mail
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={AUTH_INPUT}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? 'email-error' : undefined}
              />
              {emailError && (
                <p id="email-error" className="mt-1 text-sm font-semibold text-danger">
                  {emailError}
                </p>
              )}
            </div>

            {formError && (
              <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
                {formError}
              </p>
            )}

            <Button type="submit" size="lg" disabled={isSubmitting} className="w-full">
              {isSubmitting ? 'Wysyłanie…' : 'Wyślij link do resetu'}
            </Button>
          </form>
        )}
    </AuthFrame>
  );
}
