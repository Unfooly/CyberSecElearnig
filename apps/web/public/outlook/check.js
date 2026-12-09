// „Sprawdź maila” w dodatku Outlooka (D-288): ocena regułami w okienku (mail-analysis.js) - treść wiadomości nie opuszcza Outlooka
// bez kliknięcia „Oceń dokładniej (AI)”. Wynik trafia do DOM WYŁĄCZNIE przez textContent (pilnuje tego test). „Zgłoś phishing”
// prowadzi do okienka zgłoszenia (taskpane.html?po-sprawdzeniu=1 - zgłoszenie po zobaczeniu oceny, osobno w wynikach kampanii) w tym
// samym panelu. Gdy treści nie da się odczytać, NIE pokazujemy oceny (pusta treść dałaby uspokajające „brak sygnałów”).
//
// Ocena AI (D-288, PR 3): przycisk „Oceń dokładniej (AI)” pokazujemy tylko, gdy dodatek jest połączony (token z „Zgłoś phishing”), a
// organizacja włączyła ocenę AI (GET /api/outlook/me -> aiAnalysis). Treść wiadomości wychodzi z Outlooka DOPIERO po kliknięciu.
// Poziom końcowy = wyższy z reguł i AI; powody AI są osobno, z oznaczeniem „może się mylić”.
import { analyzeMail, linksForAnalysis } from './mail-analysis.js';
import { TOKEN_FORMAT, TOKEN_STORAGE_KEY, buildAnalysisPayload, combinedLevel, formatSender, parseAnalysisResult } from './report-payload.js';

const $ = (id) => document.getElementById(id);
const READ_TIMEOUT_MS = 10000;

const AI_LEVELS = {
  high: 'AI ocenia ryzyko jako wysokie.',
  medium: 'AI ocenia ryzyko jako średnie.',
  low: 'AI nie znalazło typowych oznak phishingu - to nie gwarancja.',
};

function readToken() {
  try {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    return token && TOKEN_FORMAT.test(token) ? token : null;
  } catch {
    return null;
  }
}

function forgetToken() {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Brak dostępu do localStorage - nic do usunięcia.
  }
}

const VERDICTS = {
  high: {
    title: 'Wysokie ryzyko',
    text: 'Ta wiadomość ma cechy phishingu. Nie klikaj w linki, nie otwieraj załączników i nie odpowiadaj - zgłoś ją.',
  },
  medium: {
    title: 'Średnie ryzyko',
    text: 'Kilka rzeczy budzi wątpliwości. Zanim klikniesz albo odpowiesz, upewnij się innym kanałem, np. dzwoniąc do nadawcy na znany Ci numer.',
  },
  low: {
    title: 'Nie znalazłem typowych sygnałów',
    text: 'To nie gwarancja - sprawdzam tylko typowe oznaki phishingu. Jeśli coś Cię niepokoi, zgłoś wiadomość.',
  },
};

/** Wynik wywołania Office.js albo null (błąd, wyjątek, brak odpowiedzi w READ_TIMEOUT_MS). */
function fromAsync(call) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), READ_TIMEOUT_MS);
    const done = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
    try {
      call((result) => done(result?.status === Office.AsyncResultStatus.Succeeded && typeof result.value === 'string' ? result.value : null));
    } catch {
      done(null);
    }
  });
}

async function readMail(item) {
  const headersApi = typeof item.getAllInternetHeadersAsync === 'function';
  const [html, text, headers] = await Promise.all([
    fromAsync((cb) => item.body.getAsync(Office.CoercionType.Html, cb)),
    fromAsync((cb) => item.body.getAsync(Office.CoercionType.Text, cb)),
    // Mailbox 1.8; starsze klienty bez nagłówków (sprawdzenie niepełne - mówimy o tym).
    headersApi ? fromAsync((cb) => item.getAllInternetHeadersAsync(cb)) : Promise.resolve(null),
  ]);
  return {
    bodyRead: html !== null || text !== null,
    headersNote: headers !== null ? null : headersApi ? 'Nie udało się odczytać nagłówków technicznych - sprawdzenie nadawcy jest niepełne.' : 'Ta wersja Outlooka nie udostępnia nagłówków technicznych - sprawdzenie nadawcy jest niepełne.',
    mail: {
      fromAddress: item.from?.emailAddress ?? '',
      fromName: item.from?.displayName ?? '',
      subject: item.subject ?? '',
      html: html ?? '',
      text: text ?? '',
      headers: headers ?? '',
      attachments: (item.attachments ?? []).map((attachment) => ({ name: attachment.name, isInline: attachment.isInline === true })),
      userAddress: Office.context.mailbox.userProfile?.emailAddress ?? '',
    },
  };
}

function finish() {
  $('loading').hidden = true;
  $('result').hidden = false;
  document.body.dataset.ready = 'true';
}

function showVerdict(level) {
  const verdict = VERDICTS[level];
  $('verdict').textContent = verdict.title;
  $('verdict').dataset.level = level;
  $('verdict-text').textContent = verdict.text;
}

function render(analysis, headersNote) {
  showVerdict(analysis.level);
  $('reasons').replaceChildren(
    ...analysis.reasons.map((reason) => {
      const entry = document.createElement('li');
      entry.dataset.severity = reason.severity;
      entry.textContent = reason.text;
      return entry;
    }),
  );
  $('reasons-title').hidden = analysis.reasons.length === 0;
  $('partial').textContent = headersNote ?? '';
  $('partial').hidden = !headersNote;
  finish();
}

