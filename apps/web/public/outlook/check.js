// „Sprawdź maila” w dodatku Outlooka (D-288): ocena regułami w okienku (mail-analysis.js), bez połączenia z Unfooly - treść
// wiadomości nie opuszcza Outlooka. Wynik trafia do DOM WYŁĄCZNIE przez textContent (pilnuje tego test). „Zgłoś phishing”
// prowadzi do okienka zgłoszenia (taskpane.html) w tym samym panelu. Gdy treści nie da się odczytać, NIE pokazujemy oceny
// (pusta treść dałaby uspokajające „brak sygnałów”).
import { analyzeMail } from './mail-analysis.js';

const $ = (id) => document.getElementById(id);
const READ_TIMEOUT_MS = 10000;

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

function render(analysis, headersNote) {
  const verdict = VERDICTS[analysis.level];
  $('verdict').textContent = verdict.title;
  $('verdict').dataset.level = analysis.level;
  $('verdict-text').textContent = verdict.text;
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
  finish();
}

async function start() {
  const item = Office.context.mailbox.item;
  if (!item) {
    $('loading').textContent = 'Otwórz wiadomość, którą chcesz sprawdzić.';
    document.body.dataset.ready = 'true';
    return;
  }
  $('loading').textContent = 'Sprawdzam wiadomość…';
  try {
    const { bodyRead, headersNote, mail } = await readMail(item);
    if (!bodyRead) {
      fail('Nie udało się odczytać treści tej wiadomości, więc jej nie oceniam. Jeśli wydaje Ci się podejrzana, zgłoś ją.');
      return;
    }
    render(analyzeMail(mail), headersNote);
  } catch {
    fail('Nie udało się sprawdzić tej wiadomości. Jeśli wydaje Ci się podejrzana, zgłoś ją.');
  }
}

Office.onReady((info) => {
  if (info.host !== Office.HostType.Outlook) {
    $('loading').textContent = 'Ten dodatek działa w Outlooku.';
    document.body.dataset.ready = 'true';
    return;
  }
  void start();
});
