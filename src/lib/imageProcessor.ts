import type { PreparedImage } from '../types';

export const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
export const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024; // 15 MB pre-conversion limit
export const MAX_IMAGE_WIDTH = 1280;
export const WEBP_QUALITY = 0.85;

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export function validateSourceImage(file: File): string | null {
  const mime = file.type.toLowerCase();
  const ext = getExtension(file.name);

  if (!ALLOWED_EXTENSIONS.has(ext) || (mime !== '' && !ALLOWED_MIME_TYPES.has(mime))) {
    return 'Unsupported file format. Please choose a JPG, PNG, or WebP image.';
  }

  if (file.size === 0) {
    return 'The selected file is empty.';
  }

  if (file.size > MAX_SOURCE_BYTES) {
    return 'File is too large. Please select an image under 15 MB.';
  }

  return null;
}

function toWebpFileName(originalName: string): string {
  const base = originalName.replace(/\.[^.]+$/, '') || 'post-image';
  return `${base}.webp`;
}

function loadImageElement(file: File): Promise<{ image: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';

    const cleanup = () => URL.revokeObjectURL(objectUrl);

    img.onload = () => resolve({ image: img, cleanup });
    img.onerror = () => {
      cleanup();
      reject(new Error('Could not decode this image. Please try another JPG, PNG, or WebP file.'));
    };

    img.src = objectUrl;
  });
}

/**
 * Validates JPG/PNG/WebP input, resizes down to max 1280px wide preserving aspect ratio,
 * and encodes the output as WebP before uploading to the server.
 */
export async function convertAndResizeToWebp(file: File): Promise<PreparedImage> {
  const validationError = validateSourceImage(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const { image, cleanup } = await loadImageElement(file);
  try {
    const originalWidth = image.naturalWidth;
    const originalHeight = image.naturalHeight;

    if (!originalWidth || !originalHeight) {
      throw new Error('Could not read image dimensions.');
    }

    const scale = originalWidth > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / originalWidth : 1;
    const width = Math.max(1, Math.round(originalWidth * scale));
    const height = Math.max(1, Math.round(originalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas image processing is unavailable in this browser.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (!result) {
            reject(new Error('Failed to encode image as WebP.'));
            return;
          }
          resolve(result);
        },
        'image/webp',
        WEBP_QUALITY
      );
    });

    if (blob.type !== 'image/webp') {
      throw new Error('This browser does not support WebP conversion. Please use a modern browser.');
    }

    return {
      blob,
      fileName: toWebpFileName(file.name),
      originalName: file.name,
      originalSize: file.size,
      optimizedSize: blob.size,
      originalWidth,
      originalHeight,
      width,
      height,
    };
  } finally {
    cleanup();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}
