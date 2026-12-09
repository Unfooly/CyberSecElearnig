// Okienko dodatku „Zgłoś phishing” w Outlooku (D-285). Bez frameworka: Office.js psuje history.pushState/replaceState, z którego
// korzysta router Next.js. Treść wiadomości trafia do DOM WYŁĄCZNIE przez textContent (nigdy jako HTML - pilnuje tego test).
//
// Przepływ: brak tokenu -> „Połącz z Unfooly” (okienko logowania /outlook/connect.html, Dialog API) -> token w localStorage
// -> GET /api/outlook/me -> podgląd tego, co wyślemy -> „Wyślij zgłoszenie” -> POST /api/outlook/report. Token idzie w nagłówku
// X-Report-Token do BFF (ciasteczka sesji w ramce Outlooka i tak by nie przeszły), a pozwala wyłącznie zgłaszać i prosić o ocenę AI (D-288).
import { AFTER_ANALYSIS_PARAM, TOKEN_STORAGE_KEY, TOKEN_FORMAT, buildReportPayload, formatSender, parseConnectMessage } from './report-payload.js';

const $ = (id) => document.getElementById(id);
const SECTIONS = ['loading', 'connect', 'preview', 'done'];
let pending = null;
// Otwarte z „Sprawdź maila” (D-288): zgłoszenie po zobaczeniu oceny - w wynikach kampanii osobno, w ocenie ryzyka liczy się zwyczajnie.
const afterAnalysis = new URLSearchParams(window.location.search).get(AFTER_ANALYSIS_PARAM) === '1';

function show(section) {
  for (const id of SECTIONS) $(id).hidden = id !== section;
  $('retry-button').hidden = true;
}

/** Błąd połączenia z Unfooly (nie 401): komunikat i „Spróbuj ponownie” zamiast wiecznego „Wczytywanie…”. */
function failed(message) {
  show('loading');
  $('loading').textContent = '';
  showError(message);
  $('retry-button').hidden = false;
}

function showError(text) {
  $('error').textContent = text ?? '';
  $('error').hidden = !text;
}

function readToken() {
  try {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    return token && TOKEN_FORMAT.test(token) ? token : null;
  } catch {
    return null;
  }
}

function storeToken(token) {
  try {
    if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Brak dostępu do localStorage: połączenie zadziała do zamknięcia okienka.
  }
  memoryToken = token;
}

let memoryToken = null;
const currentToken = () => memoryToken ?? readToken();

