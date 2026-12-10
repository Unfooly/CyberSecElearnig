import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import { ListSkeleton } from '@/components/ui/ListControls';
import PageContainer from '@/components/ui/PageContainer';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';

// Szkielet listy kampanii na czas pobierania z API (D-293): ten sam szkielet panelu, kafelki i wiersze tabeli zamiast zamrożonej
// poprzedniej strony. Bez animacji przy prefers-reduced-motion.
export default function CampaignsLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size={1280}>
        <div aria-busy="true">
          <h1 className="mb-6 text-[25px] font-bold leading-tight tracking-[-0.02em]">Kampanie phishingowe</h1>
          <div aria-hidden="true" className="grid gap-3 lg:grid-cols-[3fr_1.7fr] lg:gap-4">
            <div className="grid grid-cols-3 gap-3 lg:gap-4">
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-[84px] rounded-[18px] border border-border bg-surface motion-safe:animate-pulse" />
              ))}
            </div>
            <div className="h-[84px] rounded-[18px] border border-border bg-surface motion-safe:animate-pulse" />
          </div>
          <div className="mt-5 overflow-hidden rounded-[22px] border border-border bg-surface">
            <ListSkeleton label="Wczytywanie kampanii…" />
          </div>
        </div>
      </PageContainer>
    </AppShell>
  );
}
