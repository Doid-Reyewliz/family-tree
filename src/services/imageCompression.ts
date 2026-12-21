export interface CompressedPortrait {
  blob: Blob;
  contentType: string;
  extension: 'webp' | 'jpg';
}

const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB raw ceiling

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function compressPortraitFile(
  file: File,
  maxDimension = 600,
): Promise<CompressedPortrait> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Выберите файл изображения (JPG, PNG или WebP)');
  }
  if (file.size === 0) {
    throw new Error('Файл изображения пустой или повреждён');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Файл слишком большой (максимум 20 МБ)');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Не удалось прочитать изображение — возможно, файл повреждён'));
      image.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Не удалось определить размеры изображения');
    }

    // Center square crop for clean heirloom circular/portrait frames
    const cropSize = Math.min(srcW, srcH);
    const sx = Math.floor((srcW - cropSize) / 2);
    const sy = Math.floor((srcH - cropSize) / 2);
    const targetSize = Math.min(maxDimension, cropSize);

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Браузер не поддерживает обработку изображений');
    }

    ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, targetSize, targetSize);

    const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.82);
    if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
      return { blob: webpBlob, contentType: 'image/webp', extension: 'webp' };
    }

    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.84);
    if (jpegBlob && jpegBlob.size > 0) {
      return { blob: jpegBlob, contentType: 'image/jpeg', extension: 'jpg' };
    }

    throw new Error('Не удалось сжать изображение');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
