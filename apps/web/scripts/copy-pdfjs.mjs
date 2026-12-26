// Copies the files that PDF.js loads on demand into public/, so that the application serves them itself.
import { cp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const source = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
for (const folder of ['cmaps', 'standard_fonts', 'wasm']) {
  await cp(join(source, folder), join(import.meta.dirname, '../public/pdfjs', folder), { recursive: true });
}
