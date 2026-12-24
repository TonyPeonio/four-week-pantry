import type { Worker } from 'tesseract.js';

/** Reads receipt photos on this device. The photo is never uploaded and never saved; only its fingerprint is kept. */

export class PhotoError extends Error {}

const MAX_BYTES = 30 * 1024 * 1024;
const WIDTH = 1600;
const MAX_HEIGHT = 7000;

export async function photoHash(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Gray, high-contrast copy at a size the reader handles well. */
async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  if (file.size > MAX_BYTES) throw new PhotoError('This photo is larger than 30 MB. Take a smaller one and try again.');
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new PhotoError('This file could not be opened as a picture. Use a JPEG, PNG or WebP photo.');
  }
  const scale = Math.min(Math.max(WIDTH / image.width, 0.2), 3, MAX_HEIGHT / image.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const gray = Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
    data[i] = gray;
    histogram[gray]!++;
  }
  // Stretch the range between the darkest and lightest few percent, so faded paper reads as black on white.
  const count = data.length / 4;
  const edge = (share: number) => {
    let seen = 0;
    for (let v = 0; v < 256; v++) if ((seen += histogram[v]!) >= count * share) return v;
    return 255;
  };
  const low = edge(0.02);
  const range = Math.max(1, edge(0.85) - low);
  for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = Math.min(255, Math.max(0, ((data[i]! - low) / range) * 255));
  context.putImageData(pixels, 0, 0);
  return canvas;
}

export async function readPhoto(file: Blob, onProgress: (share: number) => void): Promise<string> {
  const canvas = await prepare(file);
  const { createWorker, PSM } = await import('tesseract.js');
  const base = new URL('ocr/', document.baseURI).href;
  let worker: Worker | undefined;
  try {
    worker = await createWorker('eng', 1, {
      workerPath: `${base}worker.min.js`, corePath: base.replace(/\/$/, ''), langPath: base.replace(/\/$/, ''), workerBlobURL: false, gzip: true,
      logger: (m) => {
        if (m.status === 'recognizing text') onProgress(0.2 + m.progress * 0.8);
        else onProgress(Math.min(0.2, m.progress * 0.2));
      },
    });
    // A receipt is one narrow column of text whose gaps separate names from prices.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(canvas);
    return data.text;
  } catch (error) {
    console.error(error);
    throw new PhotoError('The photo could not be read. Check your connection and try again, or paste the text or type the items in.');
  } finally {
    await worker?.terminate();
  }
}
