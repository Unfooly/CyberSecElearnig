'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AuthFrame, { AUTH_INPUT, AUTH_LABEL } from '@/components/auth/AuthFrame';
import Button from '@/components/ui/Button';
import { EMAIL_REGEX } from '@/lib/email';
import { resolveHomePath } from '@/lib/home-path';
import { ssoLoginMessage } from '@/lib/sso-outcome';

/** Okienko łączenia dodatku „Zgłoś phishing” w Outlooku (apps/web/public/outlook/connect.html). */
const OUTLOOK_CONNECT_PATH = '/outlook/connect.html';


/** Znak Microsoftu (cztery kwadraty) zgodnie z wytycznymi przycisku „Sign in with Microsoft”. */
function MicrosoftLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 21 21" className="h-4 w-4 shrink-0">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}

interface FieldErrors {
  email?: string;
  password?: string;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const showResetSuccess = searchParams.get('reset') === 'success';
  const returnToOutlook = searchParams.get('po') === 'outlook';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  // Wynik ponownej wysyłki z rodzajem - błąd na czerwono, nie w zielonej ramce sukcesu (B-190).
  const [resendMessage, setResendMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isResending, setIsResending] = useState(false);
  // Wynik powrotu od Microsoftu - stały kod z adresu zamieniany na nasz komunikat (lib/sso-outcome.ts).
  const ssoMessage = ssoLoginMessage(searchParams.get('sso'));
  const [isStartingMicrosoft, setIsStartingMicrosoft] = useState(false);

  // „Zaloguj kontem Microsoft” (D-322): BFF ustawia ciasteczko przepływu i zwraca adres Microsoftu, na który przechodzimy.
  async function handleMicrosoft() {
    setFormError(null);
    setNeedsVerification(false);
    setIsStartingMicrosoft(true);
    try {
      const response = await fetch('/api/auth/microsoft/start', { method: 'POST' });
      const data = await response.json().catch(() => null);
      if (!response.ok || typeof data?.authorizationUrl !== 'string') {
        setFormError(data?.message ?? 'Logowanie kontem Microsoft jest chwilowo niedostępne.');
        setIsStartingMicrosoft(false);
        return;
      }
      // Przycisk zostaje wyłączony do czasu przejścia na stronę Microsoftu.
      window.location.assign(data.authorizationUrl);
    } catch {
      setFormError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
      setIsStartingMicrosoft(false);
    }
  }

  async function handleResend() {
    setResendMessage(null);
    setIsResending(true);
    try {
      const response = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await response.json().catch(() => null);
      setResendMessage(
        response.ok
          ? { ok: true, text: data?.message ?? 'Wysłaliśmy nowy link weryfikacyjny.' }
          : { ok: false, text: data?.message ?? 'Nie udało się wysłać linku. Spróbuj ponownie później.' },
      );
    } catch {
      setResendMessage({ ok: false, text: 'Nie udało się połączyć z serwerem. Spróbuj ponownie później.' });
    } finally {
      setIsResending(false);
    }
  }

  function validate(): boolean {
    const errors: FieldErrors = {};
    if (!email.trim()) {
      errors.email = 'Podaj adres e-mail.';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      errors.email = 'Podaj poprawny adres e-mail.';
    }
    if (!password.trim()) {
      errors.password = 'Podaj hasło.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setNeedsVerification(false);
    setResendMessage(null);

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        // Ten sam generyczny komunikat niezależnie od tego, czy e-mail
        // istnieje - apps/api już go nie ujawnia (auth.service.ts), więc
        // front tylko przekazuje treść dalej, nie interpretuje jej.
        setFormError(data?.message ?? 'Logowanie nie powiodło się.');
        setNeedsVerification(data?.code === 'EMAIL_NOT_VERIFIED');
        return;
      }

      const result = await response.json().catch(() => null);
      // Logowanie z okienka dodatku Outlook (D-285): powrót do okienka łączenia. Stała ścieżka, nie adres z parametru (bez open redirect);
      // pełna nawigacja, bo to plik statyczny poza routerem Next.js.
      if (returnToOutlook) {
        window.location.assign(OUTLOOK_CONNECT_PATH);
        return;
      }
      // Strona startowa zależy od roli (patrz lib/home-path.ts); z odpowiedzi
      // BFF przyjmujemy wyłącznie wartość z allowlisty (ochrona przed open redirect).
      const target = resolveHomePath(result?.redirectTo);
      router.push(target);
      router.refresh();
    } catch {
      setFormError('Nie udało się połączyć z serwerem. Spróbuj ponownie później.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <h1 className="mb-6 text-[28px] font-extrabold leading-tight tracking-[-0.02em]">Zaloguj się</h1>

      {showResetSuccess && (
        <p role="status" className="mb-4 rounded-btn bg-success-soft px-3 py-2 text-sm font-semibold text-success">
          Hasło zapisane. Zaloguj się.
        </p>
      )}

      {ssoMessage && !formError && (
        <p role="alert" className="mb-4 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          {ssoMessage}
        </p>
      )}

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
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? 'email-error' : undefined}
          />
          {fieldErrors.email && (
            <p id="email-error" className="mt-1 text-sm font-semibold text-danger">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="password" className={AUTH_LABEL}>
            Hasło
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={AUTH_INPUT}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? 'password-error' : undefined}
          />
          {fieldErrors.password && (
            <p id="password-error" className="mt-1 text-sm font-semibold text-danger">
              {fieldErrors.password}
            </p>
          )}
          {/* Pod polem hasła, nie przy etykiecie jak w makiecie 10 (D-265): w DOM po polu, więc Tab z e-maila trafia w hasło. */}
          <p className="mt-2 text-right">
            <Link href="/forgot-password" className="text-[13px] font-semibold text-accent-ink hover:underline">
              Nie pamiętasz hasła?
            </Link>
          </p>
        </div>

        {formError && (
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
            {formError}
          </p>
        )}

        {needsVerification && (
          <div className="text-muted">
            <button
              type="button"
              onClick={handleResend}
              disabled={isResending}
              className="font-semibold text-accent-ink underline disabled:opacity-50"
            >
              {isResending ? 'Wysyłanie…' : 'Wyślij link weryfikacyjny ponownie'}
            </button>
            {resendMessage && (
              <p
                role={resendMessage.ok ? 'status' : 'alert'}
                className={`mt-2 rounded-btn px-3 py-2 font-semibold ${resendMessage.ok ? 'bg-success-soft text-success-ink' : 'bg-danger-soft text-danger'}`}
              >
                {resendMessage.text}
              </p>
            )}
          </div>
        )}

        <Button type="submit" size="lg" disabled={isSubmitting} className="w-full">
          {isSubmitting ? 'Logowanie…' : 'Zaloguj się'}
        </Button>
      </form>

      <div className="my-5 flex items-center gap-3 text-[13px] text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        albo
        <span className="h-px flex-1 bg-border" />
      </div>
      <Button type="button" variant="secondary" size="lg" disabled={isStartingMicrosoft} onClick={() => void handleMicrosoft()} className="w-full">
        <MicrosoftLogo />
        {isStartingMicrosoft ? 'Przekierowanie…' : 'Zaloguj kontem Microsoft'}
      </Button>
    </>
  );
}

export default function LoginPage() {
  return (
    <AuthFrame
      footer={
        <>
          Nie masz konta?{' '}
          <Link href="/register" className="font-semibold text-ink underline underline-offset-2">
            Załóż organizację
          </Link>
        </>
      }
    >
      <Suspense fallback={<p className="text-muted">Ładowanie…</p>}>
        <LoginForm />
      </Suspense>
    </AuthFrame>
  );
}
