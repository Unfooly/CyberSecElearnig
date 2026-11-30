import { PDFDocument } from 'pdf-lib';
import { formatCertificateDate, renderCertificatePdf } from './certificate-pdf';

describe('renderCertificatePdf (D-234)', () => {
  const base = {
    number: 'UNF-2026-7K3M9Q2X',
    holderName: 'Zażółć Gęślą-Jaźń',
    courseTitle: 'Łańcuszek: komunikatory i SMS-y',
    courseDurationMinutes: 12,
    organizationName: 'Firma Testowa Sp. z o.o.',
    completedAt: new Date('2026-11-30T10:00:00Z'),
    verificationUrl: 'https://app.test/certyfikat/AAAAAAAAAAAAAAAAAAAAAA',
    timeZone: 'Europe/Warsaw',
  };

  it('tworzy jednostronicowy PDF A4 poziomo z polskimi znakami', async () => {
    const bytes = await renderCertificatePdf(base);
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getSize()).toEqual({ width: 842, height: 595 });
    expect(doc.getTitle()).toBe('Certyfikat UNF-2026-7K3M9Q2X');
  });

  it('znaki spoza czcionki (emoji) i bardzo długi tytuł nie przerywają generowania', async () => {
    const bytes = await renderCertificatePdf({ ...base, organizationName: 'Firma 🚀 Test', courseTitle: 'Bardzo długi tytuł kursu '.repeat(12) });
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it('data w strefie organizacji', () => {
    // 23:30 UTC 30.11 to już 1 grudnia w Warszawie.
    expect(formatCertificateDate(new Date('2026-11-30T23:30:00Z'), 'Europe/Warsaw')).toBe('1 grudnia 2026');
  });
});
