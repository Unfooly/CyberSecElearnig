import type { Metadata } from 'next';
import { BadgeCheck, CircleAlert } from '@/components/icons';
import Logo from '@/components/Logo';
import { API_URL } from '@/lib/config';
import { apiFetch } from '@/lib/api-fetch';
import { formatDateLong } from '@/lib/datetime';

// Publiczna weryfikacja certyfikatu ukończenia ścieżki szkoleń (D-234, D-236): adres z wydruku `/certyfikat/<kod>`, bez logowania.
// Pokazuje wyłącznie dane wydrukowane na certyfikacie (decyzja właściciela: z pełnym imieniem i nazwiskiem) oraz to, czy certyfikat
// stracił ważność (ścieżka rozszerzona o nowy kurs). Bez indeksowania i bez cache - strona z danymi osobowymi. Kod sprawdzany po wzorcu
// przed wołaniem API; zapytanie po stronie serwera (apiFetch przekazuje adres klienta do limitu).
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Weryfikacja certyfikatu',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

const CODE = /^[A-Za-z0-9_-]{22}$/;

interface VerifiedCertificate {
  number: string;
  holderName: string;
  pathName: string;
  courses: { title: string; durationMinutes: number }[];
  totalDurationMinutes: number;
  organizationName: string;
  completedAt: string;
  /** Strefa z chwili wystawienia - ten sam dzień co na wydruku. */
  timeZone: string;
  /** Utrata ważności (ścieżka rozszerzona o nowy kurs) albo null. */
  invalidatedAt: string | null;
}

type Lookup = { kind: 'ok'; certificate: VerifiedCertificate } | { kind: 'not-found' } | { kind: 'error' };

function zonedDate(iso: string, timeZone: string): string {
  try {
    return formatDateLong(iso, timeZone);
  } catch {
    // Niepoprawna strefa w odpowiedzi - domyślna strefa helpera (Europe/Warsaw).
    return formatDateLong(iso);
  }
}

async function lookup(code: string): Promise<Lookup> {
  if (!CODE.test(code)) return { kind: 'not-found' };
  try {
    const response = await apiFetch(`${API_URL}/certificates/verify/${code}`, { cache: 'no-store' });
    if (response.status === 404) return { kind: 'not-found' };
    if (!response.ok) return { kind: 'error' };
    return { kind: 'ok', certificate: (await response.json()) as VerifiedCertificate };
  } catch {
    return { kind: 'error' };
  }
}

export default async function CertificateVerificationPage({ params }: { params: { code: string } }) {
  const result = await lookup(params.code);

  return (
    <div className="min-h-dvh bg-paper px-4 py-10">
      <main className="mx-auto max-w-[560px]">
        <div className="mb-8">
          <Logo />
        </div>
        <div className="rounded-card border border-border bg-surface p-6 shadow-card sm:p-8">
          {result.kind === 'ok' ? (
            <>
              {result.certificate.invalidatedAt ? (
                <p className="flex items-start gap-2 text-sm font-bold text-[#8A5300]">
                  <CircleAlert aria-hidden="true" className="mt-px h-5 w-5 shrink-0" />
                  Certyfikat nieaktualny od {zonedDate(result.certificate.invalidatedAt, result.certificate.timeZone)}: zakres ścieżki szkoleń
                  się zmienił.
                </p>
              ) : (
                <p className="flex items-center gap-2 text-sm font-bold text-[#17774F]">
                  <BadgeCheck aria-hidden="true" className="h-5 w-5" />
                  Certyfikat jest autentyczny i aktualny
                </p>
              )}
              <h1 className="mt-3 text-[24px] font-extrabold leading-tight tracking-[-0.02em]">{result.certificate.holderName}</h1>
              <p className="mt-1 text-muted">Ukończona ścieżka szkoleń z cyberbezpieczeństwa</p>
              <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
                <dt className="font-semibold text-muted">Ścieżka</dt>
                <dd className="font-semibold">{result.certificate.pathName}</dd>
                <dt className="font-semibold text-muted">Kursy</dt>
                <dd>
                  <ol className="list-decimal space-y-1 pl-5">
                    {result.certificate.courses.map((course, index) => (
                      <li key={index}>
                        {course.title} <span className="text-muted">({course.durationMinutes} min)</span>
                      </li>
                    ))}
                  </ol>
                </dd>
                <dt className="font-semibold text-muted">Łączny czas</dt>
                <dd>{result.certificate.totalDurationMinutes} min</dd>
                <dt className="font-semibold text-muted">Data ukończenia</dt>
                <dd>{zonedDate(result.certificate.completedAt, result.certificate.timeZone)}</dd>
                <dt className="font-semibold text-muted">Organizacja</dt>
                <dd>{result.certificate.organizationName}</dd>
                <dt className="font-semibold text-muted">Numer</dt>
                <dd className="font-mono">{result.certificate.number}</dd>
              </dl>
            </>
          ) : (
            <>
              <h1 className="flex items-center gap-2 text-[22px] font-extrabold leading-tight text-danger">
                <CircleAlert aria-hidden="true" className="h-6 w-6 shrink-0" />
                {result.kind === 'error' ? 'Nie udało się sprawdzić certyfikatu' : 'Nie znaleziono certyfikatu'}
              </h1>
              <p className="mt-2 text-sm text-muted">
                {result.kind === 'error'
                  ? 'Spróbuj ponownie za chwilę.'
                  : 'Ten adres nie odpowiada żadnemu certyfikatowi. Sprawdź, czy został przepisany dokładnie. Certyfikat mógł też zostać usunięty razem z kontem pracownika lub organizacji.'}
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
