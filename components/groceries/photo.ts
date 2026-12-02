// Shrinks a receipt photo in the browser before it is sent: phone photos are
// often 5 to 12 MB, and the text stays sharp at this size. Also turns iPhone
// HEIC photos into JPEG, since the browser can decode them but OpenAI cannot.

const MAX_W = 1600;
const MAX_H = 4800;

async function decode(file: File): Promise<{ img: CanvasImageSource; w: number; h: number; done: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { img: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
    } catch {
      // Fall through to an <img>, which some browsers decode more formats with.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('That photo could not be opened. Try a JPG or PNG.');
  }
}

export async function prepareReceiptPhoto(file: File): Promise<Blob> {
  const { img, w, h, done } = await decode(file);
  try {
    const scale = Math.min(1, MAX_W / w, MAX_H / h);
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not process the photo.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error('This browser could not process the photo.');
    return blob;
  } finally {
    done();
  }
}
