import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import type { CourseCatalogItem } from '@/lib/courses-types';
import CourseCatalog from './CourseCatalog';

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }));

const item = (overrides: Partial<CourseCatalogItem> = {}): CourseCatalogItem => ({
  courseId: 'course-1',
  title: 'Wyłudzone hasło',
  subtitle: 'Prawdziwy przypadek phishingu',
  level: 'basic',
  objectives: [],
  category: 'PHISHING_SOCIAL_ENGINEERING',
  durationMinutes: 12,
  totalBlocks: 9,
  ...overrides,
});

// Przycisk nazwany z tytułem - kilka kart ma ten sam napis (jak w CourseCard, B-190).
const START = 'Zacznij moduł: Wyłudzone hasło';

describe('CourseCatalog', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    pushMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('nic nie renderuje, gdy katalog jest pusty', () => {
    const { container } = render(<CourseCatalog courses={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('karta jak w „Twoje moduły”: tytuł, czas, „Opcjonalny”; bez podtytułu kursu i bez zdania pod nagłówkiem (D-313)', () => {
    const { container } = render(<CourseCatalog courses={[item()]} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Katalog' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Wyłudzone hasło' })).toBeInTheDocument();
    expect(screen.getByText('12 min')).toBeInTheDocument();
    expect(screen.getByText('Opcjonalny')).toBeInTheDocument();
    expect(screen.queryByText('Nieobowiązkowy')).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent('Prawdziwy przypadek phishingu');
    expect(container).not.toHaveTextContent('Szkolenia dostępne');
  });

  // Miniatura jest ozdobna (alt="", B-190) - tytuł kursu stoi w nagłówku obok; obrazek szukamy po data-title.
  const thumb = (container: HTMLElement) => container.querySelector('img[data-title="Wyłudzone hasło"]');

  it('miniatura modułu 16:9 z magazynu treści; bez miniatury albo z niepoprawną ścieżką - brak obrazka', () => {
    const thumbnail = 'assets/wyludzone-haslo/miniatura-wyludzone-haslo.1a2b3c4d.svg';
    const { container, unmount } = render(<CourseCatalog courses={[item({ thumbnail })]} contentBase="https://content.unfooly.com" />);
    const img = thumb(container);
    expect(img).toHaveAttribute('src', `https://content.unfooly.com/${thumbnail}`);
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveClass('aspect-video', 'object-cover', 'rounded-card');
    unmount();

    for (const bad of [null, 'https://evil.example/x.svg', '../x.svg']) {
      const { container: again, unmount: done } = render(<CourseCatalog courses={[item({ thumbnail: bad })]} contentBase="https://content.unfooly.com" />);
      expect(thumb(again)).toBeNull();
      done();
    }
  });

  it('miniatura przy prefers-reduced-motion: adres z #static (zatrzymuje animacje w SVG)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const { container } = render(<CourseCatalog courses={[item({ thumbnail: 'assets/m/miniatura.1a2b3c4d.svg' })]} contentBase="https://content.unfooly.com" />);
    await waitFor(() => expect(thumb(container)).toHaveAttribute('src', 'https://content.unfooly.com/assets/m/miniatura.1a2b3c4d.svg#static'));
  });

  it('„Zacznij moduł”: POST na self-assign, potem nawigacja do odtwarzacza', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ assignmentId: 'a1' }) });
    render(<CourseCatalog courses={[item()]} />);

    fireEvent.click(screen.getByRole('button', { name: START }));

    expect(fetchMock).toHaveBeenCalledWith('/api/courses/course-1/self-assign', { method: 'POST' });
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/courses/course-1'));
  });

  it('błąd self-assign: pokazuje komunikat, NIE nawiguje, przycisk wraca do „Zacznij moduł”', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({ message: 'Błąd' }) });
    render(<CourseCatalog courses={[item()]} />);

    fireEvent.click(screen.getByRole('button', { name: START }));

    await waitFor(() => expect(screen.getByText(/nie udało się rozpocząć/i)).toBeInTheDocument());
    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: START })).not.toBeDisabled();
  });

  it('przycisk jest zablokowany w trakcie żądania ("Rozpoczynanie…")', async () => {
    let resolveFetch: (value: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise((resolve) => (resolveFetch = resolve)));
    render(<CourseCatalog courses={[item()]} />);

    fireEvent.click(screen.getByRole('button', { name: START }));

    expect(screen.getByRole('button', { name: 'Rozpoczynanie…' })).toBeDisabled();
    resolveFetch({ ok: true, json: async () => ({ assignmentId: 'a1' }) });
    await waitFor(() => expect(pushMock).toHaveBeenCalled());
  });
});
