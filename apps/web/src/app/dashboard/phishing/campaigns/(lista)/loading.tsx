import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import { RowListSkeleton } from '@/components/ui/RowList';
import { StatGridSkeleton } from '@/components/ui/StatCard';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';
import { CAMPAIGNS_SUBTITLE } from '../_components/campaigns-url';

// Szkielet listy kampanii na czas pobierania z API (układ D-353: nagłówek, cztery karty z liczbami, ramka listy) zamiast zamrożonej
// poprzedniej strony. Bez animacji przy prefers-reduced-motion.
export default function CampaignsLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size="full">
        <div aria-busy="true" className="[--r-card:12px]">
          <PageHeader large title="Kampanie" subtitle={CAMPAIGNS_SUBTITLE} />
          <StatGridSkeleton />
          <RowListSkeleton label="Wczytywanie kampanii…" />
        </div>
      </PageContainer>
    </AppShell>
  );
}