async function api(method, path, body) {
  const token = currentToken();
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    headers: { 'X-Report-Token': token ?? '', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  return { status: response.status, data };
}

function disconnected(message) {
  storeToken(null);
  $('account').hidden = true;
  show('connect');
  showError(message ?? null);
}

function openConnectDialog() {
  showError(null);
  const url = `${window.location.origin}/outlook/connect.html`;
  Office.context.ui.displayDialogAsync(url, { height: 60, width: 30, displayInIframe: false }, (result) => {
    if (result.status !== Office.AsyncResultStatus.Succeeded) {
      showError('Nie udało się otworzyć okna logowania. Spróbuj ponownie.');
      return;
    }
    const dialog = result.value;
    dialog.addEventHandler(Office.EventType.DialogMessageReceived, (arg) => {
      // Dialog Origin 1.1: wiadomość tylko z naszej domeny (pole origin bywa niedostępne w starszych klientach).
      if (arg.origin && arg.origin !== window.location.origin) return;
      const token = parseConnectMessage(arg.message);
      dialog.close();
      if (!token) {
        showError('Nie udało się połączyć. Spróbuj ponownie.');
        return;
      }
      storeToken(token);
      void start();
    });
    dialog.addEventHandler(Office.EventType.DialogEventReceived, (arg) => {
      // 12006 = użytkownik zamknął okno bez połączenia - zostajemy na ekranie „Połącz” bez komunikatu. Inne kody (12002, 12003...):
      // strona okna się nie wczytała.
      if (arg?.error !== 12006) showError('Nie udało się wczytać okna logowania. Spróbuj ponownie.');
    });
  });
}

function getBody(item) {
  return new Promise((resolve) => {
    item.body.getAsync(Office.CoercionType.Text, (result) => resolve(result.status === Office.AsyncResultStatus.Succeeded ? result.value : ''));
  });
}

function getHeaders(item) {
  // Mailbox 1.8; starsze klienty zgłaszają bez nagłówków.
  if (typeof item.getAllInternetHeadersAsync !== 'function') return Promise.resolve('');
  return new Promise((resolve) => {
    item.getAllInternetHeadersAsync((result) => resolve(result.status === Office.AsyncResultStatus.Succeeded ? result.value : ''));
  });
}

const FIELD_LABELS = { sender: 'nadawcę', subject: 'temat', body: 'treść', headers: 'nagłówki', comment: 'komentarz' };

async function showPreview() {
  showError(null);
  const item = Office.context.mailbox.item;
  if (!item) {
    show('loading');
    $('loading').textContent = 'Otwórz wiadomość, którą chcesz zgłosić.';
    pending = null;
    return;
  }
  show('loading');
  $('loading').textContent = 'Wczytywanie wiadomości…';
  const [body, headers] = await Promise.all([getBody(item), getHeaders(item)]);
  pending = { sender: formatSender(item.from), subject: item.subject ?? '', body, headers };
  const { payload, clippedFields } = buildReportPayload(pending);
  $('preview-sender').textContent = payload.sender;
  $('preview-subject').textContent = payload.subject;
  $('preview-body').textContent = payload.body ? payload.body.slice(0, 600) + (payload.body.length > 600 ? '…' : '') : '(brak treści)';
  $('preview-headers').textContent = payload.headers
    ? 'Dołączymy też nagłówki techniczne wiadomości (pomagają ocenić, skąd naprawdę przyszła).'
    : 'Nagłówki techniczne nie są dostępne w tej wersji Outlooka - wyślemy resztę.';
  $('preview-clipped').hidden = clippedFields.length === 0;
  $('preview-clipped').textContent = clippedFields.length
    ? `Wiadomość jest długa: wyślemy początek (${clippedFields.map((field) => FIELD_LABELS[field]).join(', ')}).`
    : '';
  $('comment').value = '';
  $('send-button').disabled = false;
  show('preview');
}

async function send() {
  if (!pending) return;
  $('send-button').disabled = true;
  showError(null);
  try {
    const { payload } = buildReportPayload({ ...pending, comment: $('comment').value });
    const { status, data } = await api('POST', '/api/outlook/report', afterAnalysis ? { ...payload, afterAnalysis: true } : payload);
    if (status === 201) {
      const simulation = data?.isSimulation === true;
      $('done-title').textContent = simulation ? 'Brawo - to była symulacja!' : 'Dziękujemy za zgłoszenie';
      $('done-text').textContent = simulation
        ? 'Dobrze zrobiłeś/-aś, zgłaszając tę wiadomość. To był ćwiczebny e-mail phishingowy przygotowany przez Twoją organizację.'
        : 'Zgłoszenie trafiło do osób odpowiedzialnych za bezpieczeństwo w Twojej firmie. Do czasu odpowiedzi nie klikaj w linki i nie otwieraj załączników z tej wiadomości.';
      show('done');
      return;
    }
    if (status === 401) {
      disconnected('Połączenie z Unfooly wygasło. Połącz dodatek ponownie.');
      return;
    }
    showError(data?.message ?? (status === 429 ? 'Za dużo zgłoszeń w krótkim czasie. Spróbuj później.' : 'Nie udało się wysłać zgłoszenia. Spróbuj ponownie.'));
  } catch {
    showError('Nie udało się połączyć z Unfooly. Sprawdź połączenie z internetem.');
  }
  $('send-button').disabled = false;
}

async function disconnect() {
  try {
    await api('DELETE', '/api/outlook/session');
  } catch {
    // Token i tak usuwamy lokalnie; w panelu („Ustawienia konta”) można go odłączyć również później.
  }
  disconnected(null);
}

async function start() {
  showError(null);
  if (!currentToken()) {
    disconnected(null);
    return;
  }
  show('loading');
  $('loading').textContent = 'Wczytywanie…';
  try {
    const { status, data } = await api('GET', '/api/outlook/me');
    if (status === 401) {
      disconnected('Połączenie z Unfooly wygasło. Połącz dodatek ponownie.');
      return;
    }
    if (status !== 200 || typeof data?.email !== 'string') {
      failed('Nie udało się połączyć z Unfooly. Spróbuj ponownie za chwilę.');
      return;
    }
    $('account-email').textContent = `Połączono jako ${data.email}`;
    $('account').hidden = false;
  } catch {
    failed('Nie udało się połączyć z Unfooly. Sprawdź połączenie z internetem.');
    return;
  }
  await showPreview();
}

Office.onReady((info) => {
  if (info.host !== Office.HostType.Outlook) {
    $('loading').textContent = 'Ten dodatek działa w Outlooku.';
    return;
  }
  $('connect-button').addEventListener('click', openConnectDialog);
  $('send-button').addEventListener('click', () => void send());
  $('disconnect-button').addEventListener('click', () => void disconnect());
  $('retry-button').addEventListener('click', () => void start());
  // Okienko nie jest przypinane (manifest bez SupportsPinning): każda wiadomość otwiera je od nowa, więc bez obsługi ItemChanged.
  void start();
});
