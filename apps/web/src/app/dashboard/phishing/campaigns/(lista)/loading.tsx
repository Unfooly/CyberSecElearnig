import { cookies } from 'next/headers';
import AppShell from '@/components/shell/AppShell';
import PageContainer from '@/components/ui/PageContainer';
import { PAGE_TITLE } from '@/components/ui/PageHeader';
import { RowListSkeleton } from '@/components/ui/RowList';
import { ACCESS_TOKEN_COOKIE } from '@/lib/config';
import { decodeJwtPayload } from '@/lib/jwt';

// Szkielet listy kampanii na czas pobierania z API (układ D-302: tytuł, miejsce na przełącznik statusu i przyciski, karty-wiersze)
// zamiast zamrożonej poprzedniej strony. Bez animacji przy prefers-reduced-motion.
export default function CampaignsLoading() {
  const token = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  const userEmail = token ? (decodeJwtPayload(token)?.email ?? null) : null;
  return (
    <AppShell userEmail={userEmail}>
      <PageContainer size={1280}>
        <div aria-busy="true">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className={PAGE_TITLE}>Kampanie</h1>
            <div aria-hidden="true" className="h-11 w-full rounded-[10px] bg-surface motion-safe:animate-pulse sm:w-[560px]" />
          </div>
          <RowListSkeleton label="Wczytywanie kampanii…" />
        </div>
      </PageContainer>
    </AppShell>
  );
}
