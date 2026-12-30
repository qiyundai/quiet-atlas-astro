import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

const outdir = '.generated/receipts';
await mkdir(outdir, { recursive: true });
await build({
  entryPoints: ['src/receipts/receipts.tsx'], outdir, bundle: true, minify: true,
  format: 'esm', target: 'es2022', loader: { '.woff2': 'file', '.woff': 'file' }
});
await copyFile('src/receipts/index.html', outdir + '/index.html');
await copyFile('public/logo.png', outdir + '/logo.png');
