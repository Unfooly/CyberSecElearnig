import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import PathPeoplePanel from './PathPeoplePanel';

describe('PathPeoplePanel (D-236)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ładowanie jako status, potem pusta lista z podpowiedzią o ponownym przypisaniu', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => [] }));
    render(<PathPeoplePanel pathId="p1" pathName="Onboarding" />);
    expect(screen.getByRole('status')).toHaveTextContent('Ładowanie…');
    expect(await screen.findByText(/przypisz ją ponownie/)).toBeInTheDocument();
  });

  it('błąd walidacji z tablicą komunikatów - ogólny komunikat zamiast tablicy', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: ['pathId must be a string'] }) }));
    render(<PathPeoplePanel pathId="p1" pathName="Onboarding" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się pobrać listy osób.');
  });
});
