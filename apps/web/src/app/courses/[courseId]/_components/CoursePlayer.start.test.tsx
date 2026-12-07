import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CoursePlayer, { type CoursePlayerInitialState } from './CoursePlayer';
import type { ModuleInfo } from '@/lib/courses-types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const info = (over: Partial<ModuleInfo> = {}): ModuleInfo => ({
  category: 'IT_HYGIENE',
  durationMinutes: 6,
  subtitle: 'Jak przestępca szuka wejścia do sieci',
  caseNumber: 5,
  cover: { start: 'assets/m/start.1a2b3c4d.webp', end: 'assets/m/koniec.1a2b3c4d.webp', startPortrait: 'assets/m/pion.1a2b3c4d.webp', endPortrait: null },
  ...over,
});

function course(overrides: Partial<CoursePlayerInitialState> = {}): CoursePlayerInitialState {
  return {
    assignmentId: 'a1',
    courseId: 'course-1',
    title: 'Najłatwiejsze drzwi',
    status: 'IN_PROGRESS',
    currentBlockIndex: 0,
    contentBlocks: [
      {
        id: 'one',
        type: 'QUIZ',
        prompt: 'Pytanie pierwsze',
        options: [{ text: 'A' }, { text: 'B' }],
        narration: { text: 'Narracja pierwszego bloku.', audioUrl: 'audio/one.mp3', durationMs: 3000 },
      },
      { id: 'two', type: 'QUIZ', prompt: 'Pytanie drugie', options: [{ text: 'A' }, { text: 'B' }] },
    ],
    progress: null,
    score: null,
    moduleInfo: info(),
    ...overrides,
  };
}

const BASE = 'https://cdn.example.com';

