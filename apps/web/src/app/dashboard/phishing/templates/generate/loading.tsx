import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';

// Szkielet strony „Szablon ze zrzutu maila” na czas sprawdzania dostępności i limitu generatora (D-297): kroki, karta wgrania i
// „Co powstanie” w tym samym układzie. Bez animacji przy prefers-reduced-motion.
export default function GenerateTemplateLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size={1280}>
        {/* Komunikat poza poddrzewem aria-busy - czytniki wstrzymują ogłoszenia z „zajętego” fragmentu. */}
        <p role="status" className="sr-only">
          Wczytywanie generatora szablonów…
        </p>
        <div aria-busy="true">
          <h1 className="mb-6 text-[25px] font-bold leading-tight tracking-[-0.02em]">Szablon ze zrzutu maila</h1>
          <div aria-hidden="true" className="space-y-5">
            <div className="h-7 w-80 max-w-full rounded-full bg-surface motion-safe:animate-pulse" />
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
              <div className="h-[30rem] rounded-card border border-border bg-surface motion-safe:animate-pulse" />
              <div className="hidden h-72 rounded-card border border-border bg-surface motion-safe:animate-pulse lg:block" />
            </div>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
