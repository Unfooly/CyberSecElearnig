// Okienko logowania dodatku „Zgłoś phishing” (D-285, D-286), otwierane przez Office Dialog API z /outlook/taskpane.html. Otwiera się
// jako osobne okno na NASZEJ domenie, więc ciasteczka sesji panelu działają: z ważną sesją prosi API o token dodatku
// (POST /api/report-tokens) i przekazuje go do okienka dodatku (messageParent). Bez sesji - logowanie (/login?po=outlook wraca tutaj).
// Uwaga: sesja panelu jest tu brana z ciasteczka access_token (15 min) - po dłuższej przerwie albo w Outlooku desktopowym (własne
// ciasteczka okna) okno zwykle poprosi o zalogowanie.
// Token powstaje WYŁĄCZNIE po kliknięciu „Połącz dodatek” i tylko w hoście Outlook: obca strona, która otworzy to okno (albo przeładuje
// je kilka razy), nie wyda tokenów sama - każdy nowy token odwołuje najstarszy ponad limit 5, więc samoczynne wydawanie pozwalałoby
// po cichu odłączyć prawdziwe połączenia pracownika. Kliknięcia w obcej ramce nie da się podsunąć z sesją: w ramce cross-site ciasteczka
// SameSite=Lax nie dochodzą (401), a logowanie i panel mają frame-ancestors 'none'.
import { CONNECT_MESSAGE_TYPE, TOKEN_FORMAT } from './report-payload.js';

const status = document.getElementById('status');
const loginLink = document.getElementById('login-link');
const connectButton = document.getElementById('connect-button');

function say(text) {
  status.textContent = text;
}

function sendToTaskpane(token) {
  const message = JSON.stringify({ type: CONNECT_MESSAGE_TYPE, token });
  // DialogOrigin 1.1: token trafi wyłącznie do okienka z naszej domeny (nawet gdyby nasz adres otworzył cudzy dodatek).
  if (Office.context.requirements?.isSetSupported?.('DialogOrigin', '1.1')) {
    Office.context.ui.messageParent(message, { targetOrigin: window.location.origin });
  } else {
    Office.context.ui.messageParent(message);
  }
}

async function connect() {
  connectButton.hidden = true;
  say('Łączenie…');
  let response;
  try {
    response = await fetch('/api/report-tokens', { method: 'POST', cache: 'no-store' });
  } catch {
    say('Nie udało się połączyć z Unfooly. Sprawdź połączenie z internetem i spróbuj ponownie.');
    connectButton.hidden = false;
    return;
  }
  const data = await response.json().catch(() => null);
  if (response.status === 401) {
    say('Zaloguj się do Unfooly, żeby połączyć dodatek.');
    loginLink.hidden = false;
    return;
  }
  if (response.status !== 201 || typeof data?.token !== 'string' || !TOKEN_FORMAT.test(data.token)) {
    say(data?.message ?? 'Nie udało się połączyć dodatku. Spróbuj ponownie później.');
    connectButton.hidden = false;
    return;
  }
  sendToTaskpane(data.token);
  say('Połączono. Możesz zamknąć to okno.');
}

Office.onReady((info) => {
  if (info?.host !== Office.HostType.Outlook || !Office.context?.ui?.messageParent) {
    say('Otwórz to okno przyciskiem „Zgłoś phishing” w Outlooku.');
    return;
  }
  say('Połącz Outlooka ze swoim kontem Unfooly. Połączenie pozwala wyłącznie zgłaszać wiadomości.');
  connectButton.hidden = false;
  // Przycisk jest ukryty w trakcie łączenia (bez podwójnego wydania); po błędzie wraca i można spróbować ponownie.
  connectButton.addEventListener('click', () => void connect());
});
