import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CampaignDetails from './CampaignDetails';
import CampaignsList from './CampaignsList';
import type { Campaign } from '@/lib/phishing-types';

const refreshMock = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refreshMock, push: vi.fn() }) }));

const campaign: Campaign = {
  id: 'c1',
  name: 'Kampania jesienna',
  status: 'RUNNING',
  audienceType: 'ALL',
  templateName: 'Przesyłka kurierska',
  subject: 'Paczka',
  senderName: 'Szybka Paczka',
  senderAddress: 'powiadomienia@symulacje.example.test',
  windowStart: '2027-01-01T08:00:00.000Z',
  windowEnd: '2027-01-01T16:00:00.000Z',
  createdAt: '2027-01-01T07:00:00.000Z',
  cancelledAt: null,
  completedAt: null,
  createdByEmail: 'admin@firma.pl',
  counts: { total: 10, pending: 4, sent: 3, failed: 1, uncertain: 2 },
  failures: [
    { code: 'TIMEOUT_UNKNOWN', count: 2, uncertain: true },
    { code: 'HTTP_422', count: 1, uncertain: false },
  ],
};

describe('CampaignDetails', () => {
  it('pokazuje liczniki i rozdziela "niepewne" od "nieudanych" z opisem przyczyny', () => {
    render(<CampaignDetails campaign={campaign} />);

    const stat = (label: string) => screen.getByText(label, { selector: 'div.uppercase' }).parentElement as HTMLElement;
    expect(stat('Niepewne')).toHaveTextContent('2');
    expect(stat('Nieudane')).toHaveTextContent('1');
    expect(stat('Wysłano')).toHaveTextContent('3');
    const timeoutRow = screen.getByText(/Przekroczony czas/, { selector: 'td' }).closest('tr') as HTMLElement;
    expect(timeoutRow).toHaveTextContent('Niepewne');
    expect(timeoutRow).toHaveTextContent('dostawca mógł wysłać wiadomość');
    const rejectedRow = screen.getByText('Odrzucone przez dostawcę (HTTP_422)').closest('tr') as HTMLElement;
    expect(rejectedRow).toHaveTextContent('Nieudane');
    expect(rejectedRow).not.toHaveTextContent('Niepewne');
  });

  it('anulowanie wymaga potwierdzenia: POST dopiero po "Tak", potem odświeżenie', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    render(<CampaignDetails campaign={campaign} />);

    fireEvent.click(screen.getByRole('button', { name: 'Anuluj kampanię' }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Tak, anuluj kampanię' }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith('/api/phishing/campaigns/c1/cancel', expect.objectContaining({ method: 'POST' }));
  });

  it('potwierdzenie anulowania: czerwony przycisk akcji, „Nie, zostaw” wraca bez wołania API (B-190)', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<CampaignDetails campaign={campaign} />);

    fireEvent.click(screen.getByRole('button', { name: 'Anuluj kampanię' }));
    expect(screen.getByRole('button', { name: 'Tak, anuluj kampanię' })).toHaveClass('bg-danger-fill');
    fireEvent.click(screen.getByRole('button', { name: 'Nie, zostaw' }));
    expect(screen.getByRole('button', { name: 'Anuluj kampanię' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('status kampanii: trwająca z kropką, zaplanowana innym kolorem; nieudana wysyłka na czerwono', () => {
    const { unmount } = render(<CampaignDetails campaign={campaign} />);
    const running = screen.getByText('W trakcie', { selector: 'span' });
    expect(running.querySelector('[data-pill-dot]')).not.toBeNull();
    expect(screen.getByText('Nieudane', { selector: 'span.rounded-full' })).toHaveClass('bg-danger-soft');
    unmount();

    render(<CampaignDetails campaign={{ ...campaign, status: 'SCHEDULED' }} />);
    const scheduled = screen.getByText('Zaplanowana', { selector: 'span' });
    expect(scheduled).toHaveClass('bg-warning-soft');
    expect(scheduled.querySelector('[data-pill-dot]')).toBeNull();
  });

  it('błąd anulowania jest pokazany, a zakończona kampania nie ma przycisku anulowania', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ message: 'Kampania jest już zakończona lub anulowana.' }) }));
    const { unmount } = render(<CampaignDetails campaign={campaign} />);
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj kampanię' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tak, anuluj kampanię' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('już zakończona');
    unmount();

    render(<CampaignDetails campaign={{ ...campaign, status: 'COMPLETED' }} />);
    expect(screen.queryByRole('button', { name: 'Anuluj kampanię' })).not.toBeInTheDocument();
  });

  it('tabela nieudanych wysyłek przewija się poziomo wewnątrz karty (mobile)', () => {
    render(<CampaignDetails campaign={campaign} />);

    const table = screen.getByRole('table');
    expect(table.closest('.overflow-x-auto')).not.toBeNull();
  });
});

