import { mkdir, readFile, writeFile, copyFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, extname, dirname } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const dest = fileURLToPath(new URL('../dist/', import.meta.url));
const budget = 20_000_000;
await mkdir(join(dest, 'assets'), { recursive: true }); await mkdir(join(dest, 'src'), { recursive: true });
const assetManifest = JSON.parse(await readFile(join(root, 'assets/manifest.json'), 'utf8'));
const ordered = ['resources', 'loading', 'catalog', 'dodge-director', 'online-config', 'online', 'play-link', 'players', 'entry-flow', 'duel', 'presentation', 'distractions', 'wildlife', 'analytics', 'audio', 'audio-system', 'audio-cues', 'renderer', 'cinematics', 'arcade-rules', 'arcade-input', 'projectiles', 'arcade-renderer', 'arcade-controller', 'main'];
const runtime = [...new Set(['index.html', 'style.css', 'assets/badge.svg', 'assets/OFL.txt', 'assets/manifest.json', ...ordered.map(n => `src/${n}.mjs`), ...assetManifest.assets.map(a => a.file)])];
for (const file of runtime) {
  await mkdir(dirname(join(dest, file)), { recursive: true });
  if (file.endsWith('.mjs')) {
    const source = await readFile(join(root, file), 'utf8');
    await writeFile(join(dest, file), source.replace(/(from ['"])(\.\/[^'"]+\.mjs)(?:\?v=[^'"]+)?(['"])/g, `$1$2?v=${version}$3`));
  } else if (file === 'index.html') {
    const source = await readFile(join(root, file), 'utf8');
    await writeFile(join(dest, file), source.replace(/href="style\.css(?:\?v=[^"]+)?"/, `href="style.css?v=${version}"`).replace(/src="src\/main\.mjs(?:\?v=[^"]+)?"/, `src="src/main.mjs?v=${version}"`));
  } else await copyFile(join(root, file), join(dest, file));
}
const mime = { '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const embedded = {};
for (const file of runtime.filter(f => mime[extname(f)])) embedded[file] = `data:${mime[extname(file)]};base64,${(await readFile(join(root, file))).toString('base64')}`;
let css = await readFile(join(root, 'style.css'), 'utf8');
for (const [file, data] of Object.entries(embedded)) css = css.split(`'${file}'`).join(`'${data}'`);
const scriptAssets = Object.fromEntries(Object.entries(embedded).filter(([file]) => /\.(png|webp|svg|wav|mp3)$/.test(file)));
let script = `globalThis.WESTERN_ASSET_MANIFEST=${JSON.stringify(assetManifest)};\nglobalThis.WESTERN_EMBEDDED_ASSETS=${JSON.stringify(scriptAssets)};\nfor (const node of document.querySelectorAll('[data-embedded-src]')) node.src = globalThis.WESTERN_EMBEDDED_ASSETS[node.dataset.embeddedSrc];\n`;
for (const file of ordered) script += '\n' + (await readFile(join(root, `src/${file}.mjs`), 'utf8')).replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
let html = await readFile(join(root, 'index.html'), 'utf8');
// Reuse the same data URI for initial images and later scene/profile rendering.
html = html.replace(/\bsrc="(assets\/[^\"]+\.(?:webp|png|svg))"/g, (_, file) => `data-embedded-src="${file}"`);
html = html.replace(/  <link rel="preload"[^>]+>\r?\n/, '').replace(/  <link rel="stylesheet" href="style\.css(?:\?v=[^"]+)?">/, () => `<style>${css}</style>`).replace(/  <script type="module" src="src\/main\.mjs(?:\?v=[^"]+)?"><\/script>/, () => `<script type="module">${script.replace(/<\/script/gi, '<\\/script')}</script>`);
for (const [file, data] of Object.entries(embedded)) html = html.split(`href="${file}"`).join(`href="${data}"`);
await writeFile(join(dest, '双击即玩.html'), html);
await copyFile(join(root, 'release-guide.txt'), join(dest, '使用说明.txt'));
await copyFile(join(root, 'ONLINE-LEADERBOARD.md'), join(dest, 'ONLINE-LEADERBOARD.md'));
await mkdir(join(dest, 'supabase/migrations'), { recursive: true });
await copyFile(join(root, 'supabase/migrations/202612300001_global_boards.sql'), join(dest, 'supabase/migrations/202612300001_global_boards.sql'));
let runtimeBytes = 0;
for (const file of runtime) runtimeBytes += (await stat(join(dest, file))).size;
async function total(dir) { let n = 0; for (const entry of await readdir(dir, { withFileTypes: true })) n += entry.isDirectory() ? await total(join(dir, entry.name)) : (await stat(join(dir, entry.name))).size; return n; }
const report = { version, budgetBytes: budget, webRuntimeBytes: runtimeBytes, standaloneHtmlBytes: Buffer.byteLength(html), completeReleaseBytes: 0, underBudget: true, files: runtime };
await writeFile(join(dest, 'size-report.json'), JSON.stringify(report, null, 2));
for (let i = 0; i < 3; i++) {
  report.completeReleaseBytes = await total(dest);
  report.underBudget = report.completeReleaseBytes < budget && report.webRuntimeBytes < budget && report.standaloneHtmlBytes < budget;
  await writeFile(join(dest, 'size-report.json'), JSON.stringify(report, null, 2));
}

if (!report.underBudget) throw new Error(`Release exceeds 20 MB: ${report.completeReleaseBytes}`);
console.log(JSON.stringify(report, null, 2));
