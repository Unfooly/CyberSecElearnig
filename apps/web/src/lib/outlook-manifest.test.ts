// @vitest-environment node
import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { addinId, buildOutlookManifest, resolveAddinOrigin } from './outlook-manifest';
import { GET } from '../app/outlook/manifest.xml/route';

describe('manifest dodatku Outlook (D-285)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['https://app.unfooly.com', true, 'https://app.unfooly.com'],
    ['https://app.unfooly.com/sciezka?x=1', true, 'https://app.unfooly.com'],
    ['http://localhost:3000', false, 'http://localhost:3000'],
    ['http://localhost:3000', true, null],
    ['http://app.unfooly.com', false, null],
    ['https://user:pass@app.unfooly.com', true, null],
    ['nie-adres', true, null],
    [undefined, true, null],
  ])('origin z %s (produkcja: %s) => %s', (raw, production, expected) => {
    expect(resolveAddinOrigin(raw, production)).toBe(expected);
  });

  it('identyfikator: GUID, stały dla instalacji, inny dla innej domeny', () => {
    const id = addinId('https://app.unfooly.com');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(addinId('https://app.unfooly.com')).toBe(id);
    expect(addinId('https://test.unfooly.com')).not.toBe(id);
  });

  it('adresy okienka, ikon i domeny wskazują tę instalację; uprawnienie tylko do odczytu wiadomości; ikony istnieją', () => {
    const xml = buildOutlookManifest('https://app.unfooly.com');
    expect(xml).toContain('<SourceLocation DefaultValue="https://app.unfooly.com/outlook/taskpane.html"/>');
    expect(xml).toContain('<AppDomain>https://app.unfooly.com</AppDomain>');
    expect(xml).toContain('<Permissions>ReadItem</Permissions>');
    expect(xml).toContain('xsi:type="MessageReadCommandSurface"');
    // Dwa przyciski (D-288): „Sprawdź maila” -> check.html, „Zgłoś phishing” -> taskpane.html; strony istnieją w public/outlook.
    expect([...xml.matchAll(/<Control xsi:type="Button" id="(\w+)">/g)].map((match) => match[1])).toEqual(['unfoolyCheckButton', 'unfoolyReportButton']);
    expect(xml).toContain('<bt:Url id="Check.Url" DefaultValue="https://app.unfooly.com/outlook/check.html"/>');
    expect(xml).toContain('<bt:String id="CheckButton.Label" DefaultValue="Sprawdź maila"/>');
    for (const page of xml.matchAll(/\/outlook\/([a-z]+\.html)/g)) {
      expect(existsSync(path.join(__dirname, '../../public/outlook', page[1])), page[1]).toBe(true);
    }
    const urls = [...xml.matchAll(/="(https?:\/\/[^"]+)"/g)].map((match) => match[1]).filter((url) => !url.includes('schemas.microsoft.com') && !url.includes('w3.org'));
    for (const url of urls) expect(url.startsWith('https://app.unfooly.com/'), url).toBe(true);
    for (const icon of xml.matchAll(/\/outlook\/(icon-\d+\.png)/g)) {
      expect(existsSync(path.join(__dirname, '../../public/outlook', icon[1])), icon[1]).toBe(true);
    }
  });

  it('trasa: plik XML do pobrania z FRONTEND_URL; bez poprawnego adresu https - 503, nie manifest z adresem z żądania', async () => {
    vi.stubEnv('FRONTEND_URL', 'https://app.unfooly.com');
    const ok = GET();
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toContain('application/xml');
    expect(ok.headers.get('content-disposition')).toContain('attachment');
    expect(await ok.text()).toContain('https://app.unfooly.com/outlook/taskpane.html');

    vi.stubEnv('FRONTEND_URL', 'http://app.unfooly.com');
    vi.stubEnv('SITE_URL', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(GET().status).toBe(503);
  });
});
