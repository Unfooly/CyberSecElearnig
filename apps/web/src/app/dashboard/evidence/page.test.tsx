import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { cookies } from 'next/headers';
import EvidencePage from './page';
import type { DashboardEvidence } from '@/lib/dashboard-standing-types';

vi.mock('next/headers', () => ({ cookies: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  usePathname: () => '/dashboard/evidence',
}));

function mockCookieValue(value: string | undefined) {
  vi.mocked(cookies).mockReturnValue({
    get: () => (value === undefined ? undefined : { name: 'access_token', value }),
  } as unknown as ReturnType<typeof cookies>);
}

const evidence: DashboardEvidence = {
  organizationName: 'Firma Testowa',
  timezone: 'Europe/Warsaw',
  generatedAt: '2026-12-01T09:30:00.000Z',
  periodDays: 90,
  from: '2026-09-02T09:30:00.000Z',
  visibilityDelayMinutes: 0,
  coverage: { scopePeople: 4, covered: 0, rate: 0 },
  completions: { rows: [], total: 0, truncated: false, limit: 5000 },
  campaigns: { minDelivered: 3, rows: [] },
  paths: [],
  management: { boardPath: null, rows: [] },
};

function api(response: { ok: boolean; status: number; body?: unknown }) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: response.ok, status: response.status, json: async () => response.body ?? {} });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Strona pakietu dowodów /dashboard/evidence (D-240)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('bez cookie => /login', async () => {
    mockCookieValue(undefined);
    await expect(EvidencePage({})).rejects.toThrow('REDIRECT:/login');
  });

  it('okres z ?days= do API (domyślnie 365, nieznany - 365); puste stany sekcji', async () => {
    mockCookieValue('token');
    const fetchMock = api({ ok: true, status: 200, body: evidence });
    const { container } = render(await EvidencePage({ searchParams: { days: '90' } }));
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/dashboard\/evidence\?days=90$/);
    // D-344: pełna szerokość strony, jak strona główna Dashboardu.
    expect(container.querySelector('main')).toHaveClass('max-w-none');
    expect(screen.getByRole('region', { name: 'Firma Testowa' })).toBeInTheDocument();
    expect(screen.getByText(/Brak ukończonych szkoleń w tym okresie/)).toBeInTheDocument();

    cleanup();
    fetchMock.mockClear();
    render(await EvidencePage({ searchParams: { days: '7' } }));
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/dashboard\/evidence\?days=365$/);
  });

  it('logo organizacji (D-358): skrót z /organization/me trafia do adresu obrazu; błąd odczytu organizacji nie psuje pakietu', async () => {
    mockCookieValue('token');
    const fetchMock = vi.fn(async (url: string): Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }> =>
      String(url).endsWith('/organization/me')
        ? { ok: true, status: 200, json: async () => ({ id: 'o1', name: 'Firma Testowa', status: 'ACTIVE', logo: { hash: '0123456789abcdef' } }) }
        : { ok: true, status: 200, json: async () => evidence },
    );
    vi.stubGlobal('fetch', fetchMock);
    const withLogo = render(await EvidencePage({}));
    expect(withLogo.container.querySelector('img')).toHaveAttribute('src', '/api/organization/logo?v=0123456789abcdef');

    cleanup();
    fetchMock.mockImplementation(async (url: string) =>
      String(url).endsWith('/organization/me') ? { ok: false, status: 500, json: async () => ({}) } : { ok: true, status: 200, json: async () => evidence },
    );
    const without = render(await EvidencePage({}));
    expect(without.container.querySelector('img')).toBeNull();
    expect(screen.getByRole('region', { name: 'Firma Testowa' })).toBeInTheDocument();
  });

  it('401 => /login; 429 i błąd - komunikat', async () => {
    mockCookieValue('token');
    api({ ok: false, status: 401 });
    await expect(EvidencePage({})).rejects.toThrow('REDIRECT:/login');

    api({ ok: false, status: 429 });
    render(await EvidencePage({}));
    expect(screen.getByRole('alert')).toHaveTextContent(/kilka razy w ostatniej minucie/);
    cleanup();

    api({ ok: false, status: 500 });
    render(await EvidencePage({}));
    expect(screen.getByRole('alert')).toHaveTextContent(/Nie udało się przygotować pakietu dowodów/);
  });
});
