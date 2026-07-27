/**
 * Zmenší fotku účtenky před odesláním na OCR (šetří data i tokeny).
 * Respektuje EXIF orientaci (createImageBitmap s imageOrientation).
 */
const MAX_DIM = 1800;
const QUALITY = 0.85;

export async function fileToResizedDataUrl(file: File): Promise<string> {
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    source = await loadImg(file);
  }
  const { width, height } = source;
  const scale = Math.min(1, MAX_DIM / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas není k dispozici.');
  ctx.drawImage(source, 0, 0, w, h);
  if ('close' in source) source.close();
  return canvas.toDataURL('image/jpeg', QUALITY);
}

/**
 * Profilová fotka: čtvercový ořez ze středu, malá strana.
 * Avatar je vždy kolečko, tak ať se neposílá zbytečně velký obrázek.
 */
export async function fileToSquareDataUrl(file: File, size = 256): Promise<string> {
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    source = await loadImg(file);
  }
  const side = Math.min(source.width, source.height);
  const sx = (source.width - side) / 2;
  const sy = (source.height - side) / 2;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas není k dispozici.');
  ctx.drawImage(source as CanvasImageSource, sx, sy, side, side, 0, 0, size, size);
  if ('close' in source) source.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

function loadImg(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Obrázek se nepodařilo načíst.'));
    };
    img.src = url;
  });
}
