import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { RowListSkeleton } from '@/components/ui/RowList';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import { CAMPAIGNS_BREADCRUMBS, CAMPAIGNS_SUBTITLE } from '../_components/campaigns-url';

// Szkielet listy kampanii na czas pobierania z API (układ D-333: nagłówek ze ścieżką, cztery karty, ramka listy) zamiast zamrożonej
// poprzedniej strony. Bez animacji przy prefers-reduced-motion.
export default function CampaignsLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        <div aria-busy="true">
          <PageHeader title="Kampanie" breadcrumbs={CAMPAIGNS_BREADCRUMBS} subtitle={CAMPAIGNS_SUBTITLE} />
          <div aria-hidden="true" className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-[112px] rounded-card border border-border bg-surface motion-safe:animate-pulse sm:h-[124px]" />
            ))}
          </div>
          <RowListSkeleton label="Wczytywanie kampanii…" />
        </div>
      </PageContainer>
    </AppShell>
  );
}
