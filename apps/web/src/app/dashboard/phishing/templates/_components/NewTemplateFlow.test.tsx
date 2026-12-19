import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import NewTemplateFlow, { BLANK_TEMPLATE_DRAFT } from './NewTemplateFlow';

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, refresh: vi.fn() }) }));

describe('Nowy szablon od zera (D-354)', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    pushMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('szkic startowy ma jedyny dozwolony link i puste pola do wypełnienia', () => {
    expect(BLANK_TEMPLATE_DRAFT.bodyHtml).toContain('href="{{trackingLink}}"');
    expect(BLANK_TEMPLATE_DRAFT.bodyHtml).not.toMatch(/https?:/);
    expect([BLANK_TEMPLATE_DRAFT.name, BLANK_TEMPLATE_DRAFT.subject, BLANK_TEMPLATE_DRAFT.senderName, BLANK_TEMPLATE_DRAFT.senderLocalPart]).toEqual(['', '', '', '']);
  });

  it('nagłówek z powrotem, który pyta o utratę szkicu; zapis tworzy szablon (POST) i otwiera jego stronę', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === '/api/phishing/templates/preview'
        ? { ok: true, json: async () => ({ bodyHtml: '<p>x</p>', lessonHtml: '<p>l</p>', hasTrackingLink: true }) }
        : { ok: true, json: async () => ({ id: 'nowy1' }) },
    );
    render(<NewTemplateFlow senderDomain="symulacje.example.test" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Nowy szablon' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Ścieżka nawigacji' })).toHaveTextContent('Symulacje/Szablony/Nowy szablon');

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const back = screen.getByRole('link', { name: 'Powrót do szablonów' });
    expect(back).toHaveAttribute('href', '/dashboard/phishing/templates');
    expect(fireEvent.click(back)).toBe(false); // domyślna nawigacja zatrzymana
    expect(confirm).toHaveBeenCalledWith('Szablon nie jest zapisany i po wyjściu przepadnie. Wyjść?');

    fireEvent.click(screen.getByRole('button', { name: 'Zapisz jako szablon' }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/dashboard/phishing/templates/nowy1'));
    const save = fetchMock.mock.calls.find(([url]) => url === '/api/phishing/templates') as [string, { method: string; body: string }];
    expect(save[1].method).toBe('POST');
    expect(JSON.parse(save[1].body)).toMatchObject({ bodyHtml: BLANK_TEMPLATE_DRAFT.bodyHtml, lessonHtml: BLANK_TEMPLATE_DRAFT.lessonHtml });
  });
});
