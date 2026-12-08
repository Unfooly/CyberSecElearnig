import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import OutlookConnections, { type OutlookConnection } from './OutlookConnections';

const connection = (over: Partial<OutlookConnection> = {}): OutlookConnection => ({
  id: 't1',
  createdAt: '2027-01-01T10:00:00.000Z',
  expiresAt: '2027-04-01T10:00:00.000Z',
  lastUsedAt: null,
  ...over,
});

describe('OutlookConnections (D-285)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('bez połączeń: informacja, jak połączyć dodatek', () => {
    render(<OutlookConnections initial={[]} />);
    expect(screen.getByText(/nie jest połączony z Twoim kontem/)).toBeInTheDocument();
  });

  it('lista połączeń z datami; „Odłącz” usuwa połączenie (DELETE), także gdy już go nie ma (404)', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) }).mockResolvedValueOnce({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetchMock);
    render(<OutlookConnections initial={[connection(), connection({ id: 't2', lastUsedAt: '2027-01-05T09:00:00.000Z' })]} />);

    expect(screen.getAllByText('Połączono 1 stycznia 2027')).toHaveLength(2);
    expect(screen.getAllByText(/ważne do 1 kwietnia 2027/)).toHaveLength(2);
    expect(screen.getByText(/Ostatnio użyte: jeszcze nie/)).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Odłącz' });
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Odłącz' })).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledWith('/api/report-tokens/t1', { method: 'DELETE' });

    fireEvent.click(screen.getByRole('button', { name: 'Odłącz' }));
    expect(await screen.findByText(/nie jest połączony/)).toBeInTheDocument();
  });

  it('błąd odłączenia zostawia połączenie i pokazuje komunikat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ message: 'Coś poszło nie tak.' }) }));
    render(<OutlookConnections initial={[connection()]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Odłącz' }));
    expect(await screen.findByText('Coś poszło nie tak.')).toHaveAttribute('role', 'alert');
    expect(screen.getByRole('button', { name: 'Odłącz' })).toBeInTheDocument();
  });
});