describe('CoursePlayer: ekran startu modułu (D-163)', () => {
  let playSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('D-276: pełna karta (stage:p-0) tylko dla ilustracji `cover`; ilustracja bez `cover` i inne bloki - z marginesem', () => {
    const illustration = { image: 'assets/m/scena.1a2b3c4d.webp', alt: 'Biuro' };
    const blocks = (narrative: Record<string, unknown>) =>
      [{ id: 'n', type: 'NARRATIVE', title: 'Tabela na jutro', text: 'Tekst.', ...narrative }, course().contentBlocks[1]] as CoursePlayerInitialState['contentBlocks'];
    const inner = () => screen.getByTestId('player-content-area').querySelector(':scope > div') as HTMLElement;
    // Ekran startu (D-163) - „Start” przechodzi do pierwszego bloku.
    const open = (initial: CoursePlayerInitialState) => {
      const view = render(<CoursePlayer courseId="course-1" initial={initial} contentBase={BASE} narrationEnabled={false} />);
      fireEvent.click(screen.getByRole('button', { name: 'Start' }));
      return view;
    };
    const cover = open(course({ contentBlocks: blocks({ illustration, illustrationLayout: 'cover' }) }));
    expect(inner()).toHaveClass('stage:p-0');
    cover.unmount();
    const side = open(course({ contentBlocks: blocks({ illustration }) }));
    expect(inner()).not.toHaveClass('stage:p-0');
    side.unmount();
    open(course());
    expect(inner()).not.toHaveClass('stage:p-0');
  });

  it('nierozpoczęty kurs zaczyna od ekranu startu: numer sprawy i czas, tytuł, opis, kategoria, okładka (pozioma i pionowa), X do listy', () => {
    const { container } = render(<CoursePlayer courseId="course-1" initial={course()} contentBase={BASE} />);
    expect(screen.getByTestId('module-start')).toBeInTheDocument();
    // Plakietki (D-266): numer modułu i czas osobno, w liście „O module”.
    const chips = screen.getByRole('list', { name: 'O module' });
    expect([...chips.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Moduł 5', 'ok. 6 min']);
    expect(screen.getByTestId('module-start')).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('heading', { level: 1, name: 'Najłatwiejsze drzwi' })).toBeInTheDocument();
    expect(screen.getByText('Jak przestępca szuka wejścia do sieci')).toBeInTheDocument();
    expect(screen.getByTestId('module-start-category')).toHaveTextContent('Higiena IT');
    expect(screen.getByTestId('module-start-cover')).toHaveAttribute('src', `${BASE}/assets/m/start.1a2b3c4d.webp`);
    expect(container.querySelector('source')).toHaveAttribute('srcset', `${BASE}/assets/m/pion.1a2b3c4d.webp`);
    expect(screen.getByRole('link', { name: 'Zakończ i wróć do listy kursów' })).toHaveAttribute('href', '/courses');
    // Blok jeszcze niewidoczny, bez paska odtwarzacza i bez nagrania (lektor gra dopiero po geście Start).
    expect(screen.queryByText('Pytanie pierwsze')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dalej' })).not.toBeInTheDocument();
    expect(playSpy).not.toHaveBeenCalled();
  });

  it('bez okładki - ciemne tło bez obrazu; bez numeru sprawy - sam czas; kategoria spoza listy - surowa wartość', () => {
    render(<CoursePlayer courseId="course-1" initial={course({ moduleInfo: info({ cover: null, caseNumber: null, category: 'NOWA' }) })} contentBase={BASE} />);
    expect(screen.queryByTestId('module-start-cover')).not.toBeInTheDocument();
    // Tło strony ciemnego motywu (D-266, dawniej #23232A).
    expect(screen.getByTestId('module-start')).toHaveClass('bg-paper');
    expect([...screen.getByRole('list', { name: 'O module' }).querySelectorAll('li')].map((li) => li.textContent)).toEqual(['ok. 6 min']);
    expect(screen.getByTestId('module-start-category')).toHaveTextContent('NOWA');
    // Bez uwagi startu (także starsze API bez pola) - bez czerwonej ramki.
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('uwaga startu (D-171): czerwona ramka z tekstem przed Start, Start działa mimo uwagi', async () => {
    const notice = 'Przed rozpoczęciem tego modułu należy ukończyć moduł „Wykrywanie wiadomości phishingowych”.';
    render(<CoursePlayer courseId="course-1" initial={course({ moduleInfo: info({ notice }) })} contentBase={BASE} narrationEnabled={false} />);
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent(notice);
    expect(note).toHaveClass('border-[#D9483B]');
    const start = screen.getByRole('button', { name: 'Start' });
    // Kolejność czytania: uwaga przed przyciskiem Start.
    expect(note.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(start);
    expect(await screen.findByText('Pytanie pierwsze')).toBeInTheDocument();
  });

  it('Start: pierwszy blok, fokus na nagłówku bloku i lektor gra od razu (Start to gest)', async () => {
    render(<CoursePlayer courseId="course-1" initial={course()} contentBase={BASE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.queryByTestId('module-start')).not.toBeInTheDocument();
    expect(await screen.findByText('Pytanie pierwsze')).toBeInTheDocument();
    await waitFor(() => expect(playSpy).toHaveBeenCalled());
    await waitFor(() => expect(document.activeElement?.tagName).toBe('H2'));
  });

  it('moduł zaczynający się od filmu: Start uruchamia film od razu (uwaga właściciela 2026-11-17), bez tytułu obok filmu', async () => {
    const video = { id: 'film', type: 'VIDEO', title: 'Bezpieczeństwo sieci', src: 'assets/m/film.1a2b3c4d.mp4' } as CoursePlayerInitialState['contentBlocks'][number];
    render(<CoursePlayer courseId="course-1" initial={course({ contentBlocks: [video, course().contentBlocks[1]] })} contentBase={BASE} narrationEnabled={false} />);
    expect(playSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const player = await screen.findByTestId('video-player');
    await waitFor(() => expect(playSpy).toHaveBeenCalled());
    expect(playSpy.mock.contexts.at(-1)).toBe(player);
    expect(screen.queryByText('Bezpieczeństwo sieci', { selector: 'p' })).not.toBeInTheDocument();
    // Film na całą kartę sceny na komputerze (D-276): obszar bloku bez marginesu, podpowiedź pod Dalej mówi o filmie.
    const inner = screen.getByTestId('player-content-area').querySelector(':scope > div') as HTMLElement;
    expect(inner).toHaveClass('stage:p-0');
    const hintId = screen.getByRole('button', { name: 'Dalej' }).getAttribute('aria-describedby');
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId as string)).toHaveTextContent('Obejrzyj film do końca, aby przejść dalej.');
  });

  it('film bez gestu (wejście na kurs w trakcie, blok filmu > 0) nie startuje sam; narracja bloku VIDEO nie gra razem z filmem', async () => {
    const video = {
      id: 'film',
      type: 'VIDEO',
      title: 'Film',
      src: 'assets/m/film.1a2b3c4d.mp4',
      narration: { text: 'Narracja filmu.', audioUrl: 'audio/film.mp3', durationMs: 2000 },
    } as CoursePlayerInitialState['contentBlocks'][number];
    // Wejście w trakcie (odświeżenie) - bez ekranu startu i bez gestu: ani film, ani lektor.
    const { unmount } = render(<CoursePlayer courseId="course-1" initial={course({ currentBlockIndex: 1, contentBlocks: [course().contentBlocks[0], video] })} contentBase={BASE} />);
    await screen.findByTestId('video-player');
    expect(playSpy).not.toHaveBeenCalled();
    unmount();
    // Start na module od filmu z narracją: gra tylko film (lektor nie razem z nim).
    render(<CoursePlayer courseId="course-1" initial={course({ contentBlocks: [video, course().contentBlocks[1]] })} contentBase={BASE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const player = await screen.findByTestId('video-player');
    await waitFor(() => expect(playSpy).toHaveBeenCalled());
    for (const context of playSpy.mock.contexts) expect(context).toBe(player);
  });

  it('CC na ekranie startu to to samo ustawienie co w pasku odtwarzacza (zapamiętane w przeglądarce)', () => {
    render(<CoursePlayer courseId="course-1" initial={course()} contentBase={BASE} />);
    const cc = screen.getByRole('button', { name: 'Napisy' });
    expect(cc).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(cc);
    expect(window.localStorage.getItem('unfooly.narration.captions')).toBe('off');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('button', { name: 'Napisy' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('głośnik otwiera okienko głośności, Escape je zamyka', () => {
    render(<CoursePlayer courseId="course-1" initial={course()} contentBase={BASE} />);
    fireEvent.click(screen.getByRole('button', { name: /Głośność lektora/ }));
    expect(screen.getByTestId('volume-panel')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('volume-panel')).not.toBeInTheDocument();
  });

  it('bez ekranu startu: kurs w trakcie (blok > 0), ukończony albo odpowiedź API bez danych modułu', () => {
    const { unmount } = render(<CoursePlayer courseId="course-1" initial={course({ currentBlockIndex: 1 })} contentBase={BASE} />);
    expect(screen.queryByTestId('module-start')).not.toBeInTheDocument();
    expect(screen.getByText('Pytanie drugie')).toBeInTheDocument();
    unmount();
    const second = render(<CoursePlayer courseId="course-1" initial={course({ moduleInfo: undefined })} contentBase={BASE} />);
    expect(screen.queryByTestId('module-start')).not.toBeInTheDocument();
    second.unmount();
    render(<CoursePlayer courseId="course-1" initial={course({ status: 'COMPLETED', currentBlockIndex: 2 })} contentBase={BASE} />);
    expect(screen.queryByTestId('module-start')).not.toBeInTheDocument();
  });
});
