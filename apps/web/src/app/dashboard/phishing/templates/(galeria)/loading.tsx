import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { PAGE_TITLE } from '@/components/ui/PageHeader';
import { RowListSkeleton } from '@/components/ui/RowList';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';

// Szkielet listy szablonów na czas pobierania z API (układ D-311: tytuł, miejsce na filtr i przyciski, szukanie, karty-wiersze) zamiast
// zamrożonej poprzedniej strony. Grupa tras `(galeria)` - szkielet nie obejmuje strony szablonu ani generatora. Bez animacji przy
// prefers-reduced-motion.
export default function TemplatesLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size={1280}>
        <div aria-busy="true">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className={PAGE_TITLE}>Szablony symulacji</h1>
            <div aria-hidden="true" className="h-11 w-full rounded-[10px] bg-surface motion-safe:animate-pulse sm:w-[560px]" />
          </div>
          <div aria-hidden="true" className="mb-4 h-11 w-full rounded-btn bg-surface motion-safe:animate-pulse sm:w-80" />
          <RowListSkeleton label="Wczytywanie szablonów…" />
        </div>
      </PageContainer>
    </AppShell>
  );
}
