import { PDFDocument } from 'pdf-lib';
import { formatCertificateDate, renderCertificatePdf } from './certificate-pdf';

describe('renderCertificatePdf (D-234, D-236)', () => {
  const courses = (count: number) => Array.from({ length: count }, (_, i) => ({ title: `Moduł ${i + 1}: Łańcuszek i komunikatory`, durationMinutes: 12 }));
  const base = {
    number: 'UNF-2026-7K3M9Q2X',
    holderName: 'Zażółć Gęślą-Jaźń',
    pathName: 'Onboarding 2026',
    courses: courses(3),
    totalDurationMinutes: 36,
    organizationName: 'Firma Testowa Sp. z o.o.',
    completedAt: new Date('2026-11-30T10:00:00Z'),
    verificationUrl: 'https://app.test/certyfikat/AAAAAAAAAAAAAAAAAAAAAA',
    timeZone: 'Europe/Warsaw',
  };

  it('ścieżka do 8 kursów - jednostronicowy PDF A4 poziomo z polskimi znakami', async () => {
    const bytes = await renderCertificatePdf({ ...base, courses: courses(8) });
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getSize()).toEqual({ width: 842, height: 595 });
    expect(doc.getTitle()).toBe('Certyfikat UNF-2026-7K3M9Q2X');
  });

  it('dłuższa ścieżka (9-20 kursów) - lista kursów na stronie 2', async () => {
    const doc = await PDFDocument.load(await renderCertificatePdf({ ...base, courses: courses(20), totalDurationMinutes: 240 }));
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(1).getSize()).toEqual({ width: 842, height: 595 });
  });

  it('maksymalne długości (ścieżka 120, imię i nazwisko 201, firma 200 znaków) na dwóch stronach - bez błędu', async () => {
    const doc = await PDFDocument.load(
      await renderCertificatePdf({ ...base, pathName: 'Ś'.repeat(120), holderName: 'Ż'.repeat(201), organizationName: 'W'.repeat(200), courses: courses(20) }),
    );
    expect(doc.getPageCount()).toBe(2);
  });

  it('znaki spoza czcionki (emoji) i bardzo długie nazwy nie przerywają generowania', async () => {
    const bytes = await renderCertificatePdf({
      ...base,
      organizationName: 'Firma 🚀 Test',
      pathName: 'Bardzo długa nazwa ścieżki '.repeat(8),
      courses: [{ title: 'Bardzo długi tytuł kursu 🚀 '.repeat(12), durationMinutes: 5 }],
    });
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it('data w strefie organizacji', () => {
    // 23:30 UTC 30.11 to już 1 grudnia w Warszawie.
    expect(formatCertificateDate(new Date('2026-11-30T23:30:00Z'), 'Europe/Warsaw')).toBe('1 grudnia 2026');
  });
});
