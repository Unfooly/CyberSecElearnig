import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import { LOGO_MAX_SIDE, LOGO_MIME, MAX_LOGO_UPLOAD_BYTES, processLogoUpload } from './organization-logo';

function asUpload(buffer: Buffer) {
  return { buffer, size: buffer.length };
}

function image(width: number, height: number, background: string | { r: number; g: number; b: number; alpha: number } = '#3355ff', channels: 3 | 4 = 3) {
  return sharp({ create: { width, height, channels, background } });
}

describe('processLogoUpload (B-242, D-358)', () => {
  it('przyjmuje PNG, JPEG i WebP; zapisuje PNG z zachowaniem proporcji, dłuższy bok najwyżej 512 px', async () => {
    const wide = await processLogoUpload(asUpload(await image(2000, 500).png().toBuffer()));
    expect(wide.mimeType).toBe(LOGO_MIME);
    const meta = await sharp(wide.bytes).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['png', LOGO_MAX_SIDE, 128]);

    const tall = await sharp((await processLogoUpload(asUpload(await image(300, 1200).jpeg().toBuffer()))).bytes).metadata();
    expect([tall.format, tall.width, tall.height]).toEqual(['png', 128, LOGO_MAX_SIDE]);

    await expect(processLogoUpload(asUpload(await image(300, 300).webp().toBuffer()))).resolves.toBeDefined();
  });

  it('małego znaku nie powiększa; przezroczystość zostaje', async () => {
    const small = await processLogoUpload(asUpload(await image(120, 40, { r: 0, g: 0, b: 0, alpha: 0 }, 4).png().toBuffer()));
    const meta = await sharp(small.bytes).metadata();
    expect([meta.width, meta.height, meta.hasAlpha]).toEqual([120, 40, true]);
  });

  it('USUWA metadane EXIF', async () => {
    const withExif = await image(300, 300, '#fff')
      .withMetadata({ exif: { IFD0: { Copyright: 'Jan Kowalski', Software: 'Aparat' } } })
      .jpeg()
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const result = await processLogoUpload(asUpload(withExif));

    expect((await sharp(result.bytes).metadata()).exif).toBeUndefined();
  });

  it('odrzuca SVG - to dokument, który potrafi wykonać skrypt', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8');
    await expect(processLogoUpload(asUpload(svg))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('odrzuca plik, który obrazem nie jest, i plik-hybrydę z poprawnym nagłówkiem PNG', async () => {
    // Bajty podajemy liczbowo, nigdy jako niewidoczne znaki w literale (inaczej git uznaje plik za binarny).
    const dosExecutable = Buffer.concat([Buffer.from('MZ', 'ascii'), Buffer.from([0x90, 0x00]), Buffer.from(' program', 'ascii')]);
    const fake = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('<?php system($_GET[0]); ?>', 'utf8')]);
    for (const buffer of [dosExecutable, Buffer.from('zwykły tekst', 'utf8'), fake]) {
      await expect(processLogoUpload(asUpload(buffer))).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('odrzuca brak pliku i plik większy niż limit', async () => {
    await expect(processLogoUpload(undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(processLogoUpload({ buffer: await image(10, 10).png().toBuffer(), size: MAX_LOGO_UPLOAD_BYTES + 1 })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('ta sama treść daje ten sam skrót, inna - inny (adres obrazka unieważnia cache, historia odróżnia podmianę)', async () => {
    const first = await processLogoUpload(asUpload(await image(300, 300, '#112233').png().toBuffer()));
    const same = await processLogoUpload(asUpload(await image(300, 300, '#112233').png().toBuffer()));
    const other = await processLogoUpload(asUpload(await image(300, 300, '#ffcc00').png().toBuffer()));

    expect(first.hash).toBe(same.hash);
    expect(first.hash).not.toBe(other.hash);
    expect(first.hash).toMatch(/^[0-9a-f]{16}$/);
  });
});
