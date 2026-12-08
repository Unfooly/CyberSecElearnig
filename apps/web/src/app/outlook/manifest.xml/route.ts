import { NextResponse } from 'next/server';
import { buildOutlookManifest, resolveAddinOrigin } from '@/lib/outlook-manifest';

// Plik dodatku „Zgłoś phishing” w Outlooku (D-285) do wgrania w centrum administracyjnym Microsoft 365. Publiczny: zawiera wyłącznie
// adresy tej instalacji (bez danych organizacji), a centrum administracyjne może go też pobrać wprost z adresu.
export function GET() {
  const origin = resolveAddinOrigin(process.env.FRONTEND_URL ?? process.env.SITE_URL, process.env.NODE_ENV === 'production');
  if (!origin) {
    console.error('Manifest dodatku Outlook: FRONTEND_URL/SITE_URL nie jest poprawnym adresem https.');
    return new NextResponse('Dodatek Outlook nie jest skonfigurowany na tym serwerze.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  return new NextResponse(buildOutlookManifest(origin), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Content-Disposition': 'attachment; filename="unfooly-outlook-zglos-phishing.xml"',
      'Cache-Control': 'no-store',
    },
  });
}

export const dynamic = 'force-dynamic';
