import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import CoursePlayer, { type CoursePlayerInitialState } from '../CoursePlayer';
import Illustrated from './Illustrated';
import ReviewBlock from '../player/ReviewBlock';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

// Ilustracja obok tekstu albo pytania (D-200): NARRATIVE i QUIZ z `illustration` - grafika z contentBase i opisem, treść obok;
// bez ilustracji układ bloku bez zmian. jsdom nie liczy układu - wysokości i kolumny sprawdzono w prawdziwej przeglądarce (zrzuty w PR).

const BASE = 'https://cdn.example.com';
const illustration = { image: 'assets/m/tabela.1a2b3c4d.webp', alt: 'Bartek przy biurku z górą danych.' };

function course(blocks: CoursePlayerInitialState['contentBlocks']): CoursePlayerInitialState {
  return { assignmentId: 'a1', courseId: 'c1', title: 'Na skróty', status: 'IN_PROGRESS', currentBlockIndex: 0, contentBlocks: blocks, progress: null, score: null, simpleMode: true };
}

describe('Illustrated (D-200)', () => {
  it('grafika z contentBase z opisem, treść obok; bez ilustracji - sama treść', () => {
    const { rerender } = render(
      <Illustrated illustration={illustration} contentBase={BASE}>
        <p>Treść</p>
      </Illustrated>,
    );
    const wrapper = screen.getByTestId('illustrated');
    expect(within(wrapper).getByRole('img', { name: illustration.alt })).toHaveAttribute('src', `${BASE}/${illustration.image}`);
    expect(within(wrapper).getByText('Treść')).toBeInTheDocument();
    rerender(
      <Illustrated contentBase={BASE}>
        <p>Treść</p>
      </Illustrated>,
    );
    expect(screen.queryByTestId('illustrated')).not.toBeInTheDocument();
    expect(screen.getByText('Treść')).toBeInTheDocument();
  });

  it('D-205: wariant „feature” (żywy NARRATIVE) - ilustracja po prawej na komputerze; domyślnie (podgląd, QUIZ) - układ D-200', () => {
    const { rerender } = render(
      <Illustrated illustration={illustration} contentBase={BASE} feature>
        <p>Treść</p>
      </Illustrated>,
    );
    expect(screen.getByTestId('illustrated')).toHaveAttribute('data-variant', 'feature');
    expect(screen.getByRole('img').closest('figure')!.className).toContain('sm:order-2');
    // Poza ekranem monitora układ po szerokości okna (`sm:`), nie klasa monitora (B-182).
    expect(screen.getByTestId('illustrated').className).toContain('sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]');
    expect(screen.getByTestId('illustrated').className).not.toContain('monitor-illustrated');
    expect(screen.getByRole('img').className).toContain('sm:max-h-[min(66dvh,640px)]');
    rerender(
      <Illustrated illustration={illustration} contentBase={BASE}>
        <p>Treść</p>
      </Illustrated>,
    );
    expect(screen.getByTestId('illustrated')).toHaveAttribute('data-variant', 'slide');
    expect(screen.getByRole('img').closest('figure')!.className).not.toContain('sm:order-2');
    expect(screen.getByTestId('illustrated').className).toContain('sm:grid-cols-2');
    expect(screen.getByTestId('illustrated').className).not.toContain('monitor-illustrated');
    expect(screen.getByRole('img').className).not.toContain('monitor-illustrated-img');
  });

  it('D-210: wariant „cover” - grafika na cały obszar (object-cover), treść na półprzezroczystym panelu na grafice', () => {
    render(
      <Illustrated illustration={illustration} contentBase={BASE} feature cover>
        <p>Treść</p>
      </Illustrated>,
    );
    const wrapper = screen.getByTestId('illustrated');
    expect(wrapper).toHaveAttribute('data-variant', 'cover');
    const img = within(wrapper).getByRole('img', { name: illustration.alt });
    expect(img).toHaveAttribute('src', `${BASE}/${illustration.image}`);
    expect(img.className).toContain('object-cover');
    expect(img.className).toContain('absolute');
    const panel = screen.getByTestId('illustration-panel');
    expect(within(panel).getByText('Treść')).toBeInTheDocument();
    // Jednolite, lekko przezroczyste tło panelu i własne przewijanie długiego tekstu.
    expect(panel.className).toContain('bg-[#1b1a24]/80');
    expect(panel.className).toContain('overflow-y-auto');
    // Przewijanie z klawiatury: panel jest regionem z fokusem.
    expect(panel).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('region', { name: illustration.alt })).toBe(panel);
    // Komputer (D-276, makieta `kursy layout`): grafika bez własnego zaokrąglenia (przycina karta sceny), panel na pełną szerokość z obrysem.
    expect(wrapper).toHaveClass('stage:rounded-none');
    expect(panel).toHaveClass('stage:max-w-none', 'stage:border', 'stage:bg-paper/85');
  });

  it('D-210: wariant „cover” ze złą ścieżką grafiki - bez obrazu, ale treść dalej na ciemnym panelu (jasny tekst czytelny)', () => {
    render(
      <Illustrated illustration={{ image: 'https://evil.example/x.png', alt: 'x' }} contentBase={BASE} cover panelLabel="Tabela na jutro">
        <p>Treść</p>
      </Illustrated>,
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByTestId('illustrated')).toHaveAttribute('data-variant', 'cover');
    expect(within(screen.getByRole('region', { name: 'Tabela na jutro' })).getByText('Treść')).toBeInTheDocument();
  });

  it('D-210: odtwarzacz - NARRATIVE z illustrationLayout „cover” na cały obszar (układ fill), bez niego - układ „feature”', () => {
    const { unmount } = render(
      <CoursePlayer
        courseId="c1"
        contentBase={BASE}
        narrationEnabled={false}
        showStartScreen={false}
        initial={course([
          { type: 'NARRATIVE', id: 'n1', title: 'Tabela na jutro', text: 'Bartek ma do rana przerobić tabelę.', illustration, illustrationLayout: 'cover' },
        ] as CoursePlayerInitialState['contentBlocks'])}
      />,
    );
    expect(screen.getByTestId('illustrated')).toHaveAttribute('data-variant', 'cover');
    expect(within(screen.getByTestId('illustration-panel')).getByText('Tabela na jutro')).toBeInTheDocument();
    expect(screen.getByTestId('player-content-area').className).toContain('overflow-clip');
    unmount();
    render(
      <CoursePlayer
        courseId="c1"
        contentBase={BASE}
        narrationEnabled={false}
        showStartScreen={false}
        initial={course([{ type: 'NARRATIVE', id: 'n1', title: 'Tabela na jutro', text: 'Bartek ma do rana przerobić tabelę.', illustration }] as CoursePlayerInitialState['contentBlocks'])}
      />,
    );
    expect(screen.getByTestId('illustrated')).toHaveAttribute('data-variant', 'feature');
    expect(screen.queryByTestId('illustration-panel')).not.toBeInTheDocument();
  });

  it('niebezpieczna ścieżka obrazu (adres z zewnątrz) - bez grafiki, sama treść', () => {
    render(
      <Illustrated illustration={{ image: 'https://evil.example/x.png', alt: 'x' }} contentBase={BASE}>
        <p>Treść</p>
      </Illustrated>,
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('Treść')).toBeInTheDocument();
  });

  it('odtwarzacz: NARRATIVE i QUIZ w trybie prostym z ilustracją; blok bez ilustracji bez oprawy', () => {
    const { unmount } = render(
      <CoursePlayer
        courseId="c1"
        contentBase={BASE}
        narrationEnabled={false}
        showStartScreen={false}
        initial={course([{ type: 'NARRATIVE', id: 'n1', title: 'Tabela na jutro', text: 'Bartek ma do rana przerobić tabelę.', illustration }] as CoursePlayerInitialState['contentBlocks'])}
      />,
    );
    expect(within(screen.getByTestId('illustrated')).getByText('Bartek ma do rana przerobić tabelę.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: illustration.alt })).toBeInTheDocument();
    unmount();

    const { unmount: unmountQuiz } = render(
      <CoursePlayer
        courseId="c1"
        contentBase={BASE}
        narrationEnabled={false}
        showStartScreen={false}
        initial={course([{ type: 'QUIZ', id: 'q1', prompt: 'Instalować?', options: [{ text: 'Tak' }, { text: 'Nie, najpierw IT' }], illustration }] as CoursePlayerInitialState['contentBlocks'])}
      />,
    );
    // Tryb prosty: pytanie w monitorze (D-164) - ilustracja NA ekranie monitora, nie wokół monitora (łańcuch wysokości, code review D-200).
    const screenArea = screen.getByTestId('monitor-screen');
    const quiz = within(screenArea).getByTestId('illustrated');
    expect(quiz).toHaveAttribute('data-variant', 'screen');
    // B-182: kolumny na ekranie monitora z CSS po kontenerze `monitor` (`.monitor-illustrated`, układ sprawdza layout-check q7), nie po
    // szerokości okna; na niskim telefonie w pionie ilustracja schowana (D-206, próg jak w layout-check q7).
    expect(quiz.className).toBe('monitor-illustrated');
    expect(within(quiz).getByRole('img').className).toContain('monitor-illustrated-img');
    expect(within(quiz).getByRole('img').className).not.toMatch(/max-h-|sm:/);
    expect(within(quiz).getByTestId('illustration-figure').className).toContain('max-sm:[@media(max-height:820px)]:hidden');
    expect(within(quiz).getByText('Instalować?')).toBeInTheDocument();
    expect(within(quiz).getByRole('img', { name: illustration.alt })).toBeInTheDocument();
    expect(screen.getAllByTestId('illustrated')).toHaveLength(1);
    unmountQuiz();

    // Wielokrotny wybór w trybie prostym - też na ekranie monitora.
    const { unmount: unmountMulti } = render(
      <CoursePlayer
        courseId="c1"
        contentBase={BASE}
        narrationEnabled={false}
        showStartScreen={false}
        initial={course([
          { type: 'QUIZ', id: 'q2', prompt: 'Co może się stać?', multiple: true, options: [{ text: 'Wyciek' }, { text: 'Wirus' }], illustration },
        ] as CoursePlayerInitialState['contentBlocks'])}
      />,
    );
    expect(within(screen.getByTestId('monitor-screen')).getByRole('img', { name: illustration.alt })).toBeInTheDocument();
    expect(screen.getAllByTestId('illustrated')).toHaveLength(1);
    unmountMulti();

    // Pole `illustration` w bloku innego typu (np. podstawione) - bez oprawy.
    const { unmount: unmountOther } = render(
      <CoursePlayer
        courseId="c1"
        contentBase={BASE}
        narrationEnabled={false}
        showStartScreen={false}
        initial={course([{ type: 'SUMMARY', id: 's1', text: 'Koniec.', illustration }] as CoursePlayerInitialState['contentBlocks'])}
      />,
    );
    expect(screen.queryByTestId('illustrated')).not.toBeInTheDocument();
    unmountOther();

    render(
      <CoursePlayer
        courseId="c1"
        contentBase={BASE}
        narrationEnabled={false}
        showStartScreen={false}
        initial={course([{ type: 'NARRATIVE', id: 'n2', text: 'Bez grafiki.' }] as CoursePlayerInitialState['contentBlocks'])}
      />,
    );
    expect(screen.getByText('Bez grafiki.')).toBeInTheDocument();
    expect(screen.queryByTestId('illustrated')).not.toBeInTheDocument();
  });

  it('podgląd „Wstecz”: ilustracja przy NARRATIVE (ten sam układ co bieżący blok, D-215) i przy podsumowaniu QUIZ (wybrana odpowiedź)', () => {
    const { unmount } = render(<ReviewBlock block={{ type: 'NARRATIVE', id: 'n1', text: 'Tekst slajdu.', illustration }} contentBase={BASE} courseId="c1" simpleMode />);
    const narrative = screen.getByTestId('illustrated');
    expect(within(narrative).getByRole('img', { name: illustration.alt })).toBeInTheDocument();
    expect(within(narrative).getByText('Tekst slajdu.')).toBeInTheDocument();
    // D-215: ten sam układ co bieżący blok - „feature” (duża ilustracja), nie mały obrazek obok tekstu.
    expect(narrative).toHaveAttribute('data-variant', 'feature');
    // Blok bez stanu - bez etykiety podglądu (D-215: wygląd jak przy pierwszym obejrzeniu).
    expect(screen.queryByText('Podgląd ukończonego bloku')).not.toBeInTheDocument();
    unmount();
    // D-215: ilustracja na cały obszar (D-210) - w podglądzie też „cover” z panelem i łańcuchem wysokości.
    const { unmount: unmountCover } = render(
      <ReviewBlock
        block={{ type: 'NARRATIVE', id: 'n1', title: 'Tabela na jutro', text: 'Tekst slajdu.', illustration, illustrationLayout: 'cover' }}
        contentBase={BASE}
        courseId="c1"
        simpleMode
      />,
    );
    expect(screen.getByTestId('illustrated')).toHaveAttribute('data-variant', 'cover');
    expect(within(screen.getByTestId('illustration-panel')).getByText('Tabela na jutro')).toBeInTheDocument();
    expect(screen.getByTestId('review-block').className).toContain('flex-1');
    unmountCover();
    render(
      <ReviewBlock
        block={{ type: 'QUIZ', id: 'q1', prompt: 'Instalować?', options: [{ text: 'Tak' }, { text: 'Nie' }], illustration }}
        result={{ type: 'QUIZ', done: true, answer: 1 } as never}
        contentBase={BASE}
        courseId="c1"
        simpleMode
      />,
    );
    const quiz = screen.getByTestId('illustrated');
    expect(within(quiz).getByRole('img', { name: illustration.alt })).toBeInTheDocument();
    expect(within(quiz).getByText('Nie')).toBeInTheDocument();
  });
});
