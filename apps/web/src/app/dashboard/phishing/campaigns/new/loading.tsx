import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';

// Szkielet kreatora kampanii na czas pobierania szablonów, działów i konfiguracji (D-296): kroki, formularz i podgląd w tym samym
// układzie co kreator. Bez animacji przy prefers-reduced-motion.
export default function NewCampaignLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size={1280}>
        {/* Komunikat poza poddrzewem aria-busy - czytniki wstrzymują ogłoszenia z „zajętego” fragmentu. */}
        <p role="status" className="sr-only">
          Wczytywanie kreatora kampanii…
        </p>
        <div aria-busy="true">
          <h1 className="mb-6 text-[25px] font-bold leading-tight tracking-[-0.02em]">Nowa kampania</h1>
          <div aria-hidden="true" className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[200px_minmax(0,1fr)_minmax(0,380px)]">
            <div className="hidden space-y-4 lg:block">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="h-11 rounded-btn bg-surface motion-safe:animate-pulse" />
              ))}
            </div>
            <div className="h-[32rem] rounded-card border border-border bg-surface motion-safe:animate-pulse" />
            <div className="hidden h-[32rem] rounded-card border border-border bg-surface motion-safe:animate-pulse xl:block" />
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
