import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AdminInbox from './AdminInbox';
import type { AdminInboxItem, Page } from '@/lib/threat-report-types';

const item = (over: Partial<AdminInboxItem> = {}): AdminInboxItem => ({
  id: 'r1',
  createdAt: '2027-01-01T10:00:00.000Z',
  status: 'NEW',
  subject: 'Podejrzana faktura',
  senderText: 'ksiegowosc@obcadomena.example',
  senderDomain: 'obcadomena.example',
  hasContent: true,
  ...over,
});

function page(items: AdminInboxItem[], over: Partial<Page<AdminInboxItem>> = {}): Page<AdminInboxItem> {
  return { items, total: items.length, page: 1, pageSize: 25, ...over };
}

function stubFetch(body: Page<AdminInboxItem>) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => body });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('AdminInbox (makieta 08, D-263)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('zgłoszenie z przycisku w Outlooku ma oznaczenie „z Outlooka”; z formularza w panelu - bez (D-285)', async () => {
    stubFetch(page([item({ id: 'r1', source: 'OUTLOOK_ADDIN' }), item({ id: 'r2', source: 'WEB' }), item({ id: 'r3' })]));
    render(<AdminInbox />);

    const rows = await screen.findAllByTestId('report-row');
    expect(rows[0]).toHaveTextContent('z Outlooka');
    expect(rows[1]).not.toHaveTextContent('z Outlooka');
    expect(rows[2]).not.toHaveTextContent('z Outlooka');
  });

  it('wiersz: temat jako link na cały wiersz, pod nim nadawca i data, status obok; długi temat przycięty, nadawca w jednej linii', async () => {
    stubFetch(page([item()]));
    render(<AdminInbox />);

    const row = await screen.findByTestId('report-row');
    const link = within(row).getByRole('link', { name: 'Podejrzana faktura' });
    expect(link).toHaveAttribute('href', '/reports/r1');
    expect(link.className.split(' ')).toEqual(expect.arrayContaining(['line-clamp-2', 'after:absolute', 'after:inset-0']));
    expect(row.className.split(' ')).toContain('relative');
    expect(row).toHaveTextContent('ksiegowosc@obcadomena.example');
    // Data nie jest obcinana razem z nadawcą (nowrap, zawija się do nowej linii) - na telefonie nie znika.
    const date = within(row).getByTestId('report-date');
    expect(date).toHaveTextContent('1 sty 2027, 11:00');
    expect(date.className.split(' ')).toContain('whitespace-nowrap');
    expect(date.className.split(' ')).not.toContain('truncate');
    expect(within(row).getByText('Nowe')).toBeInTheDocument();
  });

  it('filtr statusu jako przełączniki (aria-pressed): „Wszystkie” na start, wybór statusu pobiera od pierwszej strony', async () => {
    const fetchMock = stubFetch(page([item()], { total: 60 }));
    render(<AdminInbox />);
    const group = await screen.findByRole('group', { name: 'Filtr statusu' });
    expect(within(group).getByRole('button', { name: 'Wszystkie' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(await screen.findByRole('button', { name: 'Następna' }));
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith('/api/threat-reports/inbox?page=2&pageSize=25'));
    fireEvent.click(within(group).getByRole('button', { name: 'Zagrożenie' }));

    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith('/api/threat-reports/inbox?page=1&pageSize=25&status=THREAT'));
    expect(within(group).getByRole('button', { name: 'Zagrożenie' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: 'Wszystkie' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('pasek stronicowania zawija się (mobile: numer strony + przyciski nie wychodzą poza ekran)', async () => {
    stubFetch(page([item()], { total: 60, pageSize: 25 }));
    render(<AdminInbox />);

    const nextButton = await screen.findByRole('button', { name: 'Następna' });
    await waitFor(() => expect(screen.getByText(/Strona 1 z 3/)).toBeInTheDocument());
    expect((nextButton.closest('div.justify-between') as HTMLElement).className).toMatch(/flex-wrap/);
  });
});
