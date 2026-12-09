// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect } from 'vitest';
import { config as middlewareConfig } from '../middleware';

const ADDIN_DIR = path.join(__dirname, '../../public/outlook');

// Zwykłe moduły JS bez typów (okienko dodatku ładuje przeglądarka bez bundlera; next.config.mjs) - import dynamiczny z adresu pliku.
interface PayloadModule {
  LIMITS: Record<'sender' | 'subject' | 'body' | 'headers' | 'comment', number>;
  TOKEN_FORMAT: RegExp;
  CONNECT_MESSAGE_TYPE: string;
  formatSender(from: unknown): string;
  buildReportPayload(fields: Record<string, string>): { payload: Record<string, string>; clippedFields: string[] };
  parseConnectMessage(raw: string): string | null;
  ANALYSIS_BYTE_BUDGET: number;
  buildAnalysisPayload(fields: Record<string, unknown>): { payload: Record<string, unknown>; clipped: boolean } | null;
  pickAnalysisHeaders(raw: string): string;
  ANALYSIS_HEADER_NAMES: string[];
  parseAnalysisResult(data: unknown): { level: string; reasons: string[] } | null;
  combinedLevel(rules: string, ai: string): string;
}
type HeaderRule = { source: string; headers: Array<{ key: string; value: string }> };
const load = (file: string) => import(/* @vite-ignore */ pathToFileURL(file).href as string);
const {
  LIMITS,
  TOKEN_FORMAT,
  CONNECT_MESSAGE_TYPE,
  formatSender,
  buildReportPayload,
  parseConnectMessage,
  ANALYSIS_BYTE_BUDGET,
  buildAnalysisPayload,
  parseAnalysisResult,
  combinedLevel,
  pickAnalysisHeaders,
  ANALYSIS_HEADER_NAMES,
} = (await load(
  path.join(ADDIN_DIR, 'report-payload.js'),
)) as PayloadModule;
const nextConfig = (await load(path.join(__dirname, '../../next.config.mjs'))).default as { headers(): Promise<HeaderRule[]> };

describe('dodatek Outlook: dane zgłoszenia (report-payload.js, D-285)', () => {
  it('nadawca jak w Outlooku: „Nazwa <adres>”, sam adres, bez powtórzenia adresu jako nazwy', () => {
    expect(formatSender({ displayName: 'Kurier DPD', emailAddress: 'info@dpd-paczka.example' })).toBe('Kurier DPD <info@dpd-paczka.example>');
    expect(formatSender({ displayName: 'info@x.example', emailAddress: 'info@x.example' })).toBe('info@x.example');
    expect(formatSender({ emailAddress: 'a@b.example' })).toBe('a@b.example');
    expect(formatSender(undefined)).toBe('');
  });

  it('przycina pola do limitów API i mówi które; puste pomija; brak nadawcy/tematu = zastępczy tekst', () => {
    const { payload, clippedFields } = buildReportPayload({
      sender: '',
      subject: '  ',
      body: 'x'.repeat(LIMITS.body + 5),
      headers: 'Received: a',
      comment: '',
    });
    expect(payload).toEqual({ sender: '(nieznany nadawca)', subject: '(bez tematu)', body: 'x'.repeat(LIMITS.body), headers: 'Received: a' });
    expect(clippedFields).toEqual(['body']);
  });

  it('limity zgodne z DTO w apps/api', () => {
    const dto = readFileSync(path.join(__dirname, '../../../api/src/threat-reports/dto/create-threat-report.dto.ts'), 'utf8');
    const limit = (name: string) => Number(new RegExp(`${name} = ([\\d_]+)`).exec(dto)?.[1].replace(/_/g, ''));
    expect(LIMITS).toEqual({
      sender: limit('SENDER_MAX_LENGTH'),
      subject: limit('SUBJECT_MAX_LENGTH'),
      body: limit('BODY_MAX_LENGTH'),
      headers: limit('HEADERS_MAX_LENGTH'),
      comment: limit('COMMENT_MAX_LENGTH'),
    });
  });

  it('wiadomość z okienka logowania: tylko nasz typ i poprawny kształt tokenu', () => {
    const token = 'A'.repeat(43);
    expect(TOKEN_FORMAT.test(token)).toBe(true);
    expect(parseConnectMessage(JSON.stringify({ type: CONNECT_MESSAGE_TYPE, token }))).toBe(token);
    expect(parseConnectMessage(JSON.stringify({ type: 'inny', token }))).toBeNull();
    expect(parseConnectMessage(JSON.stringify({ type: CONNECT_MESSAGE_TYPE, token: 'krótki' }))).toBeNull();
    expect(parseConnectMessage('nie-json')).toBeNull();
  });
});

