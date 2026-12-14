import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import GenerateTemplateFlow, { draftAsTemplate } from './GenerateTemplateFlow';
import type { TemplateDraft, TemplateGeneratorStatus } from '@/lib/phishing-types';

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, refresh: vi.fn() }) }));

const STATUS: TemplateGeneratorStatus = { enabled: true, limit: 20, remaining: 7, resetsAt: null };
const DRAFT: TemplateDraft = {
  name: 'Kurier - niedoręczona paczka',
  subject: 'Nie udało się doręczyć przesyłki',
  senderName: 'Szybka Paczka',
  senderLocalPart: 'powiadomienia',
  bodyHtml: '<p>Dzień dobry</p><p><a href="{{trackingLink}}">Potwierdź</a></p>',
  lessonHtml: '<p>Lekcja</p>',
};
const okPreview = { ok: true, status: 200, json: async () => ({ bodyHtml: '<p>x</p>', lessonHtml: '<p>y</p>', hasTrackingLink: true }) };

function mockFetch(generate: () => unknown) {
  const fetchMock = vi.fn((url: string, _init?: RequestInit) => Promise.resolve(url.endsWith('/generate') ? generate() : okPreview));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/**
 * Klik w link bez prawdziwej nawigacji w jsdom („Not implemented: navigation”): nasłuch na dokumencie (po obsłudze Reacta) zapamiętuje,
 * czy komponent zablokował przejście, i sam je blokuje.
 */
function clickAllowsNavigation(element: HTMLElement): boolean {
  let prevented = false;
  const listener = (event: Event) => {
    prevented = event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener('click', listener);
  fireEvent.click(element);
  document.removeEventListener('click', listener);
  return !prevented;
}

const screenshot = () => new File([new Uint8Array([137, 80, 78, 71])], 'zrzut.png', { type: 'image/png' });

function choose(file: File) {
  fireEvent.change(screen.getByLabelText(/Plik PNG, JPEG lub WebP/), { target: { files: [file] } });
}

describe('GenerateTemplateFlow (D-284)', () => {
  beforeEach(() => pushMock.mockClear());

  it('ostrzeżenie o danych osobowych i dostawcy AI; przycisk aktywny dopiero po pliku i potwierdzeniu zamazania danych', () => {
    mockFetch(() => ({}));
    render(<GenerateTemplateFlow status={STATUS} senderDomain="symulacje.example.test" />);

    expect(screen.getByText(/Zamaż dane osobowe przed wgraniem/)).toBeInTheDocument();
    expect(screen.getByText(/Anthropic, przetwarzanie w USA/)).toBeInTheDocument();
    expect(screen.getByText('Pozostało 7 z 20 generowań w ciągu 24 godzin (limit organizacji).')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Wygeneruj szkic' });
    expect(button).toBeDisabled();
    choose(screenshot());
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    expect(button).toBeEnabled();
  });

  it('odrzuca w przeglądarce plik w złym formacie i ponad 5 MB (bez wysyłki)', () => {
    const fetchMock = mockFetch(() => ({}));
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);

    choose(new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }));
    expect(screen.getByRole('alert')).toHaveTextContent('PNG, JPEG lub WebP');
    choose(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'duzy.png', { type: 'image/png' }));
    expect(screen.getByRole('alert')).toHaveTextContent('maksymalnie 5 MB');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sukces: szkic w edytorze (tryb create, bez usuwania i historii); zapis to POST nowego szablonu i przejście do niego', async () => {
    const fetchMock = mockFetch(() => ({ ok: true, status: 200, json: async () => ({ draft: DRAFT, remaining: 6 }) }));
    render(<GenerateTemplateFlow status={STATUS} senderDomain="symulacje.example.test" />);
    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));

    expect(await screen.findByText(/Szkic ze zrzutu - jeszcze niezapisany/)).toBeInTheDocument();
    expect(screen.getByText(/Pozostało 6 z 20/)).toBeInTheDocument();
    expect(screen.getByLabelText('Temat')).toHaveValue(DRAFT.subject);
    expect(screen.getByText('@symulacje.example.test')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Usuń szablon' })).not.toBeInTheDocument();
    expect(screen.queryByText('Historia zmian')).not.toBeInTheDocument();
    expect(screen.getByText('Niezapisane zmiany')).toBeInTheDocument();
    const upload = fetchMock.mock.calls.find(([url]) => url === '/api/phishing/templates/generate')!;
    expect((upload[1] as RequestInit).method).toBe('POST');
    expect(((upload[1] as RequestInit).body as FormData).get('file')).toBeInstanceOf(File);

    fetchMock.mockImplementation((url: string, _init?: RequestInit) =>
      Promise.resolve(url === '/api/phishing/templates' ? { ok: true, status: 201, json: async () => ({ id: 'tpl_new' }) } : okPreview),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz jako szablon' }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/dashboard/phishing/templates/tpl_new'));
    const save = fetchMock.mock.calls.find(([url]) => url === '/api/phishing/templates')!;
    expect((save[1] as RequestInit).method).toBe('POST');
    expect(JSON.parse((save[1] as RequestInit).body as string)).toEqual(DRAFT);
  });

  it('422 (nieudane generowanie) pokazuje komunikat API i zmniejsza licznik; przy zerze przycisk zablokowany', async () => {
    mockFetch(() => ({ ok: false, status: 422, json: async () => ({ code: 'GENERATION_FAILED', message: 'Nie udało się przygotować szkicu z tego zrzutu.' }) }));
    render(<GenerateTemplateFlow status={{ ...STATUS, remaining: 1 }} senderDomain={null} />);
    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się przygotować szkicu z tego zrzutu.');
    expect(screen.getByText(/Wykorzystano limit 20 generowań/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wygeneruj szkic' })).toBeDisabled();
  });

  it('limit wyczerpany (429): komunikat z czasem zwolnienia z API i zablokowany przycisk', async () => {
    mockFetch(() => ({ ok: false, status: 429, json: async () => ({ code: 'GENERATION_LIMIT_REACHED', message: 'Limit.', resetsAt: '2027-01-02T09:30:00.000Z' }) }));
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);
    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));

    // 09:30 UTC = 10:30 w Warszawie (zima) - format przez lib/datetime.ts w strefie organizacji.
    expect(await screen.findByText(/Kolejne będzie możliwe/)).toHaveTextContent('10:30');
    expect(screen.getByRole('button', { name: 'Wygeneruj szkic' })).toBeDisabled();
  });

  it('503 (dostawca niedostępny) nie zmniejsza licznika i pozwala spróbować ponownie', async () => {
    mockFetch(() => ({ ok: false, status: 503, json: async () => ({ code: 'GENERATOR_UNAVAILABLE', message: 'Generator jest chwilowo niedostępny.' }) }));
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);
    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Generator jest chwilowo niedostępny.');
    expect(screen.getByText(/Pozostało 7 z 20/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wygeneruj szkic' })).toBeEnabled();
  });

  it('429 z limitu żądań na minutę (bez kodu): polski komunikat zamiast technicznego, licznik bez zmian', async () => {
    mockFetch(() => ({ ok: false, status: 429, json: async () => ({ statusCode: 429, message: 'ThrottlerException: Too Many Requests' }) }));
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);
    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Zbyt wiele prób w krótkim czasie');
    expect(screen.queryByText(/ThrottlerException/)).not.toBeInTheDocument();
    expect(screen.getByText(/Pozostało 7 z 20/)).toBeInTheDocument();
  });

  it('błąd zapisu szkicu (400 bez linku śledzącego): szkic zostaje w edytorze, komunikat, bez przejścia', async () => {
    const fetchMock = mockFetch(() => ({ ok: true, status: 200, json: async () => ({ draft: DRAFT, remaining: 6 }) }));
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);
    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));
    await screen.findByText(/Szkic ze zrzutu - jeszcze niezapisany/);

    fetchMock.mockImplementation((url: string, _init?: RequestInit) =>
      Promise.resolve(
        url === '/api/phishing/templates'
          ? { ok: false, status: 400, json: async () => ({ code: 'TEMPLATE_MISSING_TRACKING_LINK', message: 'Treść musi zawierać link {{trackingLink}}.' }) }
          : okPreview,
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Zapisz jako szablon' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Treść musi zawierać link');
    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Temat')).toHaveValue(DRAFT.subject);
    expect(screen.getByText('Niezapisane zmiany')).toBeInTheDocument();
  });

  it('D-314: kroki w poziomym pasku z ramką (fiolet tylko na bieżącym), alert z tytułem, dropzone z przerywaną ramką', () => {
    mockFetch(() => new Promise(() => undefined));
    render(<GenerateTemplateFlow status={STATUS} senderDomain="symulacje.example.test" />);
    const steps = screen.getByRole('list', { name: 'Kroki' });
    expect(steps.className.split(' ')).toEqual(expect.arrayContaining(['border', 'border-border', 'rounded-card']));
    const markers = within(steps).getAllByRole('listitem').map((item) => item.querySelector('span[aria-hidden="true"]')?.className ?? '');
    expect(markers[0]).toMatch(/bg-accent-solid/);
    expect(markers.slice(1).join(' ')).not.toMatch(/accent/);
    expect(screen.getByRole('note')).toHaveTextContent(/^Zamaż dane osobowe przed wgraniem/);
    expect(screen.getByTestId('drop-zone').className).toMatch(/border-dashed/);
  });

  it('D-297: kroki i „Co powstanie” przed generowaniem; w trakcie „Generowanie…” ze statusem; po sukcesie krok „Sprawdź szkic” bez listy', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    mockFetch(() => new Promise((r) => (resolve = r)));
    render(<GenerateTemplateFlow status={STATUS} senderDomain="symulacje.example.test" />);
    expect(screen.getByRole('heading', { name: 'Co powstanie' })).toBeInTheDocument();
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Wgraj zrzut');

    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));
    expect(screen.getByRole('button', { name: 'Generowanie…' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Nie zamykaj tej strony');
    expect(screen.getByRole('button', { name: 'Wybierz inny plik' })).toBeDisabled();

    resolve({ ok: true, status: 200, json: async () => ({ draft: DRAFT, remaining: 6 }) });
    expect(await screen.findByText(/Szkic ze zrzutu - jeszcze niezapisany/)).toBeInTheDocument();
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Sprawdź szkic');
    expect(screen.queryByRole('heading', { name: 'Co powstanie' })).not.toBeInTheDocument();
  });

  it('D-297: przycisk „Wybierz plik” otwiera wybór pliku (klawiatura), upuszczenie pliku w strefie działa jak wybór', () => {
    mockFetch(() => ({}));
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);
    const input = screen.getByLabelText(/Plik PNG, JPEG lub WebP/) as HTMLInputElement;
    expect(input).toHaveAttribute('tabindex', '-1');
    const clickSpy = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByRole('button', { name: 'Wybierz plik' }));
    expect(clickSpy).toHaveBeenCalled();

    fireEvent.drop(screen.getByTestId('drop-zone'), { dataTransfer: { files: [screenshot()] } });
    expect(screen.getByText('zrzut.png')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Wybierz inny plik' })).toBeInTheDocument();
    // Upuszczony tekst (bez pliku) nie kasuje wybranego zrzutu.
    fireEvent.drop(screen.getByTestId('drop-zone'), { dataTransfer: { files: [] } });
    expect(screen.getByText('zrzut.png')).toBeInTheDocument();
    fireEvent.drop(screen.getByTestId('drop-zone'), { dataTransfer: { files: [new File(['x'], 'a.gif', { type: 'image/gif' })] } });
    expect(screen.getByRole('alert')).toHaveTextContent('Zrób zrzut ekranu maila');
    // Ten sam plik można wybrać ponownie po błędzie - wartość inputu jest czyszczona po każdym wyborze.
    choose(screenshot());
    expect(input.value).toBe('');
    expect(screen.getByText('zrzut.png').closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
  });

  it('D-297: przy wyczerpanym limicie upuszczenie pliku nic nie robi', () => {
    mockFetch(() => ({}));
    render(<GenerateTemplateFlow status={{ ...STATUS, remaining: 0 }} senderDomain={null} />);
    fireEvent.drop(screen.getByTestId('drop-zone'), { dataTransfer: { files: [screenshot()] } });
    expect(screen.queryByText('zrzut.png')).not.toBeInTheDocument();
  });

  it('D-297: 503 - następny krok „nie zużywa limitu” i link do gotowych szablonów', async () => {
    mockFetch(() => ({ ok: false, status: 503, json: async () => ({ code: 'GENERATOR_UNAVAILABLE', message: 'Generator jest chwilowo niedostępny.' }) }));
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);
    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('to nie zużywa limitu');
    expect(screen.getByRole('link', { name: 'Przejdź do gotowych szablonów' })).toHaveAttribute('href', '/dashboard/phishing/templates?typ=globalne');
  });

  it('D-297: błąd ma następny krok - 422 wskazuje gotowe szablony; przy wyczerpanym limicie link do galerii', async () => {
    mockFetch(() => ({ ok: false, status: 422, json: async () => ({ code: 'GENERATION_FAILED', message: 'Nie udało się przygotować szkicu z tego zrzutu.' }) }));
    const { unmount } = render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);
    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Wgraj wyraźniejszy zrzut całego maila');
    expect(screen.getByRole('link', { name: 'Przejdź do gotowych szablonów' })).toHaveAttribute('href', '/dashboard/phishing/templates?typ=globalne');
    unmount();

    render(<GenerateTemplateFlow status={{ ...STATUS, remaining: 0 }} senderDomain={null} />);
    expect(screen.getByRole('button', { name: 'Wybierz plik' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'sklonować gotowy szablon' })).toHaveAttribute('href', '/dashboard/phishing/templates?typ=globalne');
  });

  it('D-335: nagłówek ze ścieżką i podtytułem; „Powrót do szablonów” bez szkicu przechodzi od razu, ze szkicem pyta o jego utratę', async () => {
    mockFetch(() => ({ ok: true, status: 200, json: async () => ({ draft: DRAFT, remaining: 6 }) }));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);

    const crumbs = screen.getByRole('navigation', { name: 'Ścieżka nawigacji' });
    expect(within(crumbs).getAllByRole('listitem').map((item) => item.textContent?.replace(/\s*\/\s*$/, '').trim())).toEqual([
      'Symulacje',
      'Szablony',
      'Generator AI',
    ]);
    expect(screen.getByText('Zamień zrzut prawdziwego phishingu w bezpieczny szablon szkoleniowy')).toBeInTheDocument();
    const back = screen.getByRole('link', { name: 'Powrót do szablonów' });
    expect(back).toHaveAttribute('href', '/dashboard/phishing/templates');
    // Bez szkicu: zwykłe przejście, bez pytania.
    expect(clickAllowsNavigation(back)).toBe(true);
    expect(confirmSpy).not.toHaveBeenCalled();

    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));
    await screen.findByText(/Szkic ze zrzutu - jeszcze niezapisany/);

    // Ze szkicem: pyta; „Anuluj” blokuje przejście, „OK” je przepuszcza.
    expect(clickAllowsNavigation(screen.getByRole('link', { name: 'Powrót do szablonów' }))).toBe(false);
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('Szkic nie jest zapisany'));
    confirmSpy.mockReturnValue(true);
    expect(clickAllowsNavigation(screen.getByRole('link', { name: 'Powrót do szablonów' }))).toBe(true);
    confirmSpy.mockRestore();
  });

  it('D-335: w trakcie generowania „Powrót do szablonów” ostrzega, że wynik przepadnie, a limit zostanie zużyty', async () => {
    mockFetch(() => new Promise(() => undefined));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);
    choose(screenshot());
    fireEvent.click(screen.getByLabelText(/zamazałem\(-am\) dane osobowe/));
    fireEvent.click(screen.getByRole('button', { name: 'Wygeneruj szkic' }));
    await screen.findByRole('button', { name: /Generowanie/ });

    expect(clickAllowsNavigation(screen.getByRole('link', { name: 'Powrót do szablonów' }))).toBe(false);
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('Generowanie trwa'));
    confirmSpy.mockRestore();
  });

  it('D-335: limit generowań w stopce karty (stały region statusu) obok „Wygeneruj szkic”', () => {
    mockFetch(() => ({}));
    render(<GenerateTemplateFlow status={STATUS} senderDomain={null} />);
    const status = screen.getByTestId('generator-footer-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveTextContent('Pozostało 7 z 20 generowań');
    expect(status.parentElement).toContainElement(screen.getByRole('button', { name: 'Wygeneruj szkic' }));
  });

  it('draftAsTemplate: szkic jako szablon organizacji bez id, adres z domeną symulacji', () => {
    expect(draftAsTemplate(DRAFT, 'symulacje.example.test')).toMatchObject({
      id: '',
      scope: 'ORGANIZATION',
      senderAddress: 'powiadomienia@symulacje.example.test',
      sourceTemplateId: null,
    });
    expect(draftAsTemplate(DRAFT, null).senderAddress).toBeNull();
  });
});
