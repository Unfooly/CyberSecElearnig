import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import OutlookAddinSettings from './OutlookAddinSettings';

describe('OutlookAddinSettings (D-285, ustawienia v3)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('plik dodatku do pobrania i instrukcja wdrożenia w Microsoft 365', () => {
    render(<OutlookAddinSettings aiEnabled={false} onAiChange={() => undefined} />);
    expect(screen.getByRole('link', { name: 'Pobierz plik dodatku' })).toHaveAttribute('href', '/outlook/manifest.xml');
    // D-314: instrukcja widoczna krok po kroku (lista numerowana), bez zwijania.
    const steps = screen.getByRole('list', { name: 'Jak wdrożyć dodatek' });
    expect(steps.tagName).toBe('OL');
    expect(steps.querySelectorAll('li')).toHaveLength(4);
    expect(screen.getByText(/Zintegrowane aplikacje/).closest('details')).toBeNull();
    expect(screen.getByRole('heading', { level: 3, name: 'Przycisk „Zgłoś phishing” w Outlooku' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Funkcje i analiza AI' })).toBeInTheDocument();
    // Strefa niebezpieczna: odłączenie w osobnej grupie, przycisk z czerwonym obrysem (nie pełny fiolet).
    const danger = screen.getByRole('group', { name: 'Odłącz dodatek u wszystkich' });
    expect(danger.className).toMatch(/border-danger/);
    expect(screen.getByRole('button', { name: 'Odłącz u wszystkich' }).className).toMatch(/text-danger/);
  });

  it('odłączenie u wszystkich - okno potwierdzenia; po nim POST i liczba odłączonych w aria-live', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ revoked: 3 }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<OutlookAddinSettings aiEnabled={false} onAiChange={() => undefined} />);

    fireEvent.click(screen.getByRole('button', { name: 'Odłącz u wszystkich' }));
    expect(screen.getByRole('dialog', { name: 'Odłączyć dodatek u wszystkich?' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tak, odłącz u wszystkich' }));

    expect(await screen.findByText(/Odłączono połączenia: 3/)).toHaveAttribute('aria-live', 'polite');
    expect(fetchMock).toHaveBeenCalledWith('/api/report-tokens/revoke-organization', { method: 'POST' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('anulowanie nic nie wysyła; błąd API pokazuje komunikat', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Brak uprawnień.' }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<OutlookAddinSettings aiEnabled={false} onAiChange={() => undefined} />);

    fireEvent.click(screen.getByRole('button', { name: 'Odłącz u wszystkich' }));
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Odłącz u wszystkich' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tak, odłącz u wszystkich' }));
    expect(await screen.findByText('Brak uprawnień.')).toBeInTheDocument();
  });

  it('ocena AI (D-288): przełącznik sterowany przez stronę (zapis po „Zapisz”), opis mówi, co trafia do dostawcy AI, błąd przy polu', () => {
    const onAiChange = vi.fn();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<OutlookAddinSettings aiEnabled={false} onAiChange={onAiChange} aiError="Brak uprawnień." />);

    const toggle = screen.getByRole('switch', { name: 'Ocena AI w „Sprawdź maila”' });
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(/linki \(pełne adresy\).*dostawcy AI\s+\(Anthropic,\s+USA\)\. My ich nie zapisujemy\. Ocena AI może się mylić\./s)).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Brak uprawnień.')).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(onAiChange).toHaveBeenCalledWith(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
