import { proxyAuthenticated } from '@/lib/bff';

// Kursy z licznikami przypisań w organizacji (D-232) - stała ścieżka, bez parametrów od klienta.
export async function GET() {
  const response = await proxyAuthenticated('GET', '/course-assignments/courses');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
