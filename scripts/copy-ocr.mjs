// Puts the text-recognition files next to the site, so reading a receipt photo never contacts another server.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'public', 'ocr');
mkdirSync(out, { recursive: true });
const files = [
  'tesseract.js/dist/worker.min.js',
  'tesseract.js/LICENSE.md',
  'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
];
for (const file of files) {
  const from = join(root, 'node_modules', file);
  const to = join(out, basename(file));
  if (!existsSync(to) || statSync(to).size !== statSync(from).size) copyFileSync(from, to);
}
