import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { fileURLToPath } from 'node:url';
import { PLAY_URL } from '../src/play-link.mjs';

test('the shipped QR decodes to the public play page at thumbnail and expanded sizes', async () => {
  for (const size of [70, 88, 220]) {
    const { data, info } = await sharp(fileURLToPath(new URL('../assets/play-qr.svg', import.meta.url))).resize(size, size).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const decoded = jsQR(new Uint8ClampedArray(data), info.width, info.height);
    assert.equal(decoded?.data, PLAY_URL, `QR must be readable at ${size}px`);
  }
});
