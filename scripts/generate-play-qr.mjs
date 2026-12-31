import QRCode from 'qrcode';
import { writeFile } from 'node:fs/promises';
import { PLAY_URL } from '../src/play-link.mjs';

const svg = await QRCode.toString(PLAY_URL, { type: 'svg', errorCorrectionLevel: 'M', margin: 4, width: 256, color: { dark: '#24121fff', light: '#ffffffff' } });
await writeFile(new URL('../assets/play-qr.svg', import.meta.url), svg);
console.log(`QR points to ${PLAY_URL}`);