describe('dodatek Outlook: ocena AI (report-payload.js, D-288)', () => {
  const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
  const links = Array.from({ length: 30 }, (_, index) => ({ href: `https://x.example/${index}/${'a'.repeat(900)}`, text: 'ł'.repeat(200) }));

  it('krótka wiadomość: pola jak przy zgłoszeniu (bez komentarza) i linki, bez skracania; brak nadawcy/tematu = pusty napis', () => {
    const { payload, clipped } = buildAnalysisPayload({ sender: 'a@b.example', subject: 'T', body: 'treść', headers: '', links: [{ href: 'https://x.example', text: 'x' }] })!;
    expect(payload).toEqual({ sender: 'a@b.example', subject: 'T', body: 'treść', links: [{ href: 'https://x.example', text: 'x' }] });
    expect(clipped).toBe(false);
    expect(buildAnalysisPayload({ sender: ' ', subject: '', body: 'x' })!.payload).toEqual({ sender: '', subject: '', body: 'x' });
  });

  it('nagłówki: tylko nadawcy i uwierzytelnienia (bez To/Cc/Received), zawinięte linie rozwinięte, pierwszy Authentication-Results', () => {
    const raw = [
      'Received: from mx.example',
      'To: anna@firma.pl',
      'Cc: zarzad@firma.pl',
      'Authentication-Results: spf=pass;',
      '\tdmarc=fail',
      'Authentication-Results: dmarc=pass (wpisane przez nadawcę)',
      'Reply-To: zwrot@evil.example',
      'X-MS-Exchange-Organization: x',
    ].join('\r\n');
    expect(pickAnalysisHeaders(raw)).toBe('Authentication-Results: spf=pass; dmarc=fail\nReply-To: zwrot@evil.example');
  });

  it('lista nagłówków zgodna z pickAnalysisHeaders w apps/api', () => {
    const service = readFileSync(path.join(__dirname, '../../../api/src/threat-reports/analysis/mail-analysis.service.ts'), 'utf8');
    const list = /ANALYSIS_HEADER_NAMES = new Set\(\[([^\]]+)\]\)/.exec(service)?.[1] ?? '';
    expect([...list.matchAll(/'([^']+)'/g)].map((match) => match[1])).toEqual(ANALYSIS_HEADER_NAMES);
  });

  it('maksymalne pola z polskimi znakami i cudzysłowami: ciało JSON mieści się w budżecie (< 100 kB limitu API), z informacją o skróceniu', () => {
    const { payload, clipped } = buildAnalysisPayload({
      sender: 'ś'.repeat(LIMITS.sender),
      subject: '"'.repeat(LIMITS.subject),
      body: 'ąę"\n'.repeat(LIMITS.body),
      headers: Array.from({ length: 50 }, () => `From: ${'Ż\u0001'.repeat(400)}`).join('\r\n'),
      links,
    })!;
    expect(bytes(payload)).toBeLessThanOrEqual(ANALYSIS_BYTE_BUDGET);
    expect(ANALYSIS_BYTE_BUDGET).toBeLessThan(100 * 1024);
    expect(clipped).toBe(true);
    expect(payload.sender).toBe('ś'.repeat(LIMITS.sender));
    expect(String(payload.body).length).toBeGreaterThan(1000);
  });

  it('wynik z API: tylko znany poziom i powody-napisy (najwyżej 4); inaczej null', () => {
    expect(parseAnalysisResult({ level: 'medium', reasons: ['a', 1, ' ', 'b', 'c', 'd', 'e'] })).toEqual({ level: 'medium', reasons: ['a', 'b', 'c', 'd'] });
    expect(parseAnalysisResult({ level: 'critical', reasons: [] })).toBeNull();
    expect(parseAnalysisResult({ level: 'low' })).toBeNull();
    expect(parseAnalysisResult(null)).toBeNull();
  });

  it('poziom końcowy = wyższy z reguł i AI (AI nie obniża)', () => {
    expect(combinedLevel('low', 'high')).toBe('high');
    expect(combinedLevel('high', 'low')).toBe('high');
    expect(combinedLevel('medium', 'low')).toBe('medium');
    expect(combinedLevel('low', 'medium')).toBe('medium');
  });

  it('limit linków zgodny z DTO oceny w apps/api', () => {
    const dto = readFileSync(path.join(__dirname, '../../../api/src/threat-reports/dto/analyze-mail.dto.ts'), 'utf8');
    expect(Number(/MAX_ANALYSIS_LINKS = (\d+)/.exec(dto)?.[1])).toBe(30);
    expect(Number(/LINK_HREF_MAX_LENGTH = (\d+)/.exec(dto)?.[1])).toBeGreaterThanOrEqual(1000);
    const body = readFileSync(path.join(__dirname, '../../../api/src/common/body-parsing.ts'), 'utf8');
    expect(/BODY_LIMIT = '(\d+)kb'/.exec(body)?.[1]).toBe('100');
  });
});

