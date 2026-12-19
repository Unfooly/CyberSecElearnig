import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';
import sharp from 'sharp';

/**
 * Własne logo organizacji (B-242, D-358). Ta sama zasada co przy avatarze (D-067): do bazy trafia WYŁĄCZNIE obraz zakodowany tutaj
 * od nowa, nigdy bajty przysłane przez klienta. Ponowne zakodowanie odcina metadane, pliki-hybrydy (obraz + doklejony kod),
 * nietypowe warianty formatów i dowolne wymiary. SVG jest odrzucany zawsze - to dokument, który potrafi wykonać skrypt.
 */

/** Limit tego, co przyjmujemy od klienta (Multer odrzuca większe PRZED wczytaniem do pamięci). */
export const MAX_LOGO_UPLOAD_BYTES = 2 * 1024 * 1024;

/** Dłuższy bok zapisanego obrazu: wystarcza na nagłówek wydruku A4 w 300 dpi (ok. 4 cm) i podgląd na ekranach 2x. */
export const LOGO_MAX_SIDE = 512;

/** PNG: bezstratny i z przezroczystością (logo to zwykle znak na przezroczystym tle), drukuje się w każdej przeglądarce. */
export const LOGO_MIME = 'image/png';

/**
 * Bezpiecznik na „bombę dekompresyjną”: mały plik potrafi rozpakować się do setek MB pamięci. Logo ma najwyżej 512 px, więc limit
 * jest niższy niż przy avatarze (16 Mpx = np. 4000×4000, z zapasem na skan albo zdjęcie znaku).
 */
const MAX_INPUT_PIXELS = 16_000_000;

const ACCEPTED_MESSAGE = 'Dozwolone są pliki PNG, JPEG lub WebP o rozmiarze do 2 MB.';

/** Rozpoznanie formatu po pierwszych bajtach - nie po nagłówku Content-Type ani rozszerzeniu, bo oba podaje klient. */
function sniffFormat(buffer: Buffer): 'png' | 'jpeg' | 'webp' | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'webp';
  }
  return null;
}

export interface ProcessedLogo {
  bytes: Buffer;
  mimeType: string;
  /** Skrót treści (16 znaków hex) do adresu obrazka i wpisu w historii zmian. */
  hash: string;
}

/**
 * Sprawdza i przetwarza wgrany plik. Rzuca BadRequestException z jednym, ogólnym komunikatem - szczegóły (nieobsługiwany format,
 * uszkodzony plik) nic administratorowi nie dają, a mówią coś o środowisku serwera.
 */
export async function processLogoUpload(file: { buffer: Buffer; size: number } | undefined): Promise<ProcessedLogo> {
  if (!file || !file.buffer?.length) {
    throw new BadRequestException('Nie przesłano pliku.');
  }
  if (file.size > MAX_LOGO_UPLOAD_BYTES || !sniffFormat(file.buffer)) {
    throw new BadRequestException(ACCEPTED_MESSAGE);
  }

  let bytes: Buffer;
  try {
    bytes = await sharp(file.buffer, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
      // Orientacja z EXIF nanoszona na piksele, zanim metadane znikną (zdjęcie logo z telefonu nie leży bokiem).
      .rotate()
      // Proporcje zachowane (logo bywa szerokie), bez powiększania małych znaków.
      .resize(LOGO_MAX_SIDE, LOGO_MAX_SIDE, { fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
  } catch {
    // Uszkodzony plik, nieobsługiwany wariant formatu, przekroczony limit pikseli.
    throw new BadRequestException(ACCEPTED_MESSAGE);
  }

  return { bytes, mimeType: LOGO_MIME, hash: createHash('sha256').update(bytes).digest('hex').slice(0, 16) };
}
