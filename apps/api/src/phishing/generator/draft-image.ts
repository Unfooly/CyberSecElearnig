import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

/**
 * Zrzut maila wgrany do generatora szkicu (D-284).
 *
 * Do dostawcy AI trafia WYŁĄCZNIE obraz zakodowany tutaj od nowa, nigdy bajty przysłane przez klienta: ponowne
 * zakodowanie odcina metadane (EXIF, w tym GPS i nazwę urządzenia), pliki-hybrydy i nietypowe warianty formatów.
 * Obraz nie jest nigdzie zapisywany - żyje w pamięci do końca żądania. SVG odrzucany zawsze (jak avatar, D-067).
 */

/** Limit tego, co w ogóle przyjmujemy (Multer odrzuca większe PRZED wczytaniem do pamięci). */
export const MAX_DRAFT_UPLOAD_BYTES = 5 * 1024 * 1024;

/**
 * Dłuższy bok po przeskalowaniu. Dostawca i tak zmniejsza większe obrazy do ok. 1568 px, więc wysyłanie większych
 * tylko podnosi koszt transferu; wyższy zrzut długiego maila zachowuje czytelność do 2400 px wysokości.
 */
const MAX_WIDTH = 1568;
const MAX_HEIGHT = 2400;

/**
 * Bezpiecznik na "bombę dekompresyjną" (plik 5 MB potrafi rozpakować się do gigapiksela). 25 Mpx (ok. 100 MB RGBA
 * przy dekodowaniu) to więcej niż zrzut maila z ekranu 4K w pełnej długości.
 */
const MAX_INPUT_PIXELS = 25_000_000;

const ACCEPTED_MESSAGE = 'Dozwolone są zrzuty ekranu PNG, JPEG lub WebP o rozmiarze do 5 MB.';

/** Dostawca przyjmuje obraz do 5 MB po zakodowaniu base64 (x4/3) - powyżej tego progu PNG zamieniamy na JPEG. */
const MAX_PNG_BYTES = 3_600_000;

/** Rozpoznanie formatu po pierwszych bajtach - nie po Content-Type ani rozszerzeniu (oba podaje klient). */
function sniffFormat(buffer: Buffer): 'png' | 'jpeg' | 'webp' | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export interface DraftImage {
  /** Obraz PNG zakodowany od nowa, base64 (bez nowych linii). */
  base64: string;
  mimeType: 'image/png' | 'image/jpeg';
}

/** Sprawdza i przekodowuje zrzut. Jeden ogólny komunikat błędu - szczegóły nic nie dają, a mówią coś o serwerze. */
export async function processDraftImage(file: { buffer: Buffer; size: number } | undefined): Promise<DraftImage> {
  if (!file || !file.buffer?.length) {
    throw new BadRequestException('Nie przesłano pliku.');
  }
  if (file.size > MAX_DRAFT_UPLOAD_BYTES || !sniffFormat(file.buffer)) {
    throw new BadRequestException(ACCEPTED_MESSAGE);
  }

  try {
    const resized = sharp(file.buffer, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
      .rotate() // orientacja z EXIF przed jego odcięciem
      .resize(MAX_WIDTH, MAX_HEIGHT, { fit: 'inside', withoutEnlargement: true });
    // PNG: tekst zrzutu bez artefaktów kompresji. sharp domyślnie nie przenosi metadanych.
    const png = await resized.clone().png({ compressionLevel: 9 }).toBuffer();
    if (png.length <= MAX_PNG_BYTES) {
      return { base64: png.toString('base64'), mimeType: 'image/png' };
    }
    const jpeg = await resized.clone().flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
    return { base64: jpeg.toString('base64'), mimeType: 'image/jpeg' };
  } catch {
    throw new BadRequestException(ACCEPTED_MESSAGE);
  }
}
