import { describe, it, expect, vi, afterEach } from 'vitest';
import { compressPortraitFile } from './imageCompression';

describe('compressPortraitFile', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-image files with a clear Russian message (Review Focus #4)', async () => {
    const pdf = new File(['%PDF-1.4'], 'document.pdf', { type: 'application/pdf' });
    await expect(compressPortraitFile(pdf)).rejects.toThrow('Выберите файл изображения');

    const txt = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await expect(compressPortraitFile(txt)).rejects.toThrow('Выберите файл изображения');
  });

  it('rejects empty 0-byte image files (Review Focus #4)', async () => {
    const emptyImg = new File([], 'empty.jpg', { type: 'image/jpeg' });
    await expect(compressPortraitFile(emptyImg)).rejects.toThrow('Файл изображения пустой');
  });

  it('center-crops and resizes valid images to <= maxDimension using canvas', async () => {
    const drawImage = vi.fn();
    const fakeBlob = new Blob(['compressed-webp'], { type: 'image/webp' });
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ drawImage })),
      toBlob: vi.fn((cb: BlobCallback) => cb(fakeBlob)),
    };

    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') return fakeCanvas as unknown as HTMLCanvasElement;
      return Object.getPrototypeOf(document).createElement.call(document, tag);
    });

    const createObjectURL = vi.fn(() => 'blob:mock-image');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });

    class MockImage {
      naturalWidth = 1600;
      naturalHeight = 1200;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    const file = new File(['fake-jpg-bytes'], 'grandma.jpg', { type: 'image/jpeg' });
    const result = await compressPortraitFile(file, 600);

    expect(fakeCanvas.width).toBe(600);
    expect(fakeCanvas.height).toBe(600);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(result.contentType).toBe('image/webp');
    expect(result.extension).toBe('webp');
    expect(result.blob.size).toBeGreaterThan(0);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-image');
  });
});
