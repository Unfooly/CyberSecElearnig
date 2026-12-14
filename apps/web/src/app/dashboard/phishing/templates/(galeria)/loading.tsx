import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { RowListSkeleton } from '@/components/ui/RowList';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import { TEMPLATES_BREADCRUMBS, TEMPLATES_SUBTITLE } from '../_components/templates-url';

// Szkielet listy szablonów na czas pobierania z API (układ D-334: nagłówek ze ścieżką, trzy karty, ramka listy) zamiast zamrożonej
// poprzedniej strony. Grupa tras `(galeria)` - szkielet nie obejmuje strony szablonu ani generatora. Bez animacji przy
// prefers-reduced-motion.
export default function TemplatesLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        <div aria-busy="true">
          <PageHeader title="Szablony symulacji" breadcrumbs={TEMPLATES_BREADCRUMBS} subtitle={TEMPLATES_SUBTITLE} />
          <div aria-hidden="true" className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-[112px] rounded-card border border-border bg-surface motion-safe:animate-pulse sm:h-[124px]" />
            ))}
          </div>
          <RowListSkeleton label="Wczytywanie szablonów…" />
        </div>
      </PageContainer>
    </AppShell>
  );
}
