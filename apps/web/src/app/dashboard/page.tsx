import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_TOKEN_COOKIE, API_URL } from '@/lib/config';
import { fetchJson } from '@/lib/fetch-json';
import { formatDateLong } from '@/lib/datetime';
import { decodeJwtPayload } from '@/lib/jwt';
import AppShell from '@/components/shell/AppShell';
import PageHeader from '@/components/ui/PageHeader';
import PageContainer from '@/components/ui/PageContainer';
import { redirectIfPending } from '@/lib/organization';
import { parsePeriod } from '@/lib/dashboard-format';
import type { DepartmentRow, RiskOverview } from '@/lib/dashboard-types';
import type { DashboardSummary } from '@/lib/dashboard-summary-types';
import type { DashboardInsights } from '@/lib/dashboard-insights-types';
import type { DashboardStanding } from '@/lib/dashboard-standing-types';
import DashboardView, { parseDashboardTab } from './_components/DashboardView';

function fetchFromApi<T>(path: string, accessToken: string) {
  return fetchJson<T>(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    // Dashboard ma zawsze pokazywać świeże liczby, nigdy cache Next.js.
    cache: 'no-store',
  });
}

// Dashboard administratora (D-238, B1: D-239): okres z ?days=30|90|365 (domyślnie 90), dane z /dashboard/summary, /dashboard/risk,
// /dashboard/insights (grupy ryzyka, kalendarz symulacji, zgłoszenia), /dashboard/standing (B2, D-240: zgodność i audyt, liga działów) i listy działów
// (filtr tabeli statusu pracowników). Każda część degraduje się osobno - awaria jednej karty nie zasłania reszty.
// Bez domyślnego argumentu całej funkcji: `next build` sprawdza sygnaturę strony (PageProps) i odrzuca typ z `| undefined`.
export default async function DashboardPage({ searchParams = {} }: { searchParams?: { days?: string | string[]; tab?: string | string[] } }) {
  // middleware.ts już przekierował niezalogowanego usera / usera bez roli ORG_ADMIN - to dodatkowe zabezpieczenie.
  const accessToken = cookies().get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    redirect('/login');
  }
  const userEmail = decodeJwtPayload(accessToken)?.email ?? null;
  const days = parsePeriod(searchParams.days);

  const [summaryResult, riskResult, departmentsResult, insightsResult, standingResult] = await Promise.all([
    fetchFromApi<DashboardSummary>(`/dashboard/summary?days=${days}`, accessToken),
    fetchFromApi<RiskOverview>('/dashboard/risk', accessToken),
    fetchFromApi<DepartmentRow[]>('/dashboard/departments', accessToken),
    fetchFromApi<DashboardInsights>(`/dashboard/insights?days=${days}`, accessToken),
    fetchFromApi<DashboardStanding>('/dashboard/standing', accessToken),
  ]);

  // 401 = token rzeczywiście nieważny - prawdziwe „zaloguj się ponownie”.
  if ([summaryResult, riskResult, departmentsResult, insightsResult, standingResult].some((result) => !result.ok && result.status === 401)) {
    redirect('/login');
  }
  // 403 z guarda organizacji PENDING => ekran weryfikacji domeny.
  if (!summaryResult.ok && summaryResult.status === 403) {
    await redirectIfPending(accessToken);
  }

  if (!summaryResult.ok && !riskResult.ok) {
    return (
      <AppShell userEmail={userEmail}>
        <PageContainer size="full">
          <PageHeader title="Dashboard" large />
          <p role="alert" className="rounded-card border border-border bg-danger-soft p-4 text-sm text-danger-ink">
            Nie udało się załadować danych dashboardu. Spróbuj odświeżyć stronę za chwilę.
          </p>
        </PageContainer>
      </AppShell>
    );
  }

  const departmentOptions = departmentsResult.ok
    ? departmentsResult.data.flatMap((department) => (department.departmentId ? [{ id: department.departmentId, name: department.departmentName }] : []))
    : [];
  const now = new Date();

  return (
    <AppShell userEmail={userEmail}>
      {/* Pełna szerokość strony (prośba właściciela 2026-12-15; wraca do D-326, zastępuje kontener 1440 px z D-342). */}
      <PageContainer size="full">
        <DashboardView
          summary={summaryResult.ok ? summaryResult.data : null}
          risk={riskResult.ok ? riskResult.data : null}
          insights={insightsResult.ok ? insightsResult.data : null}
          standing={standingResult.ok ? standingResult.data : null}
          days={days}
          tab={parseDashboardTab(searchParams.tab)}
          today={now.toISOString().slice(0, 10)}
          // „Dziś” wg strefy organizacji (nie strefy serwera): o północy UTC serwer bywa o dzień przed użytkownikiem.
          todayLabel={formatDateLong(now)}
          departmentOptions={departmentOptions}
        />
      </PageContainer>
    </AppShell>
  );
}
