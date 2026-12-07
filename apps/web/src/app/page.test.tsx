import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import HomePage, { generateMetadata } from './page';
import { previewDescription } from './_landing/DashboardPreview';
import { DEMO_RISK, DEMO_SUMMARY } from '@/lib/dashboard-demo-data';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

function mockCookies(values: Record<string, string>) {
  vi.mocked(cookies).mockReturnValue({
    get: (name: string) => (name in values ? { name, value: values[name] } : undefined),
  } as unknown as ReturnType<typeof cookies>);
}

function mockAcceptLanguage(value: string | null) {
  vi.mocked(headers).mockReturnValue(new Headers(value ? { 'accept-language': value } : {}) as unknown as ReturnType<typeof headers>);
}

function jwtWithRole(role: string): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none' })}.${encode({ sub: 'u1', email: 'a@b.pl', role, organizationId: 'o1', exp: 9999999999 })}.sig`;
}

// Film na stronie (FilmSection, D-091): jsdom nie implementuje odtwarzania mediów - atrapa, żeby nie zaśmiecać wyniku błędem jsdom.
beforeEach(() => {
  vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

describe('HomePage (landing)', () => {
  // Flaga ustawiona w powłoce dewelopera nie może zmienić wyniku testów landingu.
  beforeEach(() => vi.stubEnv('COMING_SOON', ''));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(redirect).mockClear();
  });

  it('dla niezalogowanego renderuje landing (D-226, wygląd „fiolet” D-257): hero, sekcje, zgodność, cennik z wyceną indywidualną i formularz demo', () => {
    mockCookies({});
    const { container } = render(HomePage());

    expect(container.firstElementChild).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Zespół, któregonikt nie nabierze');
    expect(screen.getByText('Szkolenia i symulacje phishingu dla firm')).toBeInTheDocument();
    for (const name of [/Trzy rzeczy, jedno miejsce/, /Start w jedno popołudnie/, /Szkolenia, które przejdą audyt/, /Sprawdź, czy Twój zespół da się nabrać/]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    for (const step of ['Zaproś zespół', 'Przypisz ścieżkę', 'Mierz i raportuj']) {
      expect(screen.getByRole('heading', { level: 3, name: new RegExp(step) })).toBeInTheDocument();
    }
    expect(screen.getByText('Wycena indywidualna')).toBeInTheDocument();
    expect(screen.queryByText(/\[CENA\]|\[KWOTA\]/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Umów demo' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zaloguj się' })).toHaveAttribute('href', '/login');
    // D-249: symulacje i zgłaszanie bez „Wkrótce”; nowe funkcje (ścieżki z certyfikatem, przypomnienia, reakcje, ryzyko) opisane.
    expect(screen.queryByText(/wkrótce|po premierze/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Symulacje phishingu' })).toBeInTheDocument();
    expect(screen.getByText(/Ścieżki szkoleń z certyfikatem/)).toBeInTheDocument();
    expect(screen.getByText(/e-mailem przed terminem i po nim/)).toBeInTheDocument();
    expect(screen.getByText(/Reakcje automatyczne: kurs po kliknięciu w symulację/)).toBeInTheDocument();
    expect(screen.getByText(/Wskaźnik ryzyka organizacji/)).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('każda kotwica z menu, przycisków i stopki ma sekcję na stronie; podglądy aplikacji mają opis dla czytnika', async () => {
    mockCookies({});
    const { container } = render(HomePage());

    // Bez linków z podglądu dashboardu - to nieaktywna ozdoba (inert), jej kotwice należą do panelu.
    const anchors = new Set(
      [...container.querySelectorAll('a[href^="#"]')]
        .filter((a) => !a.closest('[data-testid="dashboard-preview"]'))
        .map((a) => a.getAttribute('href')!.slice(1)),
    );
    expect(anchors.size).toBeGreaterThanOrEqual(5);
    for (const id of anchors) expect(container.querySelector(`#${id}`), `#${id}`).not.toBeNull();
    // Podgląd dashboardu (D-257): prawdziwe komponenty na danych demo, ozdoba bez fokusu i kliknięć (inert, aria-hidden), opis dla czytnika.
    const preview = screen.getByTestId('dashboard-preview');
    expect(preview).toHaveAttribute('inert');
    expect(preview).toHaveAttribute('aria-hidden', 'true');
    // Treść ładowana leniwie (bez renderu na serwerze) - czekamy na nią.
    await waitFor(() => expect(preview).toHaveTextContent('Co zrobić najpierw'), { timeout: 5000 });
    // Opis z tych samych danych demo co obraz (nie wpisany na sztywno).
    expect(preview.closest('figure')).toHaveAccessibleName(previewDescription());
    expect(previewDescription()).toContain(`ryzyko ludzkie ${DEMO_RISK.organization.score} na 100`);
    expect(previewDescription()).toContain(`osoby z zaległym szkoleniem obowiązkowym ${DEMO_SUMMARY.kpis.overdue.mandatory?.people} z ${DEMO_SUMMARY.people}`);
    expect(previewDescription()).toContain('„Czeka na Ciebie” (2 zgłoszenia do oceny)');
    // Układ Przeglądu (D-282): zakładki, karty pierwszego wiersza i kafelki.
    expect(preview).toHaveTextContent('Dowody dla audytora');
    expect(preview).toHaveTextContent('Czeka na Ciebie');
    expect(preview).toHaveTextContent('Osoby z zaległym szkoleniem');
    // Przyciski w podglądzie bez linków - gość nie pobiera stron panelu z wyprzedzeniem.
    expect(preview.querySelector('a')).toBeNull();
    expect(preview).toHaveTextContent('Przypisz kurs');
    expect(preview).toHaveTextContent('Oceń');
    for (const link of screen.getAllByRole('link', { name: 'Załóż konto firmy' })) expect(link).toHaveAttribute('href', '/register');
    // D-249: bez „wkrótce” także w opisach dla czytnika; przycisku w programie pocztowym nie obiecujemy (jest formularz /report).
    expect(container.innerHTML).not.toMatch(/wkrótce/i);
    expect(container.textContent).not.toMatch(/Outlook|Gmail|wtyczk/);
  });

  it('zgodność: wybór przepisu pokazuje jego wymagania i to, jak pomaga Unfooly', () => {
    mockCookies({});
    render(HomePage());

    const iso = screen.getByRole('button', { name: /ISO 27001/ });
    expect(iso).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(iso);
    expect(iso).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { level: 3, name: 'Świadomość, edukacja i szkolenia' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /NIS2/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('ORG_ADMIN z sesją jest przekierowany do /dashboard', () => {
    mockCookies({ refresh_token: 'r', access_token: jwtWithRole('ORG_ADMIN') });

    expect(() => HomePage()).toThrow('REDIRECT:/dashboard');
  });

  it('pracownik z sesją trafia do /courses (nie ma dostępu do /dashboard)', () => {
    mockCookies({ refresh_token: 'r', access_token: jwtWithRole('EMPLOYEE') });

    expect(() => HomePage()).toThrow('REDIRECT:/courses');
  });

  it('sam refresh token (rola nieznana) => /courses, dostępne dla każdej roli; middleware odświeży sesję', () => {
    mockCookies({ refresh_token: 'r' });

    expect(() => HomePage()).toThrow('REDIRECT:/courses');
  });

  it.each(['SUPER_ADMIN', 'DEPARTMENT_MANAGER'])('%s trafia do /courses (middleware nie wpuszcza go na /dashboard)', (role) => {
    mockCookies({ refresh_token: 'r', access_token: jwtWithRole(role) });

    expect(() => HomePage()).toThrow('REDIRECT:/courses');
  });

  it('ma metadane SEO: opis, wspólna grafika podglądu linku serwisu (D-126) i karta summary_large_image', () => {
    const metadata = generateMetadata();
    expect(metadata.description).toMatch(/NIS2/);
    const images = (metadata.openGraph?.images ?? []) as { url: string; width: number; height: number }[];
    expect(images[0]).toMatchObject({ url: '/og/og-unfooly.png', width: 1200, height: 630 });
    expect(metadata.openGraph).toMatchObject({ title: expect.stringMatching(/^Unfooly/), description: expect.stringMatching(/NIS2/), url: '/' });
    expect(metadata.twitter).toMatchObject({ card: 'summary_large_image', images: ['/og/og-unfooly.png'] });
  });

  it('bez flagi COMING_SOON (także "0") „/” to pełny landing', () => {
    vi.stubEnv('COMING_SOON', '0');
    mockCookies({});
    mockAcceptLanguage('pl-PL');
    render(HomePage());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Zespół, któregonikt nie nabierze');
    expect(screen.queryByTestId('coming-soon-video')).not.toBeInTheDocument();
  });
});

describe('HomePage ze stroną „w budowie” (COMING_SOON=1, D-157)', () => {
  beforeEach(() => vi.stubEnv('COMING_SOON', '1'));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(redirect).mockClear();
  });

  it('niezalogowany z polską przeglądarką: tekst PL, link „Zaloguj się” do /login, bez landingu', () => {
    mockCookies({});
    mockAcceptLanguage('pl-PL,pl;q=0.9,en;q=0.8');
    const { container } = render(HomePage());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Strona w budowie. Startujemy wkrótce.');
    expect(screen.getByText('Szkolenia z cyberbezpieczeństwa, po których nikt nie da się nabrać.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zaloguj się' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('button', { name: 'Umów demo' })).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('lang', 'pl');
    expect(container.querySelector('script')).toBeNull();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('wideo: autoplay, wyciszone, pętla, playsinline, plakat, aria-hidden, źródła z /coming-soon/; plakat zastępczy bez alt', () => {
    mockCookies({});
    mockAcceptLanguage('pl');
    render(HomePage());

    const video = screen.getByTestId('coming-soon-video') as HTMLVideoElement;
    expect(video.autoplay).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video).toHaveAttribute('playsinline');
    expect(video).toHaveAttribute('aria-hidden', 'true');
    expect(video).toHaveAttribute('poster', '/coming-soon/unfooly-loader-poster.jpg');
    expect(video.className).toMatch(/motion-reduce:hidden/);
    expect([...video.querySelectorAll('source')].map((s) => s.getAttribute('src'))).toEqual([
      '/coming-soon/unfooly-loader.webm',
      '/coming-soon/unfooly-loader.mp4',
    ]);
    const poster = screen.getByTestId('coming-soon-poster');
    expect(poster).toHaveAttribute('alt', '');
    expect(poster).toHaveAttribute('aria-hidden', 'true');
    expect(poster.className).toMatch(/hidden.*motion-reduce:block/);
  });

  it.each([['en-US,en;q=0.9'], ['de-DE'], [null]])('przeglądarka inna niż polska (%s): tekst EN, „Log in” do /login', (accept) => {
    mockCookies({});
    mockAcceptLanguage(accept);
    const { container } = render(HomePage());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Under construction. Launching soon.');
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(container.firstElementChild).toHaveAttribute('lang', 'en');
  });

  it.each([
    ['ORG_ADMIN', '/dashboard'],
    ['EMPLOYEE', '/courses'],
  ])('zalogowany %s nie widzi strony „w budowie” - trafia na %s', (role, path) => {
    mockCookies({ refresh_token: 'r', access_token: jwtWithRole(role) });
    mockAcceptLanguage('pl');

    expect(() => HomePage()).toThrow(`REDIRECT:${path}`);
  });

  it('metadane: tytuł karty i opis „wkrótce” w języku przeglądarki, podgląd linku (og/twitter) ogólny jak bez flagi', () => {
    mockAcceptLanguage('pl-PL');
    const pl = generateMetadata();
    expect(pl.title).toEqual({ absolute: 'Unfooly – wkrótce' });
    expect(pl.description).toMatch(/Startujemy wkrótce/);
    mockAcceptLanguage('en-GB');
    expect(generateMetadata().title).toEqual({ absolute: 'Unfooly – coming soon' });

    vi.stubEnv('COMING_SOON', '');
    const plain = generateMetadata();
    expect(pl.openGraph).toEqual(plain.openGraph);
    expect(pl.twitter).toEqual(plain.twitter);
    expect(pl.openGraph).toMatchObject({ description: expect.stringMatching(/NIS2/) });
  });
});