function fail(message) {
  $('error').textContent = message;
  $('error').hidden = false;
  $('verdict').hidden = true;
  $('verdict-text').hidden = true;
  $('reasons-title').hidden = true;
  // Bez oceny to nie jest zgłoszenie „po sprawdzeniu” (wyniki kampanii, D-288).
  $('report-link').setAttribute('href', '/outlook/taskpane.html');
  finish();
}

async function addinFetch(method, path, token, body) {
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    headers: { 'X-Report-Token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: await response.json().catch(() => null) };
}

function aiStatus(text) {
  $('ai-status').textContent = text ?? '';
}

/** Treść dla AI: wersja tekstowa, a gdy jej nie ma - tekst z HTML (dokument z DOMParser jest bezczynny, nie trafia na stronę). */
function bodyForAi(mail) {
  if (mail.text.trim() || !mail.html || typeof DOMParser === 'undefined') return mail.text;
  const doc = new DOMParser().parseFromString(mail.html.slice(0, 1000000), 'text/html');
  return (doc.body?.textContent ?? '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

/** Połączony dodatek i ocena AI włączona w organizacji -> przycisk. Każdy błąd: po prostu bez przycisku (reguły zostają). */
async function offerAi(mail, rulesLevel) {
  const token = readToken();
  if (!token) return;
  try {
    const { status, data } = await addinFetch('GET', '/api/outlook/me', token);
    if (status === 401) forgetToken();
    if (status !== 200 || data?.aiAnalysis !== true) return;
  } catch {
    return;
  }
  $('ai').hidden = false;
  $('ai-button').addEventListener('click', () => void runAi(mail, rulesLevel, token));
}

async function runAi(mail, rulesLevel, token) {
  const button = $('ai-button');
  if (button.disabled) return;
  button.disabled = true;
  aiStatus('AI ocenia wiadomość… To może potrwać do kilkudziesięciu sekund.');
  const built = buildAnalysisPayload({
    sender: formatSender({ emailAddress: mail.fromAddress, displayName: mail.fromName }),
    subject: mail.subject,
    body: bodyForAi(mail),
    headers: mail.headers,
    links: linksForAnalysis(mail.html),
  });
  if (!built) {
    aiStatus('Ta wiadomość jest za duża do oceny AI.');
    return;
  }
  const { payload, clipped } = built;
  try {
    const { status, data } = await addinFetch('POST', '/api/outlook/analyze', token, payload);
    const result = status === 200 ? parseAnalysisResult(data) : null;
    if (result) {
      showVerdict(combinedLevel(rulesLevel, result.level));
      $('ai-level').textContent = AI_LEVELS[result.level];
      $('ai-reasons').replaceChildren(
        ...result.reasons.map((reason) => {
          const entry = document.createElement('li');
          entry.textContent = reason;
          return entry;
        }),
      );
      $('ai-result').hidden = false;
      // Przycisk z fokusem znika - fokus na nagłówek wyniku, a region statusu ogłasza wynik (czytniki ekranu).
      $('ai-title').focus();
      button.hidden = true;
      $('ai-note').hidden = true;
      aiStatus(`Ocena AI gotowa. ${AI_LEVELS[result.level]}${clipped ? ' Wiadomość była długa - AI oceniło jej początek.' : ''}`);
      return;
    }
    if (status === 401) {
      forgetToken();
      aiStatus('Połączenie z Unfooly wygasło. Połącz dodatek ponownie w „Zgłoś phishing”.');
      return;
    }
    // 403 (wyłączone w organizacji) i 429 limitu ocen - ponowienie teraz nic nie da; 503/422/429 limitu żądań/inne - można ponowić.
    const final = status === 403 || (status === 429 && data?.code === 'MAIL_ANALYSIS_LIMIT');
    // Komunikaty API są po polsku; 429 globalnego limitu żądań (bez `code`) ma angielski tekst frameworka.
    const apiMessage = typeof data?.message === 'string' && !(status === 429 && !data?.code) ? data.message : null;
    aiStatus(
      apiMessage ?? (status === 429 ? 'Za dużo ocen w krótkim czasie. Spróbuj później.' : 'Nie udało się ocenić wiadomości. Spróbuj ponownie za chwilę.'),
    );
    button.disabled = final;
  } catch {
    aiStatus('Nie udało się połączyć z Unfooly. Sprawdź połączenie z internetem.');
    button.disabled = false;
  }
}

async function start() {
  const item = Office.context.mailbox.item;
  if (!item) {
    $('loading').textContent = 'Otwórz wiadomość, którą chcesz sprawdzić.';
    document.body.dataset.ready = 'true';
    return;
  }
  $('loading').textContent = 'Sprawdzam wiadomość…';
  let checked = null;
  try {
    const { bodyRead, headersNote, mail } = await readMail(item);
    if (!bodyRead) {
      fail('Nie udało się odczytać treści tej wiadomości, więc jej nie oceniam. Jeśli wydaje Ci się podejrzana, zgłoś ją.');
      return;
    }
    const analysis = analyzeMail(mail);
    render(analysis, headersNote);
    checked = { mail, level: analysis.level };
  } catch {
    fail('Nie udało się sprawdzić tej wiadomości. Jeśli wydaje Ci się podejrzana, zgłoś ją.');
    return;
  }
  await offerAi(checked.mail, checked.level);
}

Office.onReady((info) => {
  if (info.host !== Office.HostType.Outlook) {
    $('loading').textContent = 'Ten dodatek działa w Outlooku.';
    document.body.dataset.ready = 'true';
    return;
  }
  void start();
});
