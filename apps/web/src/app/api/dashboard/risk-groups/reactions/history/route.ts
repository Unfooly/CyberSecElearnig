import { proxyAuthenticated } from '@/lib/bff';

// Historia zmian reakcji automatycznych (D-244): stała ścieżka, bez parametrów od klienta. Zawiera e-maile administratorów - bez cache.
export async function GET() {
  const response = await proxyAuthenticated('GET', '/dashboard/risk-groups/reactions/history');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
