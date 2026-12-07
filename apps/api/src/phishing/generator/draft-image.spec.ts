import { BadRequestException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import sharp from 'sharp';
import { MAX_DRAFT_UPLOAD_BYTES, processDraftImage } from './draft-image';

async function image(width: number, height: number, format: 'png' | 'jpeg' | 'webp' = 'png'): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#e5e5e5' } })[format]().toBuffer();
}

const upload = (buffer: Buffer) => ({ buffer, size: buffer.length });

describe('processDraftImage (zrzut maila do generatora, D-284)', () => {
  it('PNG, JPEG i WebP są przyjmowane i kodowane od nowa', async () => {
    for (const format of ['png', 'jpeg', 'webp'] as const) {
      const result = await processDraftImage(upload(await image(800, 1200, format)));

      expect(result.mimeType).toBe('image/png');
      const meta = await sharp(Buffer.from(result.base64, 'base64')).metadata();
      expect(meta.format).toBe('png');
      expect(meta.width).toBe(800);
    }
  });

  it('odcina metadane EXIF (np. autora i urządzenie ze zrzutu z telefonu)', async () => {
    const withExif = await sharp(await image(400, 400, 'jpeg'))
      .withMetadata({ exif: { IFD0: { Copyright: 'Jan Kowalski', Software: 'Telefon' } } })
      .jpeg()
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const result = await processDraftImage(upload(withExif));

    expect((await sharp(Buffer.from(result.base64, 'base64')).metadata()).exif).toBeUndefined();
  });

  it('duży zrzut jest zmniejszany do 1568 px szerokości i 2400 px wysokości, z zachowaniem proporcji', async () => {
    const wide = await processDraftImage(upload(await image(3136, 1000)));
    const tall = await processDraftImage(upload(await image(1000, 4800)));

    expect(await sharp(Buffer.from(wide.base64, 'base64')).metadata()).toMatchObject({ width: 1568, height: 500 });
    expect(await sharp(Buffer.from(tall.base64, 'base64')).metadata()).toMatchObject({ width: 500, height: 2400 });
  });

  it('odrzuca brak pliku, SVG, tekst udający PNG, uszkodzony plik i plik ponad 5 MB - jednym ogólnym komunikatem', async () => {
    await expect(processDraftImage(undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(processDraftImage(upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>')))).rejects.toThrow(
      'PNG, JPEG lub WebP',
    );
    const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('to nie obraz')]);
    await expect(processDraftImage(upload(fakePng))).rejects.toThrow('PNG, JPEG lub WebP');
    const big = await image(10, 10);
    await expect(processDraftImage({ buffer: big, size: MAX_DRAFT_UPLOAD_BYTES + 1 })).rejects.toThrow('PNG, JPEG lub WebP');
  });

  it('obraz zbyt ciężki jako PNG (zdjęcie z szumem) idzie jako JPEG, żeby zmieścić się w limicie dostawcy', async () => {
    const noise = randomBytes(1568 * 2400 * 3);
    const noisy = await sharp(noise, { raw: { width: 1568, height: 2400, channels: 3 } }).png().toBuffer();

    const result = await processDraftImage({ buffer: noisy, size: Math.min(noisy.length, MAX_DRAFT_UPLOAD_BYTES) });

    expect(result.mimeType).toBe('image/jpeg');
    expect(Buffer.from(result.base64, 'base64').length).toBeLessThanOrEqual(3_600_000);
  });
});
