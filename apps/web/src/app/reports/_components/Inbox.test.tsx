import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DepartmentInbox from './DepartmentInbox';
import ReportDetail from './ReportDetail';
import type { AdminInboxItem, AdminReportDetail } from '@/lib/threat-report-types';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const item = (over: Partial<AdminInboxItem> = {}): AdminInboxItem => ({
  id: 'r1',
  createdAt: '2027-01-01T10:00:00Z',
  status: 'NEW',
  subject: 'Pilna faktura',
  senderText: 'Obcy <obcy@zlosliwa.example>',
  senderDomain: 'zlosliwa.example',
  hasContent: true,
  ...over,
});

const detail = (over: Partial<AdminReportDetail> = {}): AdminReportDetail => ({
  ...item(),
  reporter: { userId: 'u1', name: 'Anna Nowak', email: 'anna@firma.pl' },
  body: '<script>alert(1)</script> Kliknij',
  headers: 'Received: x',
  comment: 'Podejrzane',
  departmentName: 'Sprzedaż',
  events: [],
  views: [],
  viewers: [],
  ...over,
});

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const fail = (status: number, body: unknown) => ({ ok: false, status, json: async () => body });

describe('skrzynka zgłoszeń (web)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  // Lista ORG_ADMIN: AdminInbox.test.tsx (v2, D-292).
  describe('DepartmentInbox (kierownik działu)', () => {
    it('pokazuje datę, DOMENĘ nadawcy, powiązanie z symulacją i status - bez tematu, pełnego nadawcy, zgłaszającego i linków do szczegółów', async () => {
      fetchMock.mockResolvedValue(
        ok({
          items: [
            { id: 'r1', createdAt: '2027-01-01T10:00:00Z', status: 'IN_REVIEW', senderDomain: 'x.example', isSimulation: false },
            { id: 'r2', createdAt: '2027-01-01T11:00:00Z', status: null, senderDomain: 'symulacje.example', isSimulation: true },
          ],
          total: 2,
          page: 1,
          pageSize: 25,
          insufficientData: false,
          minGroupSize: 3,
        }),
      );
      render(<DepartmentInbox />);

      expect(await screen.findByText('x.example')).toBeInTheDocument();
      expect(screen.getByText('W analizie')).toBeInTheDocument();
      const rows = screen.getAllByRole('row').slice(1);
      expect(rows[0]).toHaveTextContent('Nie'); // powiązanie z symulacją: nie
      expect(rows[1]).toHaveTextContent('Tak');
      expect(rows[1]).toHaveTextContent('symulacje.example');
      for (const header of ['Zgłoszono', 'Domena nadawcy', 'Symulacja', 'Status']) {
        expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
      }
      for (const forbidden of ['Zgłaszający', 'Temat i nadawca', 'Temat']) {
        expect(screen.queryByRole('columnheader', { name: forbidden })).not.toBeInTheDocument();
      }
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(fetchMock.mock.calls[0][0]).toBe('/api/threat-reports/department?page=1&pageSize=25');
    });

    it('dział poniżej progu: komunikat "Za mało danych", bez listy', async () => {
      fetchMock.mockResolvedValue(ok({ items: [], total: 0, page: 1, pageSize: 25, insufficientData: true, minGroupSize: 3 }));
      render(<DepartmentInbox />);

      expect(await screen.findByText('Za mało danych')).toBeInTheDocument();
      expect(screen.getByText(/mniejszych niż 3 osoby/)).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    it('pusta lista i błąd API', async () => {
      fetchMock.mockResolvedValueOnce(ok({ items: [], total: 0, page: 1, pageSize: 25, insufficientData: false, minGroupSize: 3 }));
      const { unmount } = render(<DepartmentInbox />);
      expect(await screen.findByText('Brak zgłoszeń z Twojego działu.')).toBeInTheDocument();
      unmount();

      fetchMock.mockResolvedValueOnce(fail(403, { message: 'Brak uprawnień do tego zasobu' }));
      render(<DepartmentInbox />);
      expect(await screen.findByRole('alert')).toHaveTextContent('Brak uprawnień');
    });
  });

  describe('ReportDetail (ORG_ADMIN)', () => {
    it('treść zgłoszenia jest wyświetlana jako TEKST (HTML nie jest interpretowany), z nadawcą, zgłaszającym i działem', async () => {
      fetchMock.mockResolvedValue(ok(detail()));
      const { container } = render(<ReportDetail id="r1" />);

      expect(await screen.findByText(/<script>alert\(1\)<\/script> Kliknij/)).toBeInTheDocument();
      expect(container.querySelector('script')).toBeNull();
      // Zgłaszający i dział w podtytule nagłówka i w karcie „Informacje o zgłoszeniu” (D-338).
      expect(screen.getByText(/Dział: Sprzedaż/)).toHaveTextContent('przez Anna Nowak (anna@firma.pl) · Dział: Sprzedaż');
      const info = within(screen.getByRole('heading', { name: 'Informacje o zgłoszeniu' }).closest('.card-surface') as HTMLElement);
      expect(info.getByText('Anna Nowak')).toBeInTheDocument();
      expect(info.getByText('Sprzedaż')).toBeInTheDocument();
      expect(info.getByText('Formularz w panelu')).toBeInTheDocument();
      // Ścieżka z linkiem do listy, H1 = temat, pigułka statusu poza H1, neutralny powrót.
      const crumbs = screen.getByRole('navigation', { name: 'Ścieżka nawigacji' });
      expect(within(crumbs).getByRole('link', { name: 'Zgłoszenia' })).toHaveAttribute('href', '/reports');
      expect(crumbs).toHaveTextContent('Szczegóły');
      const back = screen.getByRole('link', { name: 'Wróć do listy' });
      expect(back).toHaveAttribute('href', '/reports');
      expect(back.className).not.toContain('bg-accent-solid');
      expect(fetchMock.mock.calls[0][0]).toBe('/api/threat-reports/inbox/r1');
    });

    it('zgłoszenie po retencji: informacja o usuniętej treści, bez pól treści', async () => {
      fetchMock.mockResolvedValue(ok(detail({ hasContent: false, subject: null, senderText: null, body: null, headers: null, comment: null })));
      render(<ReportDetail id="r1" />);

      expect(await screen.findByText(/została usunięta po 90 dniach/)).toBeInTheDocument();
      expect(screen.queryByText('Treść wiadomości')).not.toBeInTheDocument();
    });

    it('zmiana statusu: wybór w przełączniku nic nie zapisuje, „Zapisz status” wysyła wybrany i pokazuje odpowiedź serwera', async () => {
      fetchMock.mockResolvedValueOnce(ok(detail()));
      render(<ReportDetail id="r1" />);
      await screen.findByText('Treść wiadomości', {}, { timeout: 4000 });
      const save = screen.getByRole('button', { name: 'Zapisz status' });
      // Zapisany status ma dopisek „obecny”; przycisk zostaje w kolejności Tab (aria-disabled, nie disabled).
      expect(screen.getByRole('radio', { name: /^Nowe\s*\(\s*obecny\s*\)$/ })).toBeChecked();
      expect(save).toHaveAttribute('aria-disabled', 'true');
      expect(save).toBeEnabled();
      fireEvent.click(save);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      // Odpowiedź akcji: tylko status i historia (bez treści); UI zachowuje treść z wcześniejszego, audytowanego odczytu.
      let finish: (value: unknown) => void = () => undefined;
      fetchMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));

      fireEvent.click(screen.getByRole('radio', { name: 'W analizie' }));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(save).toHaveAttribute('aria-disabled', 'false');
      save.focus();
      fireEvent.click(save);
      fireEvent.click(save); // drugi klik w trakcie zapisu nie wysyła drugiego POST
      expect(fetchMock).toHaveBeenCalledTimes(2);
      finish(ok({ id: 'r1', status: 'IN_REVIEW', events: [{ id: 'e1', type: 'STATUS_CHANGED', fromStatus: 'NEW', toStatus: 'IN_REVIEW', note: null, actorEmail: 'admin@firma.pl', createdAt: '2027-01-01T11:00:00Z' }] }));

      // Dłuższy limit: pod obciążeniem pełnego zestawu (240 plików) odpowiedź + render potrafią przekroczyć domyślną 1 s.
      expect(await screen.findByText('Zapisano status: W analizie', {}, { timeout: 4000 })).toHaveAttribute('role', 'status');
      const [url, init] = fetchMock.mock.calls[1];
      expect(url).toBe('/api/threat-reports/inbox/r1/status');
      expect(JSON.parse(init.body)).toEqual({ status: 'IN_REVIEW' });
      expect(screen.getByRole('radio', { name: /^W analizie\s*\(\s*obecny\s*\)$/ })).toBeChecked();
      expect(save).toHaveAttribute('aria-disabled', 'true');
      expect(document.activeElement).toBe(save); // fokus nie spada na <body>
      expect(screen.getByText(/<script>alert\(1\)<\/script> Kliknij/)).toBeInTheDocument(); // treść nadal widoczna (nie zniknęła po akcji)
    });

    it('status wybrany natychmiast po pokazaniu zgłoszenia nie ginie (wcześniej kasował go spóźniony efekt)', async () => {
      fetchMock.mockResolvedValueOnce(ok(detail()));
      // Wolny komputer: scheduler Reacta oddaje wątek po 5 ms, więc efekty pasywne idą osobnym zadaniem PO pokazaniu przełącznika. Zegar
      // skaczący o 10 ms wymusza to zawsze (inaczej błąd wychodzi tylko pod obciążeniem), a klik trafia dokładnie w tę przerwę.
      let clock = performance.now();
      const now = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 10));
      let clicked = false;
      const observer = new MutationObserver(() => {
        const radio = document.querySelector<HTMLInputElement>('input[name="report-status"][value="IN_REVIEW"]');
        if (!radio || clicked) return;
        clicked = true;
        radio.click();
      });
      observer.observe(document.body, { childList: true, subtree: true });
      try {
        render(<ReportDetail id="r1" />);
        await screen.findByText('Treść wiadomości', {}, { timeout: 4000 });
        await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50))); // dokończ zaległe efekty i rendery spoza `act`
      } finally {
        observer.disconnect();
        now.mockRestore();
      }
      expect(clicked).toBe(true);
      expect(screen.getByRole('radio', { name: 'W analizie' })).toBeChecked();
      expect(screen.getByRole('button', { name: 'Zapisz status' })).toHaveAttribute('aria-disabled', 'false');
    });

    describe('D-314: dwie kolumny', () => {
      const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      afterEach(() => {
        if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
        else delete (navigator as { clipboard?: unknown }).clipboard;
      });

      it('panel statusu przed treścią w DOM (telefon), z jednym fioletem; nagłówki w monospace jako TEKST z kopiowaniem', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        const headers = 'Received: x\nDKIM-Signature: y\nX-Evil: <script>alert(2)</script>';
        fetchMock.mockResolvedValueOnce(ok(detail({ headers })));
        const { container } = render(<ReportDetail id="r1" />);
        await screen.findByText('Treść wiadomości');

        const aside = screen.getByRole('complementary', { name: 'Klasyfikacja i status' });
        expect(within(aside).getByRole('heading', { name: 'Klasyfikacja i status' })).toBeInTheDocument();
        expect(aside).not.toContainElement(screen.getByText('Treść wiadomości'));
        expect(aside.compareDocumentPosition(screen.getByText('Treść wiadomości')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        // Jedyny pełny fiolet w panelu: „Zapisz status”.
        expect([...aside.querySelectorAll('button')].filter((button) => /(^|\s)bg-accent-solid(\s|$)/.test(button.className)).map((b) => b.textContent)).toEqual(['Zapisz status']);

        const block = screen.getByLabelText('Nagłówki wiadomości');
        expect(block.tagName).toBe('PRE');
        expect(block.className).toMatch(/font-mono/);
        expect(block).toHaveTextContent('X-Evil: <script>alert(2)</script>');
        expect(container.querySelector('script')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Kopiuj nagłówki' }));
        await waitFor(() => expect(writeText).toHaveBeenCalledWith(headers));
        expect(await screen.findByRole('button', { name: 'Skopiowano' })).toBeInTheDocument();
      });

      it('schowek niedostępny: komunikat o ręcznym zaznaczeniu; brak nagłówków: bez przycisku kopiowania', async () => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
        fetchMock.mockResolvedValueOnce(ok(detail()));
        const { unmount } = render(<ReportDetail id="r1" />);
        fireEvent.click(await screen.findByRole('button', { name: 'Kopiuj nagłówki' }));
        expect(await screen.findByText('Nie udało się skopiować - zaznacz nagłówki ręcznie.')).toBeInTheDocument();
        unmount();

        fetchMock.mockResolvedValueOnce(ok(detail({ headers: null })));
        render(<ReportDetail id="r1" />);
        expect(await screen.findByText('Zgłaszający nie dołączył nagłówków.')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Kopiuj nagłówki' })).not.toBeInTheDocument();
      });
    });

    it('konflikt statusu (409): komunikat i ponowne pobranie aktualnego stanu', async () => {
      fetchMock.mockResolvedValueOnce(ok(detail()));
      render(<ReportDetail id="r1" />);
      await screen.findByText('Treść wiadomości');
      fetchMock.mockResolvedValueOnce(fail(409, { code: 'STATUS_CONFLICT', message: 'Status zgłoszenia został w międzyczasie zmieniony. Odśwież widok.' }));
      fetchMock.mockResolvedValueOnce(ok(detail({ status: 'THREAT' })));

      fireEvent.click(screen.getByRole('radio', { name: 'Bezpieczne' }));
      fireEvent.click(screen.getByRole('button', { name: 'Zapisz status' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('w międzyczasie zmieniony');
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
      // Przełącznik wraca do faktycznego statusu z serwera; bez komunikatu „Zapisano”.
      await waitFor(() => expect(screen.getByRole('radio', { name: /^Zagrożenie\s*\(\s*obecny\s*\)$/ })).toBeChecked());
      expect(screen.getByRole('button', { name: 'Zapisz status' })).toHaveAttribute('aria-disabled', 'true');
      expect(screen.queryByText(/Zapisano status/)).not.toBeInTheDocument();
    });

    it('notatka: przycisk nieaktywny dla pustej; po dodaniu pole jest czyszczone, a wpis widać w historii (z autorem)', async () => {
      fetchMock.mockResolvedValueOnce(ok(detail()));
      render(<ReportDetail id="r1" />);
      await screen.findByText('Treść wiadomości');
      const add = screen.getByRole('button', { name: 'Dodaj notatkę' });
      expect(add).toBeDisabled();
      fetchMock.mockResolvedValueOnce(ok({ id: 'r1', status: 'NEW', events: [{ id: 'e2', type: 'NOTE_ADDED', fromStatus: null, toStatus: null, note: 'Zweryfikowane z dostawcą', actorEmail: 'admin@firma.pl', createdAt: '2027-01-01T11:00:00Z' }] }));

      fireEvent.change(screen.getByLabelText('Nowa notatka'), { target: { value: 'Zweryfikowane z dostawcą' } });
      fireEvent.click(add);

      expect(await screen.findByText('Zweryfikowane z dostawcą', { selector: 'div' })).toBeInTheDocument();
      expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ note: 'Zweryfikowane z dostawcą' });
      expect(screen.getByLabelText('Nowa notatka')).toHaveValue('');
    });

    it('pokazuje dziennik wglądów (kto i kiedy) z informacją, że każde otwarcie jest zapisywane', async () => {
      fetchMock.mockResolvedValue(
        ok(
          detail({
            views: [{ id: 'v2', actorEmail: 'drugi@firma.pl', createdAt: '2027-01-02T10:00:00Z' }],
            viewers: [
              { actorEmail: 'drugi@firma.pl', count: 1, firstAt: '2027-01-02T10:00:00Z', lastAt: '2027-01-02T10:00:00Z' },
              { actorEmail: 'admin@firma.pl', count: 57, firstAt: '2027-01-01T10:00:00Z', lastAt: '2027-01-01T12:00:00Z' },
            ],
          }),
        ),
      );
      render(<ReportDetail id="r1" />);

      expect(await screen.findByText('Wglądy w to zgłoszenie')).toBeInTheDocument();
      expect(screen.getByText(/jest zapisywane: kto i kiedy/)).toBeInTheDocument();
      // Podsumowanie per admin (z licznikiem) pokazuje też wglądy, których nie ma już na liście "ostatnich".
      expect(screen.getByText(/wglądów: 57/)).toBeInTheDocument();
      expect(screen.getAllByText(/drugi@firma.pl/).length).toBeGreaterThan(0);
      expect(screen.getByText(/admin@firma.pl/)).toBeInTheDocument();
    });

    it('notatka po retencji pokazuje informację zamiast treści; 404 to komunikat "Nie znaleziono"', async () => {
      fetchMock.mockResolvedValueOnce(ok(detail({ events: [{ id: 'e2', type: 'NOTE_ADDED', fromStatus: null, toStatus: null, note: null, actorEmail: 'admin@firma.pl', createdAt: '2027-01-01T11:00:00Z' }] })));
      const { unmount } = render(<ReportDetail id="r1" />);
      expect(await screen.findByText(/treść notatki usunięta po 90 dniach/)).toBeInTheDocument();
      unmount();

      fetchMock.mockResolvedValueOnce(fail(404, { message: 'Nie znaleziono zgłoszenia.' }));
      render(<ReportDetail id="brak" />);
      expect(await screen.findByRole('alert')).toHaveTextContent('Nie znaleziono zgłoszenia.');
      expect(screen.getByRole('link', { name: /Wróć do listy/ })).toHaveAttribute('href', '/reports');
    });
  });
});
