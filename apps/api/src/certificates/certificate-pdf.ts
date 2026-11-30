import { readFileSync } from 'fs';
import { join } from 'path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFFont, PDFPage, rgb } from 'pdf-lib';

// Czcionka marki (Plus Jakarta Sans, licencja OFL - fonts/OFL-PlusJakartaSans.txt) z polskimi znakami; kopiowana do dist przez
// nest-cli.json (assets). Wczytywana leniwie raz na proces.
let fonts: { regular: Buffer; bold: Buffer } | null = null;
function fontBytes() {
  fonts ??= {
    regular: readFileSync(join(__dirname, 'fonts', 'PlusJakartaSans-Regular.ttf')),
    bold: readFileSync(join(__dirname, 'fonts', 'PlusJakartaSans-Bold.ttf')),
  };
  return fonts;
}

export interface CertificatePdfData {
  number: string;
  holderName: string;
  courseTitle: string;
  courseDurationMinutes: number;
  organizationName: string;
  completedAt: Date;
  verificationUrl: string;
  timeZone: string;
}

const INK = rgb(0.075, 0.075, 0.075);
const MUTED = rgb(0.43, 0.43, 0.42);
const ACCENT = rgb(0.424, 0.361, 0.906); // #6C5CE7
const PAPER = rgb(0.965, 0.965, 0.957);

// Znaki spoza zakresu czcionki (np. emoji w nazwie firmy) zamieniamy na „?” zamiast przerywać generowanie - pdf-lib rzuca na brak glifu.
function printable(font: PDFFont, text: string): string {
  const supported = new Set(font.getCharacterSet());
  // eslint-disable-next-line no-control-regex
  return Array.from(text.replace(/[\u0000-\u001f\u007f]+/g, ' ')).map((char) => (supported.has(char.codePointAt(0)!) ? char : '?')).join('');
}

/** Tekst wyśrodkowany; za długi zmniejszamy do minimalnego rozmiaru, a potem przycinamy z wielokropkiem. */
function centered(page: PDFPage, font: PDFFont, raw: string, y: number, size: number, color = INK, maxWidth = 680, minSize = 12) {
  let text = printable(font, raw);
  let fontSize = size;
  while (fontSize > minSize && font.widthOfTextAtSize(text, fontSize) > maxWidth) fontSize -= 1;
  const ellipsis = printable(font, '…');
  // Array.from - przycinanie po znakach, nie po jednostkach UTF-16 (bez rozcinania par surogatów).
  while (text.length > 1 && font.widthOfTextAtSize(text, fontSize) > maxWidth) text = `${Array.from(text).slice(0, -2).join('')}${ellipsis}`;
  const width = font.widthOfTextAtSize(text, fontSize);
  page.drawText(text, { x: (page.getWidth() - width) / 2, y, size: fontSize, font, color });
}

export function formatCertificateDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('pl-PL', { timeZone, day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

/** Certyfikat A4 poziomo (842 x 595 pt). Bez wyniku (decyzja właściciela 2026-11-30). */
export async function renderCertificatePdf(data: CertificatePdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Certyfikat ${data.number}`);
  doc.setAuthor('Unfooly');
  doc.setCreator('Unfooly');
  doc.setProducer('Unfooly');
  const { regular, bold } = fontBytes();
  const fontRegular = await doc.embedFont(regular, { subset: true });
  const fontBold = await doc.embedFont(bold, { subset: true });

  const page = doc.addPage([842, 595]);
  const { width, height } = page.getSize();
  page.drawRectangle({ x: 0, y: 0, width, height, color: PAPER });
  page.drawRectangle({ x: 28, y: 28, width: width - 56, height: height - 56, color: rgb(1, 1, 1), borderColor: rgb(0.9, 0.9, 0.886), borderWidth: 1 });
  page.drawRectangle({ x: 28, y: height - 36, width: width - 56, height: 8, color: ACCENT });

  // Wordmark.
  const brand = 'unfooly';
  page.drawText(brand, { x: 64, y: height - 92, size: 26, font: fontBold, color: INK });
  page.drawText('.', { x: 64 + fontBold.widthOfTextAtSize(brand, 26), y: height - 92, size: 26, font: fontBold, color: ACCENT });

  centered(page, fontBold, 'CERTYFIKAT UKOŃCZENIA SZKOLENIA', height - 160, 15, ACCENT);
  centered(page, fontRegular, 'Ten certyfikat potwierdza, że szkolenie z cyberbezpieczeństwa', height - 205, 14, MUTED);
  centered(page, fontBold, `„${data.courseTitle}”`, height - 245, 26, INK);
  centered(page, fontRegular, 'zostało ukończone przez', height - 285, 14, MUTED);
  centered(page, fontBold, data.holderName, height - 340, 38, INK, 700, 18);
  page.drawLine({ start: { x: width / 2 - 170, y: height - 356 }, end: { x: width / 2 + 170, y: height - 356 }, thickness: 1, color: rgb(0.85, 0.85, 0.84) });

  const details = [
    `Organizacja: ${data.organizationName}`,
    `Czas trwania: ${data.courseDurationMinutes} min`,
    `Data ukończenia: ${formatCertificateDate(data.completedAt, data.timeZone)}`,
  ].join('   ·   ');
  centered(page, fontRegular, details, height - 392, 12, INK, 720, 9);

  page.drawText(printable(fontBold, `Numer certyfikatu: ${data.number}`), { x: 64, y: 84, size: 10, font: fontBold, color: INK });
  page.drawText('Autentyczność sprawdzisz pod adresem:', { x: 64, y: 68, size: 9, font: fontRegular, color: MUTED });
  page.drawText(printable(fontRegular, data.verificationUrl), { x: 64, y: 54, size: 9, font: fontRegular, color: ACCENT });

  return doc.save();
}