describe('CampaignsList', () => {
  it('pusta lista: zachęta do utworzenia pierwszej kampanii', () => {
    render(<CampaignsList campaigns={[]} />);

    expect(screen.getByText(/Nie masz jeszcze żadnej kampanii/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nowa kampania' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/new');
  });

  it('wiersz: nazwa jako link do szczegółów, status i liczniki', () => {
    render(<CampaignsList campaigns={[campaign]} />);

    expect(screen.getByRole('link', { name: 'Kampania jesienna' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/c1');
    expect(screen.getByText('W trakcie')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
  });

  it('przewija się poziomo wewnątrz karty; poniżej md ukrywa kolumny drugorzędne, zostawia nazwę i status', () => {
    render(<CampaignsList campaigns={[campaign]} />);

    const table = screen.getByRole('table');
    expect(table.closest('.overflow-x-auto')).not.toBeNull();
    const nameCell = screen.getByRole('link', { name: 'Kampania jesienna' }).closest('td') as HTMLElement;
    const statusCell = screen.getByText('W trakcie').closest('td') as HTMLElement;
    expect(nameCell.className.split(' ')).not.toContain('hidden');
    expect(statusCell.className.split(' ')).not.toContain('hidden');
    for (const header of ['Okno wysyłki', 'Odbiorcy', 'Wysłano', 'Niepewne']) {
      const classes = screen.getByRole('columnheader', { name: header }).className.split(' ');
      expect(classes).toContain('hidden');
      expect(classes).toContain('md:table-cell');
    }

    // Nagłówek "hidden" bez odpowiadającej komórki (albo odwrotnie) przesuwałby kolumny na telefonie - stąd
    // sprawdzenie też <td>, nie tylko <th>. Jeden wiersz danych: komórki w kolejności kolumn nagłówka.
    // Kolejność z makiety 07 (D-262): status w ostatniej kolumnie.
    const [nameTd, recipientsTd, windowTd, sentTd, uncertainTd, statusTd] = screen.getAllByRole('cell');
    expect([nameTd, statusTd]).toEqual([nameCell, statusCell]);
    for (const cell of [windowTd, recipientsTd, sentTd, uncertainTd]) {
      const classes = cell.className.split(' ');
      expect(classes).toContain('hidden');
      expect(classes).toContain('md:table-cell');
    }
  });

  it('karta „Najbliższa kampania” (D-262): trwająca przed zaplanowaną, nadawca i temat, link do szczegółów; bez nich - sama tabela', () => {
    const scheduled: Campaign = { ...campaign, id: 'c2', name: 'Kampania zimowa', status: 'SCHEDULED', windowStart: '2026-12-20T08:00:00.000Z' };
    const { rerender } = render(<CampaignsList campaigns={[scheduled, campaign]} />);
    const card = screen.getByTestId('next-campaign');
    expect(card).toHaveTextContent('Trwająca kampania');
    expect(card).toHaveTextContent('Kampania jesienna');
    expect(card).toHaveTextContent('Od: Szybka Paczka <powiadomienia@symulacje.example.test>');
    expect(card).toHaveTextContent('Paczka');
    expect(screen.getByRole('link', { name: 'Szczegóły kampanii' })).toHaveAttribute('href', '/dashboard/phishing/campaigns/c1');
    // Karta przed tabelą w DOM (fokus z klawiatury zgodny z wyglądem na telefonie, gdzie stoi nad tabelą).
    expect(card.compareDocumentPosition(screen.getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const later: Campaign = { ...scheduled, id: 'c3', name: 'Kampania wiosenna', windowStart: '2027-03-01T08:00:00.000Z' };
    rerender(<CampaignsList campaigns={[later, scheduled]} />);
    expect(screen.getByTestId('next-campaign')).toHaveTextContent('Najbliższa kampania');
    expect(screen.getByTestId('next-campaign')).toHaveTextContent('Kampania zimowa');

    const runningLater: Campaign = { ...campaign, id: 'c4', name: 'Kampania późniejsza', windowStart: '2027-02-01T08:00:00.000Z' };
    rerender(<CampaignsList campaigns={[runningLater, scheduled, campaign]} />);
    expect(screen.getByTestId('next-campaign')).toHaveTextContent('Kampania jesienna');

    rerender(<CampaignsList campaigns={[{ ...campaign, status: 'COMPLETED' }]} />);
    expect(screen.queryByTestId('next-campaign')).toBeNull();
  });
});
