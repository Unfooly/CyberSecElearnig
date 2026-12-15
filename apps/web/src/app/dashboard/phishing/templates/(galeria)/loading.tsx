import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { RowListSkeleton } from '@/components/ui/RowList';
import { StatGridSkeleton } from '@/components/ui/StatCard';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import { TEMPLATES_BREADCRUMBS, TEMPLATES_SUBTITLE } from '../_components/templates-url';

// Szkielet listy szablonów na czas pobierania z API (układ D-334: nagłówek ze ścieżką, pasek trzech liczb, ramka listy) zamiast zamrożonej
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
          <StatGridSkeleton columns={3} />
          <RowListSkeleton label="Wczytywanie szablonów…" />
        </div>
      </PageContainer>
    </AppShell>
  );
}
