import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import TrainingReminderSettings from './TrainingReminderSettings';

const refreshMock = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock }) }));

describe('TrainingReminderSettings (D-233)', () => {
  afterEach(() => {
    refreshMock.mockClear();
    cleanup();
    vi.unstubAllGlobals();
  });

  it('wyłączenie wysyła PUT i pokazuje stan z odpowiedzi', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ remindersEnabled: false }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<TrainingReminderSettings initialEnabled />);

    const toggle = screen.getByRole('switch', { name: 'Wysyłaj przypomnienia e-mailem' });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription(/do tygodnia przed terminem/);
    fireEvent.click(toggle);

    expect(await screen.findByText('Przypomnienia wyłączone.')).toHaveAttribute('role', 'status');
    expect(toggle).not.toBeChecked();
    expect(fetchMock).toHaveBeenCalledWith('/api/course-assignments/settings', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ remindersEnabled: false }) }));
    // Odświeżenie strony: nowy wpis w „Historii zmian” (D-246).
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it('błąd zostawia poprzedni stan i pokazuje komunikat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Brak uprawnień.' }) }));
    render(<TrainingReminderSettings initialEnabled />);
    fireEvent.click(screen.getByRole('switch'));
    expect(await screen.findByText('Brak uprawnień.')).toHaveAttribute('role', 'alert');
    expect(screen.getByRole('switch')).toBeChecked();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
