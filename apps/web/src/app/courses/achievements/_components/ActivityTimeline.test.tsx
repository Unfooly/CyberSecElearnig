import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ActivityTimeline from './ActivityTimeline';
import type { ActivityItem } from '@/lib/gamification-types';

const NOW = '2026-12-11T12:00:00.000Z';
const item = (key: string, type: ActivityItem['type'], at: string, title: string | null, xp: number | null = null): ActivityItem => ({
  key,
  type,
  at,
  title,
  icon: type === 'BADGE' ? 'pl/osiagniecie-pierwsza-sprawa' : null,
  thumbnail: null,
  courseId: type === 'MODULE_COMPLETED' ? 'c-1' : null,
  xp,
});

describe('ActivityTimeline (D-307, D-308)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('grupy po dniach w strefie Warszawy („Dziś”, „Wczoraj”, „3 grudnia”, z rokiem dla poprzednich lat); typ, tytuł, +XP', () => {
    render(
      <ActivityTimeline
        now={NOW}
        contentBase="/content"
        initial={{
          items: [
            item('BADGE:1', 'BADGE', '2026-12-11T09:00:00.000Z', 'Pełny zapis', 100),
            // 23:30 UTC 10 grudnia to już 11 grudnia w Warszawie.
            item('MODULE_COMPLETED:1', 'MODULE_COMPLETED', '2026-12-10T23:30:00.000Z', 'Vishing', 150),
            item('SIMULATION_REPORTED:1', 'SIMULATION_REPORTED', '2026-12-10T10:00:00.000Z', null),
            item('BADGE:2', 'BADGE', '2026-12-03T10:00:00.000Z', 'Trzy moduły', 100),
            item('BADGE:3', 'BADGE', '2025-11-03T10:00:00.000Z', 'Komplet', 200),
          ],
          nextCursor: null,
        }}
      />,
    );
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Dziś', 'Wczoraj', '3 grudnia', '3 listopada 2025']);
    const today = within(screen.getByRole('region', { name: 'Dziś' }));
    expect(today.getAllByTestId('activity-item').map((li) => li.textContent)).toEqual(['OdznakaPełny zapis+100 XP', 'Moduł ukończonyVishing+150 XP']);
    // Zgłoszenie symulacji: własny tytuł, bez XP (system go nie przyznaje) i bez danych kampanii.
    expect(within(screen.getByRole('region', { name: 'Wczoraj' })).getByTestId('activity-item')).toHaveTextContent(/^Zgłoszona symulacjaPodejrzany mail zgłoszony$/);
    expect(screen.queryByRole('button', { name: 'Pokaż starsze' })).not.toBeInTheDocument();
  });

  it('„Pokaż starsze” dociąga następną stronę przez BFF z kursorem i dokleja ją (bez duplikatów); koniec - bez przycisku', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: [item('BADGE:1', 'BADGE', '2026-12-11T09:00:00.000Z', 'Pełny zapis'), item('BADGE:9', 'BADGE', '2026-11-01T10:00:00.000Z', 'Stara')], nextCursor: null }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<ActivityTimeline now={NOW} contentBase="/content" initial={{ items: [item('BADGE:1', 'BADGE', '2026-12-11T09:00:00.000Z', 'Pełny zapis')], nextCursor: '2026-12-11T09:00:00.000Z|BADGE:1' }} />);

    fireEvent.click(screen.getByRole('button', { name: 'Pokaż starsze' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/gamification/activity?before=2026-12-11T09%3A00%3A00.000Z%7CBADGE%3A1');
    await waitFor(() => expect(screen.getAllByTestId('activity-item')).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'Pokaż starsze' })).not.toBeInTheDocument();
  });

  it('błąd dociągania - komunikat, przycisk zostaje; pusta oś - zachęta; błąd pierwszej strony - komunikat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));
    const { unmount } = render(<ActivityTimeline now={NOW} contentBase="/content" initial={{ items: [item('BADGE:1', 'BADGE', NOW, 'A')], nextCursor: 'x' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż starsze' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się wczytać starszych działań');
    expect(screen.getByRole('button', { name: 'Pokaż starsze' })).toBeInTheDocument();
    unmount();

    const { unmount: unmountEmpty } = render(<ActivityTimeline now={NOW} contentBase="/content" initial={{ items: [], nextCursor: null }} />);
    expect(screen.getByText(/Tu pojawią się ukończone moduły/)).toBeInTheDocument();
    unmountEmpty();

    render(<ActivityTimeline now={NOW} contentBase="/content" initial={null} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Nie udało się wczytać działań');
  });
});
