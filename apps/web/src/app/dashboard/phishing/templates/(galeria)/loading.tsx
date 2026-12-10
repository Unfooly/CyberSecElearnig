import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';

// Szkielet galerii szablonów na czas pobierania z API (D-295): filtry i karty zamiast zamrożonej poprzedniej strony. Grupa tras
// `(galeria)` - szkielet nie obejmuje strony szablonu ani generatora. Bez animacji przy prefers-reduced-motion.
export default function TemplatesLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size={1280}>
        {/* Komunikat poza poddrzewem aria-busy - czytniki wstrzymują ogłoszenia z „zajętego” fragmentu. */}
        <p role="status" className="sr-only">
          Wczytywanie szablonów…
        </p>
        <div aria-busy="true">
          <h1 className="mb-6 text-[25px] font-bold leading-tight tracking-[-0.02em]">Szablony symulacji</h1>
          <div aria-hidden="true">
            <div className="mb-4 flex gap-2">
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-9 w-28 rounded-full border border-border bg-surface motion-safe:animate-pulse" />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-4">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
                <div key={index} className="h-[20.5rem] rounded-card border border-border bg-surface motion-safe:animate-pulse" />
              ))}
            </div>
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
