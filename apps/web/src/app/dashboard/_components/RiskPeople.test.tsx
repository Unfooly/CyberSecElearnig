import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import RiskPeople, { personReasons } from './RiskPeople';
import type { RiskPerson } from '@/lib/dashboard-types';

const person = (overrides: Partial<RiskPerson>): RiskPerson => ({
  userId: 'u1',
  name: 'Kamil Klikacz',
  email: 'k@x.test',
  departmentName: 'Sprzedaż',
  score: 100,
  level: 'HIGH',
  trainingScore: null,
  phishingScore: 100,
  drivers: [],
  simulations: { delivered: 0, clicked: 0, submitted: 0, reported: 0 },
  ...overrides,
});

describe('RiskPeople (D-230)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('nic nie pobiera przy wejściu (każdy wgląd jest w dzienniku); lista dopiero po kliknięciu', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        people: [
          person({ drivers: [{ code: 'SUBMITS', value: 100 }, { code: 'CLICKS', value: 100 }], simulations: { delivered: 1, clicked: 1, submitted: 1, reported: 0 } }),
          person({ userId: 'u2', name: null, email: 'z@x.test', departmentName: null, score: 20, level: 'LOW' }),
        ],
        totalScored: 60,
        limit: 50,
        phishingWindowDays: 90,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<RiskPeople />);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Pokaż osoby' }));

    expect(await screen.findByText('Kamil Klikacz')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/dashboard/risk/people');
    expect(screen.getByText('wpisane dane w 1 z 1 symulacji · kliknięcie w 1 z 1 symulacji')).toBeInTheDocument();
    expect(screen.getByText('100 · wysokie')).toBeInTheDocument();
    expect(screen.getByText('z@x.test')).toBeInTheDocument();
    expect(screen.getByText('Bez działu')).toBeInTheDocument();
    expect(screen.getByText('Pokazujemy 2 z 60 osób z wynikiem.')).toBeInTheDocument();
  });

  it('wyłączone wyniki osobowe (403 PERSONAL_RESULTS_DISABLED): odnośnik do ustawień zamiast listy', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'PERSONAL_RESULTS_DISABLED' }) }));
    render(<RiskPeople />);

    fireEvent.click(screen.getByRole('button', { name: 'Pokaż osoby' }));

    expect(await screen.findByRole('link', { name: 'Włącz je w ustawieniach' })).toHaveAttribute('href', '/dashboard/settings?sekcja=prywatnosc');
  });

  it('inny błąd: komunikat z rolą alert', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
    render(<RiskPeople />);
    fireEvent.click(screen.getByRole('button', { name: 'Pokaż osoby' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się pobrać listy');
  });

  it('personReasons: zgłoszenia i zaległe szkolenia', () => {
    expect(
      personReasons(person({ drivers: [{ code: 'OVERDUE', value: 2 }, { code: 'LOW_REPORTING', value: 0 }], simulations: { delivered: 3, clicked: 0, submitted: 0, reported: 0 } })),
    ).toEqual(['2 zaległe szkolenia', 'zgłoszone 0 z 3 symulacji']);
  });
});
