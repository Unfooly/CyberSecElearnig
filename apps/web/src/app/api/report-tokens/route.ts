import { proxyAuthenticated } from '@/lib/bff';

// Połączenia dodatku „Zgłoś phishing” w Outlooku (D-285), sesja panelu. GET - własne aktywne połączenia („Ustawienia konta”).
// POST - wydanie tokenu dla okienka łączenia dodatku (/outlook/connect.html), bez ciała żądania; surowy token jest w odpowiedzi
// jeden raz, więc bez cache.
export async function GET() {
  return proxyAuthenticated('GET', '/report-tokens');
}

export async function POST() {
  const response = await proxyAuthenticated('POST', '/report-tokens');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
