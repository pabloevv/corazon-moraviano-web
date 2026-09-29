import { mkdir, copyFile, readdir } from 'node:fs/promises';
const target = 'public/ocr/v1';
await mkdir(target, { recursive: true });
await copyFile('node_modules/tesseract.js/dist/worker.min.js', `${target}/worker.min.js`);
for (const file of await readdir('node_modules/tesseract.js-core')) {
  if (/\.wasm(?:\.js)?$/.test(file)) await copyFile(`node_modules/tesseract.js-core/${file}`, `${target}/${file}`);
}
await copyFile('node_modules/@tesseract.js-data/spa/4.0.0/spa.traineddata.gz', `${target}/spa.traineddata.gz`);
console.log('OCR assets prepared locally. No CDN or API key required.');