describe('dodatek Outlook: nagłówki i pliki stron (D-285)', () => {
  async function addinHeaders() {
    const rules = await nextConfig.headers();
    const rule = rules.find((entry) => entry.source === '/outlook/:path*');
    return Object.fromEntries((rule?.headers ?? []).map((header) => [header.key, header.value]));
  }

  it('CSP: bez inline i eval, skrypty tylko własne i Office.js, ramka tylko Outlook (nie dowolna strona)', async () => {
    const csp = (await addinHeaders())['Content-Security-Policy'];
    const directive = (name: string) =>
      csp
        .split(';')
        .map((part: string) => part.trim())
        .find((part: string) => part.startsWith(`${name} `)) ?? '';

    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*;|\s\*\s|https:\s|data:\s*;?\s*$/);
    expect(directive('default-src')).toBe(`default-src 'none'`);
    expect(directive('script-src')).toBe(`script-src 'self' https://officeapis.public.onecdn.static.microsoft https://appsforoffice.microsoft.com`);
    expect(directive('form-action')).toBe(`form-action 'none'`);
    // Jawna lista domen Microsoftu (zmiana = świadoma decyzja, docs/outlook-addin.md).
    expect(directive('frame-ancestors').split(/\s+/).slice(1)).toEqual([
      "'self'",
      'https://*.office.com',
      'https://*.office365.com',
      'https://*.cloud.microsoft',
      'https://*.officeapps.live.com',
      'https://*.outlook.com',
      'https://outlook.live.com',
    ]);
  });

  it('X-Frame-Options DENY: wszędzie poza /outlook/* (tam frame-ancestors z CSP)', async () => {
    const rules = await nextConfig.headers();
    const denyRules = rules.filter((rule) => rule.headers.some((header) => header.key === 'X-Frame-Options' && header.value === 'DENY'));
    expect(denyRules.map((rule) => rule.source)).toEqual(['/:path((?!outlook/).*)']);
    // Ta sama składnia co path-to-regexp w Next: grupa po nazwie parametru to wyrażenie regularne całej reszty ścieżki.
    const pattern = new RegExp(`^/${'((?!outlook/).*)'}$`);
    for (const path of ['/', '/login', '/dashboard/settings', '/api/x', '/t/abc', '/outlookowy']) expect(pattern.test(path), path).toBe(true);
    for (const path of ['/outlook/taskpane.html', '/outlook/manifest.xml']) expect(pattern.test(path), path).toBe(false);
  });

  it('middleware (CSP z frame-ancestors none) pomija /outlook/*, a nie pomija innych stron', () => {
    const matcher = new RegExp(`^${middlewareConfig.matcher[0]}$`);
    for (const file of ['taskpane.html', 'connect.html', 'check.html', 'check.js', 'mail-analysis.js', 'taskpane.js', 'report-payload.js', 'addin.css', 'icon-16.png', 'manifest.xml']) {
      expect(matcher.test(`/outlook/${file}`), file).toBe(false);
    }
    // Tylko jawna lista plików: inne adresy pod /outlook/ (np. przyszła strona) przechodzą przez middleware.
    expect(matcher.test('/outlook/ustawienia')).toBe(true);
    expect(matcher.test('/outlook/taskpane.html/x')).toBe(true);
    expect(matcher.test('/outlookowy')).toBe(true);
    expect(matcher.test('/reports')).toBe(true);
    expect(matcher.test('/login')).toBe(true);
  });

  it('pod src/app/outlook jest wyłącznie trasa manifestu (strony tam nie mają CSP z nonce ani X-Frame-Options)', () => {
    const appOutlook = path.join(__dirname, '../app/outlook');
    const files = readdirSync(appOutlook, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(appOutlook, path.join(entry.parentPath ?? entry.path, entry.name)).replace(/\\/g, '/'));
    expect(files).toEqual(['manifest.xml/route.ts']);
  });

  it('strony dodatku: brak skryptów inline i atrybutów on*, treść wiadomości nigdy przez innerHTML', () => {
    for (const file of readdirSync(ADDIN_DIR)) {
      const source = readFileSync(path.join(ADDIN_DIR, file), 'utf8');
      if (file.endsWith('.html')) {
        for (const script of source.match(/<script\b[^>]*>/g) ?? []) expect(script, `${file}: ${script}`).toMatch(/\ssrc="/);
        expect(source, file).not.toMatch(/\son[a-z]+=/i);
      }
      if (file.endsWith('.js')) {
        expect(source, file).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
      }
    }
  });
});
