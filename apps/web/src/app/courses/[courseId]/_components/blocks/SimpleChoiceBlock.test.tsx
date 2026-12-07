import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import SimpleChoiceBlock from './SimpleChoiceBlock';
import type { ContentBlock } from '@/lib/courses-types';
import { BarActionProvider, type BarAction } from '../player/bar-action';

// Wybór w trybie prostym (D-132, D-204): klik zaznacza odpowiedź, „Sprawdź” wysyła ją do serwera - jedna próba rozstrzyga pytanie; potem
// zaznaczona i poprawna z oceną i zdaniem z treści, „Dalej” od razu. Bez prób do skutku i podpowiedzi.

const block = {
  id: 'wybor',
  type: 'QUIZ',
  prompt: 'Co robisz?',
  options: [{ text: 'Loguję się.' }, { text: 'Klikam link.' }, { text: 'Pytam znajomą innym kanałem.' }],
} as unknown as ContentBlock;

const fetchMock = vi.fn();
const reply = (body: object) => fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('SimpleChoiceBlock (D-204)', () => {
  it('wygląd z szablonu (D-164): pytanie na ekranie monitora, „Pytanie N z M”, litery A/B/C, polecenie z „Sprawdź”', () => {
    render(<SimpleChoiceBlock block={block} courseId="kurs-1" onSubmit={vi.fn()} onReady={vi.fn()} questionLabel="Pytanie 2 z 4" />);
    const screenSection = screen.getByRole('region', { name: 'Pytanie quizu' });
    expect(screenSection).toHaveAttribute('data-testid', 'monitor-screen');
    expect(screenSection).toHaveTextContent('Pytanie 2 z 4');
    expect(screenSection).toHaveTextContent('Zaznacz jedną odpowiedź i kliknij „Sprawdź”.');
    expect(screen.getAllByTestId('simple-option').map((option) => option.textContent?.slice(0, 1))).toEqual(['A', 'B', 'C']);
    // Litera jest dekoracją - nazwa pola to sama odpowiedź.
    expect(screen.getByRole('radio', { name: 'Loguję się.' })).toBeInTheDocument();
  });

  it('klik tylko zaznacza (bez zapytania do serwera, można zmienić); „Sprawdź” nieaktywne bez zaznaczenia', () => {
    render(<SimpleChoiceBlock block={block} courseId="kurs-1" onSubmit={vi.fn()} onReady={vi.fn()} />);
    expect(screen.getByTestId('simple-check')).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Loguję się.' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Klikam link.' }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Klikam link.' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Loguję się.' })).not.toBeChecked();
    expect(screen.getByTestId('simple-check')).toBeEnabled();
  });

  it('zła odpowiedź po „Sprawdź”: zaznaczona czerwona, poprawna zielona - obie ze zdaniem; koniec prób, „Dalej” od razu z indeksem', async () => {
    const onSubmit = vi.fn();
    const ready: { current: (() => void) | null } = { current: null };
    render(<SimpleChoiceBlock block={block} courseId="kurs-1" onSubmit={onSubmit} onReady={(submit) => (ready.current = submit)} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Loguję się.' }));
    reply({
      blockId: 'wybor',
      result: 'bad',
      feedback: 'Hasło trafiłoby do oszusta.',
      done: true,
      options: [
        { option: 0, result: 'bad', feedback: 'Hasło trafiłoby do oszusta.', picked: true },
        { option: 2, result: 'good', feedback: 'Inny kanał pokaże, czy to ona.', picked: false },
      ],
    });
    const checkButton = screen.getByTestId('simple-check');
    checkButton.focus();
    await act(async () => fireEvent.click(checkButton));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ option: 0 });
    // Fokus zostaje na przycisku (aria-disabled, „Sprawdzone”) - nie ucieka na początek strony.
    expect(screen.getByTestId('simple-check')).toHaveFocus();
    expect(screen.getByTestId('simple-check')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('simple-check')).toHaveTextContent('Sprawdzone');
    const [first, second, third] = screen.getAllByTestId('simple-option');
    expect(first).toHaveAttribute('data-result', 'bad');
    // D-277 (makieta): zdanie zaznaczonej - w ramce wyniku; pod odpowiedzią tylko zdanie poprawnej, której zabrakło. Litera zostaje,
    // wynik też jako znak w kółku po prawej.
    expect(first).not.toHaveTextContent('Hasło trafiłoby do oszusta.');
    expect(first).toHaveTextContent(/^A/);
    expect(first.querySelector('[data-testid="option-result-icon"]')).toHaveAttribute('data-result', 'bad');
    expect(second).not.toHaveAttribute('data-result');
    expect(second.querySelector('[data-testid="option-result-icon"]')).toBeNull();
    expect(third).toHaveAttribute('data-result', 'good');
    expect(third).toHaveAttribute('data-picked', 'false');
    expect(third).toHaveTextContent('Poprawna odpowiedź. Inny kanał pokaże, czy to ona.');
    expect(third.querySelector('[data-testid="option-result-icon"]')).toHaveAttribute('data-result', 'good');
    expect(screen.getByTestId('simple-feedback')).toHaveTextContent('Nie tym razem. Hasło trafiłoby do oszusta.');
    // Czytnik (code review D-277): w werdykcie - która jest poprawna; przy zaznaczonej - jej ocena.
    expect(screen.getByTestId('simple-feedback-sr')).toHaveClass('sr-only');
    expect(screen.getByTestId('simple-feedback-sr')).toHaveTextContent('Poprawna odpowiedź: Pytam znajomą innym kanałem.');
    expect(screen.getByRole('radio', { name: /Loguję się\.\s*Twoja odpowiedź - zła\./ })).toBeInTheDocument();
    // Po rozstrzygnięciu zaznaczenia nie da się zmienić ani wysłać drugiej próby.
    fireEvent.click(screen.getByRole('radio', { name: /Pytam znajomą/ }));
    expect(screen.getByRole('radio', { name: /Loguję się/ })).toBeChecked();
    fireEvent.click(screen.getByTestId('simple-check'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    act(() => ready.current!());
    expect(onSubmit).toHaveBeenCalledWith(0);
  });

  it('dobra odpowiedź: „Dobrze.” i zdanie z treści w ramce wyniku (D-277)', async () => {
    render(<SimpleChoiceBlock block={block} courseId="kurs-1" onSubmit={vi.fn()} onReady={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Pytam znajomą innym kanałem.' }));
    reply({ blockId: 'wybor', result: 'good', feedback: 'Tak.', done: true, options: [{ option: 2, result: 'good', feedback: 'Tak.', picked: true }] });
    await act(async () => fireEvent.click(screen.getByTestId('simple-check')));
    expect(screen.getByTestId('simple-feedback')).toHaveTextContent('Dobrze. Tak.');
    expect(screen.queryByTestId('simple-option-feedback')).not.toBeInTheDocument();
  });

  it('w odtwarzaczu (pasek z akcją, D-187/D-277): bez własnego „Sprawdź” - „Dalej” w pasku sprawdza zaznaczoną, potem pasek wraca do gotowości', async () => {
    const actions: (BarAction | null)[] = [];
    const ready: { current: (() => void) | null } = { current: null };
    render(
      <BarActionProvider onChange={(action) => actions.push(action)}>
        <SimpleChoiceBlock block={block} courseId="kurs-1" onSubmit={vi.fn()} onReady={(submit) => (ready.current = submit)} questionLabel="Pytanie 1 z 4" />
      </BarActionProvider>,
    );
    expect(screen.queryByTestId('simple-check')).not.toBeInTheDocument();
    expect(screen.getByText('Zaznacz jedną odpowiedź i kliknij „Dalej”.')).toHaveClass('stage:sr-only');
    // Numer pytania na komputerze jest w pigułce tytułu (PlayerStage), tu - tylko telefon.
    expect(screen.getByText('Pytanie 1 z 4')).toHaveClass('stage:hidden');
    expect(actions.at(-1)).toMatchObject({ label: 'Dalej', enabled: false });
    fireEvent.click(screen.getByRole('radio', { name: 'Klikam link.' }));
    expect(actions.at(-1)).toMatchObject({ label: 'Dalej', enabled: true });
    reply({ blockId: 'wybor', result: 'bad', feedback: 'Nie.', done: true, options: [{ option: 1, result: 'bad', feedback: 'Nie.', picked: true }] });
    await act(async () => actions.at(-1)!.run());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ option: 1 });
    expect(actions.at(-1)).toBeNull();
    expect(ready.current).not.toBeNull();
    expect(screen.getByTestId('simple-feedback')).toHaveTextContent('Nie tym razem. Nie.');
  });

  it('bez ilustracji (D-277, decyzja właściciela) - także gdy treść ją ma', () => {
    const illustrated = { ...block, illustration: { image: 'assets/m/q.1a2b3c4d.webp', alt: 'Biuro' } } as unknown as ContentBlock;
    render(<SimpleChoiceBlock block={illustrated} courseId="kurs-1" onSubmit={vi.fn()} onReady={vi.fn()} contentBase="/content" />);
    expect(screen.queryByRole('img', { name: 'Biuro' })).not.toBeInTheDocument();
  });

  it('błąd serwera przy „Sprawdź” - komunikat, zaznaczenie i przycisk zostają (można spróbować ponownie)', async () => {
    render(<SimpleChoiceBlock block={block} courseId="kurs-1" onSubmit={vi.fn()} onReady={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Klikam link.' }));
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    await act(async () => fireEvent.click(screen.getByTestId('simple-check')));
    expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się sprawdzić odpowiedzi.');
    expect(screen.getByRole('radio', { name: 'Klikam link.' })).toBeChecked();
    expect(screen.getByTestId('simple-check')).toBeEnabled();
    expect(screen.getByTestId('simple-check')).toHaveTextContent('Sprawdź');
  });

  it('odświeżenie strony po rozstrzygnięciu: stan z postępu (także stary wpis bez `options`), „Dalej” od razu', () => {
    const ready: { current: (() => void) | null } = { current: null };
    render(
      <SimpleChoiceBlock
        block={block}
        courseId="kurs-1"
        onSubmit={vi.fn()}
        onReady={(submit) => (ready.current = submit)}
        progress={{ type: 'QUIZ', done: false, checks: [{ item: 2, result: 'good', feedback: 'Tak.' }] }}
      />,
    );
    expect(ready.current).not.toBeNull();
    expect(screen.getByTestId('simple-feedback')).toHaveTextContent('Dobrze.');
    expect(screen.getAllByTestId('simple-option')[2]).toHaveAttribute('data-result', 'good');
    expect(screen.getByRole('radio', { name: /Pytam znajomą/ })).toBeChecked();
  });
});
